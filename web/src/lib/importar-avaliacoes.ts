import JSZip from 'jszip'
import type { LojaOnlineAvaliacao, LojaOnlineMidia } from './loja-online-types'
import { createLojaOnlineAvaliacaoManual } from './loja-online-api'
import {
  MAX_AVALIACAO_MIDIAS,
  MAX_AVALIACAO_VIDEO_BYTES,
  MAX_AVALIACAO_VIDEOS,
  uploadAvaliacaoMidia,
} from './produto-midias-storage'

/** Formato do avaliacoes.json gerado pela extensão "Agiliza – Avaliações Shopee e Mercado Livre". */
export type AvaliacaoExterna = {
  id: string
  autor: string | null
  nota: number
  comentario: string
  data: string | null
  variacao?: string | null
  midias: { tipo: 'image' | 'video'; arquivo: string }[]
}

export type OrigemAvaliacoes = 'shopee' | 'mercadolivre'

export const NOME_ORIGEM: Record<OrigemAvaliacoes, string> = {
  shopee: 'Shopee',
  mercadolivre: 'Mercado Livre',
}

export type PacoteAvaliacoes = {
  zip: JSZip
  origem: OrigemAvaliacoes
  produtoNome: string | null
  avaliacoes: AvaliacaoExterna[]
  /** Quantas vieram sem nome ou com nome escondido (ex.: j*****a). */
  semNome: number
}

/**
 * - `sem-nome`: gera só para quem veio sem nome ou com nome escondido.
 * - `todos`: troca todos os nomes por nomes gerados.
 * - `nunca`: mantém o que veio (sem nome vira "Cliente").
 */
export type ModoNomes = 'sem-nome' | 'todos' | 'nunca'

const precisaNome = (autor: string | null | undefined) => !autor?.trim() || autor.includes('*')

export async function lerPacoteAvaliacoes(file: File): Promise<PacoteAvaliacoes> {
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(file)
  } catch {
    throw new Error('Arquivo inválido. Escolha o .zip gerado pela extensão de avaliações.')
  }
  const json = zip.file('avaliacoes.json')
  if (!json) throw new Error('O .zip não tem avaliacoes.json. Gere de novo pela extensão.')
  const dados = JSON.parse(await json.async('string')) as {
    origem?: string
    produto?: { nome?: string }
    avaliacoes?: AvaliacaoExterna[]
  }
  if ((dados.origem !== 'shopee' && dados.origem !== 'mercadolivre') || !Array.isArray(dados.avaliacoes)) {
    throw new Error('Esse .zip não veio da extensão de avaliações (Shopee / Mercado Livre).')
  }
  return {
    zip,
    origem: dados.origem,
    produtoNome: dados.produto?.nome ?? null,
    avaliacoes: dados.avaliacoes,
    semNome: dados.avaliacoes.filter((a) => precisaNome(a.autor)).length,
  }
}

const PRIMEIROS_NOMES = [
  'Ana', 'Maria', 'Juliana', 'Fernanda', 'Camila', 'Patrícia', 'Aline', 'Bruna', 'Amanda', 'Letícia',
  'Larissa', 'Gabriela', 'Vanessa', 'Carla', 'Beatriz', 'Mariana', 'Renata', 'Daniela', 'Priscila', 'Natália',
  'Tatiane', 'Jéssica', 'Luana', 'Bianca', 'Raquel', 'Simone', 'Sandra', 'Cláudia', 'Débora', 'Paula',
  'João', 'José', 'Lucas', 'Pedro', 'Gabriel', 'Rafael', 'Mateus', 'Bruno', 'Felipe', 'Gustavo',
  'Rodrigo', 'Thiago', 'Diego', 'Leonardo', 'André', 'Marcelo', 'Eduardo', 'Ricardo', 'Fábio', 'Vinícius',
  'Carlos', 'Paulo', 'Daniel', 'Leandro', 'Alexandre', 'Henrique', 'Caio', 'Murilo', 'Renan', 'Igor',
]
const INICIAIS = 'ABCDFGLMNPRSTV'

/** Nome tipo "Maria S.", sempre o mesmo para a mesma avaliação (reimportar não duplica). */
export function gerarNome(semente: string): string {
  let h = 2166136261
  for (let i = 0; i < semente.length; i++) {
    h ^= semente.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  h >>>= 0
  return `${PRIMEIROS_NOMES[h % PRIMEIROS_NOMES.length]} ${INICIAIS[Math.floor(h / PRIMEIROS_NOMES.length) % INICIAIS.length]}.`
}

export function nomeParaAvaliacao(av: AvaliacaoExterna, origem: OrigemAvaliacoes, modo: ModoNomes): string {
  if (modo === 'todos' || (modo === 'sem-nome' && precisaNome(av.autor))) return gerarNome(`${origem}:${av.id}`)
  return av.autor?.trim() || 'Cliente'
}

/** Mesma avaliação = mesma nota, mesmo texto e mesmo dia (não depende do nome, que pode ter sido gerado). */
function chave(nota: number, comentario: string | null | undefined, data: string | null | undefined): string {
  const dia = data ? new Date(data).toISOString().slice(0, 10) : ''
  return `${nota}|${(comentario ?? '').trim().toLowerCase()}|${dia}`
}

/** Até 6 mídias por avaliação, no máximo 1 vídeo (mesma regra das avaliações da loja). */
function escolherMidias(midias: AvaliacaoExterna['midias']): AvaliacaoExterna['midias'] {
  const videos = midias.filter((m) => m.tipo === 'video').slice(0, MAX_AVALIACAO_VIDEOS)
  const fotos = midias.filter((m) => m.tipo === 'image')
  return [...videos, ...fotos].slice(0, MAX_AVALIACAO_MIDIAS)
}

export async function importarPacoteAvaliacoes(params: {
  empresaId: string
  produtoId: string
  pacote: PacoteAvaliacoes
  modoNomes: ModoNomes
  existentes: LojaOnlineAvaliacao[]
  onProgresso?: (feitas: number, total: number) => void
}): Promise<{ criadas: LojaOnlineAvaliacao[]; repetidas: number; midiasPuladas: number }> {
  const { empresaId, produtoId, pacote, modoNomes, existentes, onProgresso } = params
  const jaTem = new Set(existentes.map((a) => chave(a.nota, a.comentario, a.created_at)))
  const criadas: LojaOnlineAvaliacao[] = []
  let repetidas = 0
  let midiasPuladas = 0
  const total = pacote.avaliacoes.length

  for (const [i, av] of pacote.avaliacoes.entries()) {
    onProgresso?.(i, total)
    const nome = nomeParaAvaliacao(av, pacote.origem, modoNomes)
    const nota = Math.min(5, Math.max(1, Math.round(Number(av.nota) || 5)))
    const comentario = av.comentario?.trim() || null
    const data = av.data && !Number.isNaN(Date.parse(av.data)) ? new Date(av.data).toISOString() : null
    const k = chave(nota, comentario, data)
    if (jaTem.has(k)) {
      repetidas++
      continue
    }

    const midias: LojaOnlineMidia[] = []
    const escolhidas = escolherMidias(av.midias ?? [])
    midiasPuladas += (av.midias?.length ?? 0) - escolhidas.length
    for (const m of escolhidas) {
      const entrada = pacote.zip.file(m.arquivo)
      if (!entrada) {
        midiasPuladas++
        continue
      }
      const blob = await entrada.async('blob')
      if (m.tipo === 'video' && blob.size > MAX_AVALIACAO_VIDEO_BYTES) {
        midiasPuladas++
        continue
      }
      const ext = m.arquivo.split('.').pop()?.toLowerCase() || (m.tipo === 'video' ? 'mp4' : 'jpg')
      const tipoMime =
        m.tipo === 'video'
          ? 'video/mp4'
          : ext === 'png'
            ? 'image/png'
            : ext === 'webp'
              ? 'image/webp'
              : 'image/jpeg'
      const url = await uploadAvaliacaoMidia({
        empresaId,
        file: new Blob([blob], { type: tipoMime }),
        kind: m.tipo,
        ext,
      })
      midias.push({ tipo: m.tipo, url })
    }

    criadas.push(
      await createLojaOnlineAvaliacaoManual({
        empresaId,
        produtoId,
        clienteNome: nome,
        nota,
        comentario,
        midias,
        createdAt: data,
      })
    )
    jaTem.add(k)
  }
  onProgresso?.(total, total)
  return { criadas, repetidas, midiasPuladas }
}
