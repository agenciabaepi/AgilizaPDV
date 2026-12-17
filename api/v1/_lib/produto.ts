/** Leitura de produtos, compartilhada entre consultas e escrita. */
import { nomes, num, type Linha, db } from './base'

export const PRODUTO_COLS =
  'id, codigo, nome, sku, codigo_barras, descricao, imagem, preco, custo, markup, unidade, ativo, controla_estoque, estoque_atual, estoque_minimo, alerta_estoque_minimo, categoria_id, marca_id, fornecedor_id, produto_pai_id, variacao_valores_json, ncm, cfop, loja_online, created_at, updated_at'

const flag = (v: unknown) => num(v) === 1
const str = (v: unknown) => (v == null || v === '' ? null : String(v))

export function estoqueBaixo(r: Linha): boolean {
  return (
    flag(r.ativo) && flag(r.controla_estoque) &&
    (r.alerta_estoque_minimo == null || flag(r.alerta_estoque_minimo)) &&
    num(r.estoque_atual) <= num(r.estoque_minimo)
  )
}

/**
 * Mesma regra do painel (web/src/lib/estoque-baixo.ts): em produto com variações o estoque fica nelas,
 * então o saldo do principal é ignorado. Devolve as linhas baixas e a contagem por produto.
 */
export function analisarEstoqueBaixo(rows: Linha[]): { linhas: Linha[]; produtos: number } {
  const comVariacoes = new Set(rows.map((r) => r.produto_pai_id).filter(Boolean))
  // Alerta desligado no principal vale para todas as variações.
  const semAlerta = new Set(rows.filter((r) => r.alerta_estoque_minimo === 0).map((r) => r.id))
  const linhas = rows.filter((r) => !comVariacoes.has(r.id) && !semAlerta.has(r.produto_pai_id) && estoqueBaixo(r))
  return { linhas, produtos: new Set(linhas.map((r) => r.produto_pai_id || r.id)).size }
}

function json(v: unknown): unknown {
  try {
    return v ? JSON.parse(String(v)) : null
  } catch {
    return null
  }
}

/** Imagem antiga em base64 não vai na resposta (são centenas de KB por produto). */
const link = (v: unknown) => (/^https?:\/\//i.test(String(v ?? '')) ? String(v) : null)

async function principaisSemAlerta(ids: unknown[], empresaId: string): Promise<Set<unknown>> {
  const unicos = [...new Set(ids.filter(Boolean))] as string[]
  if (!unicos.length) return new Set()
  const { data, error } = await db().from('produtos').select('id')
    .eq('empresa_id', empresaId).eq('alerta_estoque_minimo', 0).in('id', unicos)
  if (error) throw error
  return new Set((data ?? []).map((r) => r.id))
}

export async function mapProdutos(rows: Linha[], empresaId: string) {
  const [categorias, marcas, semAlerta] = await Promise.all([
    nomes('categorias', rows.map((r) => r.categoria_id), empresaId),
    nomes('marcas', rows.map((r) => r.marca_id), empresaId),
    principaisSemAlerta(rows.map((r) => r.produto_pai_id), empresaId),
  ])
  return rows.map((r) => ({
    id: r.id,
    codigo: r.codigo,
    nome: r.nome,
    sku: str(r.sku),
    codigo_barras: str(r.codigo_barras),
    descricao: str(r.descricao),
    imagem_url: link(r.imagem),
    preco: num(r.preco),
    custo: num(r.custo),
    markup: num(r.markup),
    unidade: str(r.unidade) ?? 'UN',
    ativo: flag(r.ativo),
    controla_estoque: flag(r.controla_estoque),
    estoque_atual: num(r.estoque_atual),
    estoque_minimo: num(r.estoque_minimo),
    estoque_baixo: !semAlerta.has(r.produto_pai_id) && estoqueBaixo(r),
    categoria_id: str(r.categoria_id),
    categoria_nome: categorias.get(String(r.categoria_id)) || null,
    marca_id: str(r.marca_id),
    marca_nome: marcas.get(String(r.marca_id)) || null,
    fornecedor_id: str(r.fornecedor_id),
    produto_pai_id: str(r.produto_pai_id),
    variacao: json(r.variacao_valores_json),
    ncm: str(r.ncm),
    cfop: str(r.cfop),
    na_loja_online: flag(r.loja_online),
    criado_em: r.created_at,
    atualizado_em: r.updated_at,
  }))
}
