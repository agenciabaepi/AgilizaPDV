import { supabase, tokenSessaoAtual } from './supabase'
import { ensureCategoriasDespesaSeed } from './contas-pagar-api'
import { invalidateProdutosCaches } from './web-electron-api'
import { invalidateLojaOnlineCatalogCache } from './loja-online-catalog-cache'
import { labelCombinacao, parseVariacaoEixos, parseVariacaoValores } from './produto-variacoes'
import { decodificarXml, limparDoc } from './nfe-xml'
import type { montarEnvio, ProdutoCatalogo, VinculoSalvo } from './importar-nfe'

export type NfeEntrada = {
  id: string
  chave: string
  numero: string | null
  emissao: string | null
  fornecedor_nome: string | null
  valor_total: number
  status: 'IMPORTADA' | 'ESTORNADA'
  itens: { produto_id: string; nome: string; quantidade: number; criado: boolean }[]
  contas_ids: string[]
  created_at: string
}

export type ResultadoImportacao = { id: string; criados: number; alterados: number; contas: number; itens: NfeEntrada['itens'] }

const MSG_SQL = 'Falta rodar no Supabase o script web/sql/supabase-importar-nfe.sql.'
const MSG_SESSAO = 'Sua sessão precisa ser renovada. Saia, entre de novo e repita a importação.'

function traduzir(error: { code?: string; message: string }): Error {
  if (['42P01', 'PGRST202', 'PGRST205'].includes(String(error.code))) return new Error(MSG_SQL)
  if (error.code === '42501') return new Error(MSG_SESSAO)
  if (error.code === '23505') return new Error('Esta nota já foi importada.')
  return new Error(error.message)
}

function exigirSessao(): void {
  if (!tokenSessaoAtual()) throw new Error(MSG_SESSAO)
}

export async function listarNotasImportadas(empresaId: string): Promise<NfeEntrada[]> {
  exigirSessao()
  const { data, error } = await supabase
    .from('nfe_entradas')
    .select('id, chave, numero, emissao, fornecedor_nome, valor_total, status, itens, contas_ids, created_at')
    .eq('empresa_id', empresaId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw traduzir(error)
  return (data ?? []).map((n) => ({ ...n, valor_total: Number(n.valor_total) || 0 })) as NfeEntrada[]
}

export async function notaJaImportada(empresaId: string, chave: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('nfe_entradas').select('id').eq('empresa_id', empresaId).eq('chave', chave).eq('status', 'IMPORTADA').limit(1)
  if (error) throw traduzir(error)
  return !!data?.length
}

export async function carregarCatalogo(empresaId: string): Promise<ProdutoCatalogo[]> {
  const linhas: Record<string, unknown>[] = []
  // O Supabase corta a resposta em 1.000 linhas.
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from('produtos')
      .select('id, codigo, nome, sku, codigo_barras, custo, preco, markup, unidade, ativo, controla_estoque, produto_pai_id, variacao_eixos_json, variacao_valores_json')
      .eq('empresa_id', empresaId)
      .order('id')
      .range(de, de + 999)
    if (error) throw error
    linhas.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  const eixosDe = new Map(linhas.filter((l) => l.variacao_eixos_json).map((l) => [l.id, parseVariacaoEixos(l.variacao_eixos_json as string)]))
  return linhas
    .filter((l) => l.sku !== '__AGILIZA_NFE_AVULSA__')
    .map((l) => ({
      id: String(l.id),
      codigo: l.codigo != null ? Number(l.codigo) : null,
      nome: String(l.nome ?? ''),
      sku: (l.sku as string | null) ?? null,
      codigo_barras: (l.codigo_barras as string | null) ?? null,
      custo: Number(l.custo) || 0,
      preco: Number(l.preco) || 0,
      markup: Number(l.markup) || 0,
      unidade: String(l.unidade ?? 'UN'),
      ativo: Number(l.ativo) === 1,
      controla_estoque: Number(l.controla_estoque) === 1,
      pai_id: (l.produto_pai_id as string | null) ?? null,
      variacao: l.produto_pai_id
        ? labelCombinacao(eixosDe.get(l.produto_pai_id) ?? [], parseVariacaoValores(l.variacao_valores_json as string)) || String(l.nome)
        : null,
    }))
}

export async function carregarVinculos(empresaId: string, docFornecedor: string): Promise<VinculoSalvo[]> {
  const doc = limparDoc(docFornecedor)
  const { data, error } = await supabase
    .from('fornecedor_produto_codigos')
    .select('codigo, unidade, produto_id, fator')
    .eq('empresa_id', empresaId)
    .eq('fornecedor_doc', doc.length === 14 ? doc.slice(0, 8) : doc)
  if (error) throw traduzir(error)
  return (data ?? []).map((v) => ({ ...v, fator: Number(v.fator) || 1 })) as VinculoSalvo[]
}

export async function importarNota(empresaId: string, envio: ReturnType<typeof montarEnvio>): Promise<ResultadoImportacao> {
  exigirSessao()
  // Garante a categoria "Fornecedores" das contas a pagar; sem ela, a conta só fica sem categoria.
  if (envio.contas.length) await ensureCategoriasDespesaSeed(empresaId).catch(() => undefined)
  const { data, error } = await supabase.rpc('importar_nfe_entrada', { p: envio })
  if (error) throw traduzir(error)
  invalidateProdutosCaches(empresaId)
  invalidateLojaOnlineCatalogCache(empresaId)
  return data as ResultadoImportacao
}

export async function estornarNota(empresaId: string, id: string): Promise<{ contas_canceladas: number; contas_pagas: number }> {
  exigirSessao()
  const { data, error } = await supabase.rpc('estornar_nfe_entrada', { p_id: id })
  if (error) throw traduzir(error)
  invalidateProdutosCaches(empresaId)
  invalidateLojaOnlineCatalogCache(empresaId)
  return data as { contas_canceladas: number; contas_pagas: number }
}

export type ArquivoXml = { nome: string; xml: string }

/** Aceita XMLs soltos e .zip com vários. */
export async function lerArquivos(arquivos: File[]): Promise<ArquivoXml[]> {
  const saida: ArquivoXml[] = []
  for (const f of arquivos) {
    if (f.size > 20 * 1024 * 1024) throw new Error(`"${f.name}" é grande demais (máximo de 20 MB).`)
    const bytes = new Uint8Array(await f.arrayBuffer())
    if (/\.zip$/i.test(f.name) || (bytes[0] === 0x50 && bytes[1] === 0x4b)) {
      const JSZip = (await import('jszip')).default
      const zip = await JSZip.loadAsync(bytes)
      const nomes = Object.values(zip.files).filter((z) => !z.dir && /\.xml$/i.test(z.name) && !z.name.startsWith('__MACOSX'))
      if (nomes.length > 100) throw new Error('O ZIP tem mais de 100 notas. Divida em arquivos menores.')
      for (const z of nomes) saida.push({ nome: z.name.split('/').pop() ?? z.name, xml: decodificarXml(await z.async('uint8array')) })
    } else saida.push({ nome: f.name, xml: decodificarXml(bytes) })
  }
  return saida
}
