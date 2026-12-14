/**
 * Miniaturas das fotos de produto para a grade do PDV.
 *
 * As fotos são gravadas em tamanho original (mediana ~90 KB, até ~500 KB cada): abrir a busca de
 * produtos baixava vários MB para mostrar quadrados pequenos. Cada foto é baixada uma vez, reduzida
 * no próprio navegador e guardada no Cache Storage; da segunda vez em diante nem vai à rede.
 * Qualquer falha (navegador sem suporte, imagem de outro site sem CORS) volta para a foto original.
 */
const CACHE = 'agiliza.miniaturas.v1'
const LADO_MAX = 320
const EM_PARALELO = 6
/** Só fotos do nosso Storage: o nome do arquivo é único, então o conteúdo de uma URL nunca muda. */
const ORIGEM_IMUTAVEL = '/storage/v1/object/public/produto-midias/'

const prontas = new Map<string, string>()
const emAndamento = new Map<string, Promise<string>>()
const fila: (() => void)[] = []
let ativos = 0

async function naVez<T>(tarefa: () => Promise<T>): Promise<T> {
  if (ativos >= EM_PARALELO) await new Promise<void>((liberar) => fila.push(liberar))
  else ativos++
  try {
    return await tarefa()
  } finally {
    const proximo = fila.shift()
    if (proximo) proximo()
    else ativos--
  }
}

async function reduzir(original: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(original)
  const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * escala))
  canvas.height = Math.max(1, Math.round(bitmap.height * escala))
  const ctx = canvas.getContext('2d')
  if (!ctx) return original
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const menor = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/webp', 0.82))
  return menor && menor.size < original.size ? menor : original
}

async function gerar(url: string): Promise<string> {
  const cache = await caches.open(CACHE)
  let resposta = await cache.match(url)
  if (!resposta) {
    resposta = await naVez(async () => {
      const r = await fetch(url)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const miniatura = new Response(await reduzir(await r.blob()))
      await cache.put(url, miniatura.clone()).catch(() => {})
      return miniatura
    })
  }
  return URL.createObjectURL(await resposta.blob())
}

export function miniaturaPronta(url: string): string | undefined {
  return prontas.get(url)
}

export function obterMiniatura(url: string): Promise<string> {
  const pronta = prontas.get(url)
  if (pronta) return Promise.resolve(pronta)
  if (!url.includes(ORIGEM_IMUTAVEL) || typeof caches === 'undefined') return Promise.resolve(url)
  let promessa = emAndamento.get(url)
  if (!promessa) {
    promessa = gerar(url)
      .then((local) => {
        prontas.set(url, local)
        return local
      })
      .catch(() => url)
      .finally(() => emAndamento.delete(url))
    emAndamento.set(url, promessa)
  }
  return promessa
}
