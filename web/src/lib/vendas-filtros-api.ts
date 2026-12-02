import { supabase } from './supabase'

/** Pagamentos e itens das vendas listadas, para filtrar a página Vendas por forma de pagamento e produto. */
export type ExtrasVenda = {
  formas: string[]
  produtos: { produto_id: string | null; descricao: string }[]
}

async function emLotes<T>(tabela: string, colunas: string, ids: string[]): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const lote = ids.slice(i, i + 200)
    let de = 0
    // Paginado: o Supabase devolve no máximo 1000 linhas por consulta.
    for (;;) {
      const { data, error } = await supabase.from(tabela).select(colunas).in('venda_id', lote).range(de, de + 999)
      if (error) throw new Error(error.message)
      const linhas = (data ?? []) as unknown as T[]
      out.push(...linhas)
      if (linhas.length < 1000) break
      de += 1000
    }
  }
  return out
}

export async function carregarExtrasVendas(vendaIds: string[]): Promise<Record<string, ExtrasVenda>> {
  const ids = [...new Set(vendaIds.filter(Boolean))]
  if (ids.length === 0) return {}
  const [pags, itens] = await Promise.all([
    emLotes<{ venda_id: string; forma: string }>('pagamentos', 'venda_id, forma', ids),
    emLotes<{ venda_id: string; produto_id: string | null; descricao: string }>(
      'venda_itens',
      'venda_id, produto_id, descricao',
      ids
    ),
  ])
  const out: Record<string, ExtrasVenda> = {}
  const pegar = (id: string) => (out[id] ??= { formas: [], produtos: [] })
  for (const p of pags) {
    const e = pegar(p.venda_id)
    if (!e.formas.includes(p.forma)) e.formas.push(p.forma)
  }
  for (const it of itens) pegar(it.venda_id).produtos.push({ produto_id: it.produto_id, descricao: it.descricao ?? '' })
  return out
}
