/**
 * Menu de categorias do topo da loja (barra abaixo do cabeçalho, menu lateral do celular e rodapé).
 * Automático: categorias principais que têm produtos. Personalizado: o lojista escolhe quais,
 * em que ordem e com que nome aparecem.
 */
import type { LojaOnlineCategoria } from './loja-online-types'
import type { LojaOnlineMenuCategoria } from './loja-online-categorias'

export type LojaOnlineMenuItem = {
  categoria_id: string
  /** Nome exibido no menu; vazio = nome da categoria. */
  rotulo?: string | null
}

export type LojaOnlineMenuConfig = {
  modo: 'auto' | 'personalizado'
  itens: LojaOnlineMenuItem[]
  mostrar_todos: boolean
  mostrar_outros: boolean
}

export const LOJA_ONLINE_MENU_PADRAO: LojaOnlineMenuConfig = {
  modo: 'auto',
  itens: [],
  mostrar_todos: true,
  mostrar_outros: true,
}

export function parseLojaOnlineMenuConfig(raw: string | null | undefined): LojaOnlineMenuConfig {
  if (!raw?.trim()) return { ...LOJA_ONLINE_MENU_PADRAO, itens: [] }
  try {
    const v = JSON.parse(raw) as Partial<LojaOnlineMenuConfig>
    const itens = Array.isArray(v.itens)
      ? v.itens
          .filter((i): i is LojaOnlineMenuItem => !!i && typeof i.categoria_id === 'string' && !!i.categoria_id)
          .map((i) => ({ categoria_id: i.categoria_id, rotulo: typeof i.rotulo === 'string' ? i.rotulo : null }))
      : []
    return {
      modo: v.modo === 'personalizado' ? 'personalizado' : 'auto',
      itens,
      mostrar_todos: v.mostrar_todos !== false,
      mostrar_outros: v.mostrar_outros !== false,
    }
  } catch {
    return { ...LOJA_ONLINE_MENU_PADRAO, itens: [] }
  }
}

export function serializeLojaOnlineMenuConfig(config: LojaOnlineMenuConfig): string | null {
  const padrao =
    config.modo === 'auto' && config.mostrar_todos && config.mostrar_outros && config.itens.length === 0
  if (padrao) return null
  return JSON.stringify({
    modo: config.modo,
    itens: config.itens.map((i) => ({
      categoria_id: i.categoria_id,
      rotulo: i.rotulo?.trim() || null,
    })),
    mostrar_todos: config.mostrar_todos,
    mostrar_outros: config.mostrar_outros,
  })
}

/** Aplica a configuração sobre o menu automático. Categorias apagadas/inativas somem sozinhas. */
export function aplicarLojaOnlineMenuConfig(
  config: LojaOnlineMenuConfig,
  categorias: LojaOnlineCategoria[],
  menuAutomatico: LojaOnlineMenuCategoria[]
): LojaOnlineMenuCategoria[] {
  if (config.modo !== 'personalizado') return menuAutomatico
  const byId = new Map(categorias.map((c) => [c.id, c]))
  const out: LojaOnlineMenuCategoria[] = []
  config.itens.forEach((item, index) => {
    const cat = byId.get(item.categoria_id)
    if (!cat) return
    out.push({ id: cat.id, nome: item.rotulo?.trim() || cat.nome, ordem: index })
  })
  return out
}
