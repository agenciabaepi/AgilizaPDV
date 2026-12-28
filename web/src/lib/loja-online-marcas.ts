/**
 * Carrossel "Marcas que trabalhamos" na home da loja online.
 * No automático, entram as marcas dos produtos publicados que têm logo conhecido. O lojista pode
 * trocar o logo, remover a marca e mudar a ordem.
 */

/**
 * Logos de marcas conhecidas, guardados em /public/logos-marcas (baixados do site oficial ou do Wikimedia).
 * Para incluir outra marca: coloque o arquivo na pasta e a linha aqui. Só nome igual casa: melhor sem logo do que com o errado.
 */
const LOGOS: Record<string, string> = {
  amazon: 'amazon.svg',
  aoc: 'aoc.svg',
  baseus: 'baseus.png',
  boticario: 'oboticario.png',
  carrier: 'carrier.svg',
  elgin: 'elgin.svg',
  exbom: 'exbom.png',
  fancy: 'fancy.png',
  grasep: 'grasep.png',
  hmaston: 'hmaston.webp',
  hmastom: 'hmaston.webp',
  itblue: 'itblue.svg',
  kaidi: 'kaidi.svg',
  kapbom: 'kapbom.svg',
  knup: 'knup.png',
  lelong: 'lelong.png',
  lg: 'lg.svg',
  mercusys: 'mercusys.png',
  oboticario: 'oboticario.png',
  panasonic: 'panasonic.svg',
  philco: 'philco.png',
  report: 'report.webp',
  samsung: 'samsung.svg',
  sandisk: 'sandisk.svg',
  sony: 'sony.svg',
  tomate: 'tomate.png',
  wiwu: 'wiwu.png',
}

/** Logo da marca pelo nome do cadastro (sem diferenciar acento, espaço, hífen ou maiúscula). */
export function logoAutomaticoDaMarca(nome: string | null | undefined): string | null {
  const chave = (nome ?? '').normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
  const arquivo = Object.hasOwn(LOGOS, chave) ? LOGOS[chave] : null
  return arquivo ? `/logos-marcas/${arquivo}` : null
}

export type LojaOnlineMarcaItem = {
  marca_id: string
  /** Nome da marca no momento em que foi adicionada (texto alternativo do logo). */
  nome: string
  /** Logo enviado pelo lojista (URL, ou data URL antes de salvar). null = usa o automático. */
  logo: string | null
}

export type LojaOnlineMarcasConfig = {
  ativo: boolean
  titulo: string
  /** Inclui sozinho as marcas dos produtos da loja. */
  automatico: boolean
  /** Marcas com logo próprio ou posição definida pelo lojista. */
  itens: LojaOnlineMarcaItem[]
  /** Marcas que o lojista removeu do automático. */
  ocultas: string[]
}

export type LojaOnlineMarcaDaLoja = { id: string; nome: string }

export const LOJA_ONLINE_MARCAS_TITULO_PADRAO = 'Marcas que trabalhamos'

export const LOJA_ONLINE_MARCAS_PADRAO: LojaOnlineMarcasConfig = {
  ativo: false,
  titulo: '',
  automatico: true,
  itens: [],
  ocultas: [],
}

export function parseLojaOnlineMarcasConfig(raw: string | null | undefined): LojaOnlineMarcasConfig {
  if (!raw?.trim()) return { ...LOJA_ONLINE_MARCAS_PADRAO, itens: [], ocultas: [] }
  try {
    const v = JSON.parse(raw) as Partial<LojaOnlineMarcasConfig>
    const itens = Array.isArray(v.itens)
      ? v.itens
          .filter((i): i is LojaOnlineMarcaItem => !!i && typeof i.marca_id === 'string' && !!i.marca_id)
          .map((i) => ({
            marca_id: i.marca_id,
            nome: typeof i.nome === 'string' ? i.nome : '',
            logo: typeof i.logo === 'string' && i.logo.trim() ? i.logo.trim() : null,
          }))
      : []
    return {
      ativo: v.ativo === true,
      titulo: typeof v.titulo === 'string' ? v.titulo : '',
      automatico: v.automatico !== false,
      itens,
      ocultas: Array.isArray(v.ocultas) ? v.ocultas.filter((id) => typeof id === 'string' && !!id) : [],
    }
  } catch {
    return { ...LOJA_ONLINE_MARCAS_PADRAO, itens: [], ocultas: [] }
  }
}

export function serializeLojaOnlineMarcasConfig(config: LojaOnlineMarcasConfig): string | null {
  if (!config.ativo && config.automatico && !config.itens.length && !config.ocultas.length && !config.titulo.trim()) {
    return null
  }
  return JSON.stringify({
    ativo: config.ativo,
    titulo: config.titulo.trim(),
    automatico: config.automatico,
    itens: config.itens.map((i) => ({ marca_id: i.marca_id, nome: i.nome, logo: i.logo })),
    ocultas: config.ocultas,
  })
}

/** Marcas dos produtos publicados, das que têm mais produtos para as que têm menos. */
export function marcasDosProdutos(
  produtos: { marca_id?: string | null; marcas?: { nome: string } | null }[]
): LojaOnlineMarcaDaLoja[] {
  const porId = new Map<string, { nome: string; total: number }>()
  for (const p of produtos) {
    if (!p.marca_id) continue
    const atual = porId.get(p.marca_id)
    if (atual) atual.total++
    else porId.set(p.marca_id, { nome: p.marcas?.nome?.trim() ?? '', total: 1 })
  }
  return [...porId]
    .sort(([, a], [, b]) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map(([id, m]) => ({ id, nome: m.nome }))
}

/** Lista completa na ordem de exibição: primeiro as que o lojista definiu, depois as automáticas. */
export function lojaOnlineMarcasLista(
  config: LojaOnlineMarcasConfig,
  daLoja: LojaOnlineMarcaDaLoja[]
): LojaOnlineMarcaItem[] {
  if (!config.automatico) return config.itens
  const fora = new Set([...config.itens.map((i) => i.marca_id), ...config.ocultas])
  return [
    ...config.itens,
    ...daLoja.filter((m) => !fora.has(m.id)).map((m) => ({ marca_id: m.id, nome: m.nome, logo: null })),
  ]
}

/** Logo que vale para a marca: o enviado pelo lojista ou, na falta dele, o automático. */
export function logoDaMarca(item: LojaOnlineMarcaItem, nomeAtual?: string): string | null {
  return item.logo ?? logoAutomaticoDaMarca(nomeAtual ?? item.nome)
}

/** Marcas que aparecem na vitrine: só com logo, e só se o carrossel estiver ligado. */
export function lojaOnlineMarcasVisiveis(
  config: LojaOnlineMarcasConfig,
  daLoja: LojaOnlineMarcaDaLoja[]
): LojaOnlineMarcaItem[] {
  if (!config.ativo) return []
  const nomes = new Map(daLoja.map((m) => [m.id, m.nome]))
  return lojaOnlineMarcasLista(config, daLoja)
    // Sem logo próprio, a marca só fica enquanto tiver produto na loja.
    .filter((i) => i.logo || nomes.has(i.marca_id))
    .map((i) => ({ ...i, logo: logoDaMarca(i, nomes.get(i.marca_id)) }))
    .filter((i) => !!i.logo)
}
