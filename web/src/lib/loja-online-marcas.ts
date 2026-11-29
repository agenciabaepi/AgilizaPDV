/**
 * Carrossel "Marcas que trabalhamos" na home da loja online.
 * O lojista escolhe as marcas (do cadastro), envia o logo de cada uma e define a ordem.
 */

export type LojaOnlineMarcaItem = {
  marca_id: string
  /** Nome da marca no momento em que foi adicionada (texto alternativo do logo). */
  nome: string
  /** URL do logo (ou data URL antes de salvar). */
  logo: string | null
}

export type LojaOnlineMarcasConfig = {
  ativo: boolean
  titulo: string
  itens: LojaOnlineMarcaItem[]
}

export const LOJA_ONLINE_MARCAS_TITULO_PADRAO = 'Marcas que trabalhamos'

export const LOJA_ONLINE_MARCAS_PADRAO: LojaOnlineMarcasConfig = {
  ativo: false,
  titulo: '',
  itens: [],
}

export function parseLojaOnlineMarcasConfig(raw: string | null | undefined): LojaOnlineMarcasConfig {
  if (!raw?.trim()) return { ...LOJA_ONLINE_MARCAS_PADRAO, itens: [] }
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
      itens,
    }
  } catch {
    return { ...LOJA_ONLINE_MARCAS_PADRAO, itens: [] }
  }
}

export function serializeLojaOnlineMarcasConfig(config: LojaOnlineMarcasConfig): string | null {
  if (!config.ativo && config.itens.length === 0 && !config.titulo.trim()) return null
  return JSON.stringify({
    ativo: config.ativo,
    titulo: config.titulo.trim(),
    itens: config.itens.map((i) => ({ marca_id: i.marca_id, nome: i.nome, logo: i.logo })),
  })
}

/** Marcas que aparecem na vitrine: só com logo, e só se o carrossel estiver ligado. */
export function lojaOnlineMarcasVisiveis(config: LojaOnlineMarcasConfig): LojaOnlineMarcaItem[] {
  if (!config.ativo) return []
  return config.itens.filter((i) => !!i.logo)
}
