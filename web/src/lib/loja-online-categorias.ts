import type { LojaOnlineCategoria, LojaOnlineProduto } from './loja-online-types'

export const LOJA_ONLINE_SEM_CATEGORIA = '__sem__'

export type LojaOnlineMenuCategoria = {
  id: string
  nome: string
  ordem: number
}

export function isProdutoNaCategoriaMenu(
  produto: LojaOnlineProduto,
  categoriaId: string,
  categorias: LojaOnlineCategoria[]
): boolean {
  if (categoriaId === LOJA_ONLINE_SEM_CATEGORIA) return !produto.categoria_id
  if (!produto.categoria_id) return false
  const byId = new Map(categorias.map((c) => [c.id, c]))
  let currentId: string | null = produto.categoria_id
  const seen = new Set<string>()
  while (currentId && !seen.has(currentId)) {
    seen.add(currentId)
    if (currentId === categoriaId) return true
    currentId = byId.get(currentId)?.parent_id ?? null
  }
  return false
}

export function buildLojaOnlineMenuCategorias(
  categorias: LojaOnlineCategoria[],
  produtoCategoriaIds: (string | null)[]
): LojaOnlineMenuCategoria[] {
  const byId = new Map(categorias.map((c) => [c.id, c]))
  const rootIds = new Set<string>()

  for (const catId of produtoCategoriaIds) {
    if (!catId) continue
    let currentId: string | null = catId
    let rootId = catId
    const seen = new Set<string>()
    while (currentId && !seen.has(currentId)) {
      seen.add(currentId)
      const cat = byId.get(currentId)
      if (!cat) break
      rootId = currentId
      currentId = cat.parent_id
    }
    rootIds.add(rootId)
  }

  return categorias
    .filter((c) => rootIds.has(c.id))
    .map((c) => ({ id: c.id, nome: c.nome, ordem: c.ordem }))
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'))
}

export function filterProdutosPorCategoriaMenu(
  produtos: LojaOnlineProduto[],
  categoriaId: string | null,
  categorias: LojaOnlineCategoria[]
): LojaOnlineProduto[] {
  if (!categoriaId) return produtos
  return produtos.filter((p) => isProdutoNaCategoriaMenu(p, categoriaId, categorias))
}

/** Caminho da categoria, da raiz até a categoria do produto (ex.: Acessórios › Fontes › Fontes tipo C). */
export function buildLojaOnlineCategoriaCaminho(
  categoriaId: string | null | undefined,
  categorias: LojaOnlineCategoria[]
): LojaOnlineCategoria[] {
  if (!categoriaId) return []
  const byId = new Map(categorias.map((c) => [c.id, c]))
  const caminho: LojaOnlineCategoria[] = []
  const seen = new Set<string>()
  let currentId: string | null = categoriaId
  while (currentId && !seen.has(currentId)) {
    seen.add(currentId)
    const cat = byId.get(currentId)
    if (!cat) break
    caminho.unshift(cat)
    currentId = cat.parent_id
  }
  return caminho
}

/**
 * Produtos relacionados: primeiro os da mesma categoria, depois os das categorias-mãe
 * (quanto mais perto na árvore, antes aparece). Esgotados e o próprio produto ficam de fora.
 */
export function buildLojaOnlineProdutosRelacionados(
  produto: LojaOnlineProduto,
  produtos: LojaOnlineProduto[],
  categorias: LojaOnlineCategoria[],
  limite = 12
): LojaOnlineProduto[] {
  const caminho = buildLojaOnlineCategoriaCaminho(produto.categoria_id, categorias)
  if (caminho.length === 0) {
    if (!produto.categoria_id) return []
    caminho.push({ id: produto.categoria_id } as LojaOnlineCategoria)
  }
  // profundidade de cada ancestral do produto (raiz = 1, categoria do produto = caminho.length)
  const profundidade = new Map(caminho.map((c, i) => [c.id, i + 1]))
  const byId = new Map(categorias.map((c) => [c.id, c]))

  const pontuar = (catId: string | null): number => {
    const seen = new Set<string>()
    let currentId = catId
    while (currentId && !seen.has(currentId)) {
      seen.add(currentId)
      const p = profundidade.get(currentId)
      if (p) return p
      currentId = byId.get(currentId)?.parent_id ?? null
    }
    return 0
  }

  return produtos
    .filter(
      (p) =>
        p.id !== produto.id &&
        p.produto_pai_id !== produto.id &&
        !(p.controla_estoque && (p.estoque_atual ?? 0) <= 0)
    )
    .map((p, index) => ({ p, index, score: pontuar(p.categoria_id) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limite)
    .map((x) => x.p)
}
