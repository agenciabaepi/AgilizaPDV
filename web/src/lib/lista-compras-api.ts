import { supabase, tokenSessaoAtual } from './supabase'

/** Item da lista de compras (tabela `lista_compras`, isolada por empresa pelo token do painel). */
export type ItemListaCompras = {
  id: string
  empresa_id: string
  produto_id: string | null
  descricao: string
  quantidade: number
  unidade: string
  observacao: string | null
  comprado: boolean
  criado_por: string | null
  created_at: string
  comprado_em: string | null
}

export type ProdutoParaLista = {
  id: string
  nome: string
  codigo_barras: string | null
  unidade: string | null
  estoque_atual: number | null
  estoque_minimo: number | null
}

export type NovoItemListaCompras = {
  produto_id?: string | null
  descricao: string
  quantidade: number
  unidade: string
  observacao?: string | null
  criado_por?: string | null
}

function exigirSessao() {
  if (!tokenSessaoAtual()) {
    throw new Error('Para usar a lista de compras, saia e entre novamente no painel.')
  }
}

function traduzirErro(error: { message?: string; code?: string }): Error {
  const msg = error.message ?? ''
  if (error.code === 'PGRST205' || error.code === '42P01' || msg.includes('lista_compras')) {
    return new Error('A lista de compras ainda não foi ativada no banco (rode o SQL supabase-lista-compras.sql).')
  }
  return new Error(msg || 'Falha ao acessar a lista de compras.')
}

export async function listarListaCompras(empresaId: string): Promise<ItemListaCompras[]> {
  exigirSessao()
  const { data, error } = await supabase
    .from('lista_compras')
    .select('*')
    .eq('empresa_id', empresaId)
    .order('comprado', { ascending: true })
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) throw traduzirErro(error)
  return ((data ?? []) as ItemListaCompras[]).map((i) => ({ ...i, quantidade: Number(i.quantidade) || 0 }))
}

export async function adicionarItemListaCompras(empresaId: string, item: NovoItemListaCompras): Promise<ItemListaCompras> {
  exigirSessao()
  const { data, error } = await supabase
    .from('lista_compras')
    .insert({
      empresa_id: empresaId,
      produto_id: item.produto_id || null,
      descricao: item.descricao.trim(),
      quantidade: item.quantidade,
      unidade: item.unidade.trim().toUpperCase() || 'UN',
      observacao: item.observacao?.trim() || null,
      criado_por: item.criado_por || null,
    })
    .select('*')
    .single()
  if (error) throw traduzirErro(error)
  return { ...(data as ItemListaCompras), quantidade: Number((data as ItemListaCompras).quantidade) || 0 }
}

export async function atualizarItemListaCompras(
  id: string,
  patch: Partial<Pick<ItemListaCompras, 'quantidade' | 'unidade' | 'observacao' | 'descricao' | 'comprado'>>
): Promise<void> {
  exigirSessao()
  const upd: Record<string, unknown> = { ...patch }
  if ('comprado' in patch) upd.comprado_em = patch.comprado ? new Date().toISOString() : null
  const { error } = await supabase.from('lista_compras').update(upd).eq('id', id)
  if (error) throw traduzirErro(error)
}

export async function removerItensListaCompras(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  exigirSessao()
  const { error } = await supabase.from('lista_compras').delete().in('id', ids)
  if (error) throw traduzirErro(error)
}

/** Busca produtos ativos por nome, código de barras ou SKU (para escolher um já cadastrado). */
export async function buscarProdutosParaLista(empresaId: string, termo: string): Promise<ProdutoParaLista[]> {
  const t = termo.trim().replace(/[%,()]/g, ' ')
  if (t.length < 2) return []
  const { data, error } = await supabase
    .from('produtos')
    .select('id, nome, codigo_barras, unidade, estoque_atual, estoque_minimo')
    .eq('empresa_id', empresaId)
    .eq('ativo', 1)
    .or(`nome.ilike.%${t}%,codigo_barras.ilike.%${t}%,sku.ilike.%${t}%`)
    .order('nome')
    .limit(12)
  if (error) throw new Error(error.message)
  return (data ?? []) as ProdutoParaLista[]
}
