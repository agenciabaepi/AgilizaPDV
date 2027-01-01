/** Tira o fundo liso de uma foto de produto, no próprio navegador. */

type Pixels = { data: Uint8ClampedArray; width: number; height: number }

const TAM = 640
/** Diferença de cor até onde ainda é fundo, e até onde a borda fica translúcida. */
const FUNDO = 5
const BORDA = 30
/** Folga que fecha as frestas por onde o recorte entraria num produto da cor do fundo. */
const FRESTA = 3

/** Cor do fundo pelas bordas da foto; null quando a borda não é lisa (foto de ambiente). */
export function corDoFundo({ data, width, height }: Pixels): [number, number, number] | null {
  const borda: number[] = []
  for (let x = 0; x < width; x += 1) borda.push(x, (height - 1) * width + x)
  for (let y = 0; y < height; y += 1) borda.push(y * width, y * width + width - 1)
  const mediana = (c: number) => borda.map((i) => data[i * 4 + c]).sort((a, b) => a - b)[borda.length >> 1]
  const cor: [number, number, number] = [mediana(0), mediana(1), mediana(2)]
  const iguais = borda.filter((i) => distancia(data, i, cor) <= BORDA).length
  return iguais / borda.length >= 0.7 ? cor : null
}

function distancia(data: Uint8ClampedArray, i: number, cor: [number, number, number]): number {
  const p = i * 4
  return Math.max(Math.abs(data[p] - cor[0]), Math.abs(data[p + 1] - cor[1]), Math.abs(data[p + 2] - cor[2]))
}

/** Apaga só o fundo ligado às bordas; branco dentro do produto continua. Devolve a área que sobrou. */
export function apagarFundo(px: Pixels): { x: number; y: number; w: number; h: number } | null {
  const cor = corDoFundo(px)
  if (!cor) return null
  const { data, width, height } = px
  const n = width * height
  const dist = new Uint8Array(n)
  for (let i = 0; i < n; i += 1) dist[i] = distancia(data, i, cor)
  // O fundo só avança onde há espaço livre em volta; depois volta a encostar no produto.
  const livre = new Uint8Array(n)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let ok = 1
      for (let dy = -FRESTA; dy <= FRESTA && ok; dy += 1) {
        for (let dx = -FRESTA; dx <= FRESTA && ok; dx += 1) {
          const a = x + dx
          const b = y + dy
          if (a >= 0 && b >= 0 && a < width && b < height && dist[b * width + a] > FUNDO) ok = 0
        }
      }
      livre[y * width + x] = ok
    }
  }
  const visto = new Uint8Array(n)
  const pilha: number[] = []
  const entra = (i: number) => {
    if (visto[i] || !livre[i]) return
    visto[i] = 1
    pilha.push(i)
  }
  for (let x = 0; x < width; x += 1) {
    entra(x)
    entra((height - 1) * width + x)
  }
  for (let y = 0; y < height; y += 1) {
    entra(y * width)
    entra(y * width + width - 1)
  }
  const fora: number[] = []
  while (pilha.length) {
    const i = pilha.pop() as number
    fora.push(i)
    const x = i % width
    if (x > 0) entra(i - 1)
    if (x < width - 1) entra(i + 1)
    if (i >= width) entra(i - width)
    if (i < width * (height - 1)) entra(i + width)
  }
  for (const i of fora) {
    const x = i % width
    const y = (i / width) | 0
    for (let b = Math.max(0, y - FRESTA - 1); b <= Math.min(height - 1, y + FRESTA + 1); b += 1) {
      for (let a = Math.max(0, x - FRESTA - 1); a <= Math.min(width - 1, x + FRESTA + 1); a += 1) {
        const d = dist[b * width + a]
        if (d <= BORDA) data[(b * width + a) * 4 + 3] = d <= FUNDO ? 0 : Math.round((255 * (d - FUNDO)) / (BORDA - FUNDO))
      }
    }
  }
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  for (let i = 0; i < width * height; i += 1) {
    if (data[i * 4 + 3] < 40) continue
    const x = i % width
    const y = (i / width) | 0
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  return Math.max(w / width, h / height) > 0.2 ? { x: x0, y: y0, w, h } : null
}

/** Devolve a foto recortada e centralizada (data URL), ou null se o fundo não é liso. */
export async function recortarFoto(url: string): Promise<string | null> {
  const r = await fetch(url)
  if (!r.ok) throw new Error('Não foi possível abrir a foto.')
  const img = await createImageBitmap(await r.blob())
  const k = Math.min(1, TAM / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.width * k))
  c.height = Math.max(1, Math.round(img.height * k))
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.imageSmoothingQuality = 'high'
  // Transparência da foto original é mantida: ela já vem recortada.
  // Apara 1,5% de cada lado: muita foto vem com uma moldura fina que atrapalha o recorte.
  const mx = img.width * 0.015
  const my = img.height * 0.015
  ctx.drawImage(img, mx, my, img.width - 2 * mx, img.height - 2 * my, 0, 0, c.width, c.height)
  const px = ctx.getImageData(0, 0, c.width, c.height)
  const transparente = px.data[3] < 20 || px.data[(c.width - 1) * 4 + 3] < 20
  if (transparente) return c.toDataURL('image/png')
  const area = apagarFundo(px)
  if (!area) return null
  ctx.putImageData(px, 0, 0)
  const lado = Math.round(Math.max(area.w, area.h) * 1.04)
  const s = document.createElement('canvas')
  s.width = s.height = lado
  s.getContext('2d')?.drawImage(c, area.x, area.y, area.w, area.h, (lado - area.w) / 2, (lado - area.h) / 2, area.w, area.h)
  const webp = s.toDataURL('image/webp', 0.9)
  return webp.startsWith('data:image/webp') ? webp : s.toDataURL('image/png')
}
