import { supabase } from './supabase'

export type FotoProduto = { id: string; nome: string; url: string }

const LIMITE = 48

/** Fotos dos produtos da categoria e das subcategorias; sem nenhuma, as da loja toda. */
export async function fotosDosProdutos(
  empresaId: string,
  categoriaId: string | null
): Promise<{ fotos: FotoProduto[]; daCategoria: boolean }> {
  const buscar = async (ids: string[] | null): Promise<FotoProduto[]> => {
    let q = supabase
      .from('produtos')
      .select('id, nome, imagem')
      .eq('empresa_id', empresaId)
      .eq('ativo', 1)
      .like('imagem', 'http%')
    if (ids) q = q.in('categoria_id', ids)
    const { data, error } = await q.order('created_at', { ascending: false }).limit(LIMITE)
    if (error) throw error
    const vistas = new Set<string>()
    return (data ?? [])
      .map((p) => ({ id: String(p.id), nome: String(p.nome), url: String(p.imagem) }))
      .filter((p) => !vistas.has(p.url) && vistas.add(p.url))
  }

  if (categoriaId) {
    const { data, error } = await supabase.from('categorias').select('id, parent_id').eq('empresa_id', empresaId)
    if (error) throw error
    const ids = [categoriaId]
    for (let i = 0; i < ids.length; i += 1) {
      for (const c of data ?? []) if (c.parent_id === ids[i] && !ids.includes(c.id)) ids.push(c.id)
    }
    const fotos = await buscar(ids)
    if (fotos.length) return { fotos, daCategoria: true }
  }
  return { fotos: await buscar(null), daCategoria: false }
}
