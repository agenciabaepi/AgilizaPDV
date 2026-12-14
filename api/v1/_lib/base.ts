/** Utilitários da API de integração. Toda consulta é filtrada pela empresa dona da chave. */
import { getSupabaseAdmin } from '../../assinaturas/_lib/supabase'

export const db = () => getSupabaseAdmin()

export class ApiErro extends Error {
  constructor(public status: number, public codigo: string, mensagem: string) {
    super(mensagem)
  }
}

export type Params = Record<string, unknown>
export type Linha = Record<string, any>

const FUSO = '-03:00' // Horário de Brasília (sem horário de verão desde 2019).
const PAGINA_BANCO = 1000
const MAX_LINHAS = 50_000
const LOTE_IN = 200

export const num = (v: unknown) => Number(v) || 0
export const arred = (v: number) => Math.round(v * 100) / 100

export function hojeIso(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
}

export function addDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const inicioDoDia = (iso: string) => `${iso}T00:00:00${FUSO}`
export const fimDoDia = (iso: string) => `${addDias(iso, 1)}T00:00:00${FUSO}`

export function texto(p: Params, nome: string): string | undefined {
  const v = p[nome]
  const s = v == null ? '' : String(Array.isArray(v) ? v[0] : v).trim()
  return s || undefined
}

export function data(p: Params, nome: string): string | undefined {
  const s = texto(p, nome)
  if (!s) return undefined
  const d = new Date(`${s}T12:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    throw new ApiErro(400, 'parametro_invalido', `"${nome}" deve ser uma data válida no formato AAAA-MM-DD.`)
  }
  return s
}

export function booleano(p: Params, nome: string): boolean | undefined {
  const s = texto(p, nome)?.toLowerCase()
  if (s === undefined) return undefined
  if (s === 'true' || s === '1') return true
  if (s === 'false' || s === '0') return false
  throw new ApiErro(400, 'parametro_invalido', `"${nome}" deve ser true ou false.`)
}

export function inteiro(p: Params, nome: string, padrao: number, max: number): number {
  const s = texto(p, nome)
  if (s === undefined) return padrao
  const n = Number(s)
  if (!Number.isInteger(n) || n < 1) throw new ApiErro(400, 'parametro_invalido', `"${nome}" deve ser um número inteiro positivo.`)
  return Math.min(n, max)
}

/** Termo de busca seguro para os filtros ilike/or do PostgREST. */
export function termoBusca(p: Params): string | undefined {
  return texto(p, 'busca')?.replace(/[,()*%_\\"]/g, ' ').trim() || undefined
}

/** Lê todas as linhas de uma consulta (em páginas), até o limite de segurança. */
export async function todas(montar: () => any): Promise<{ linhas: Linha[]; truncado: boolean }> {
  const linhas: Linha[] = []
  for (let de = 0; de < MAX_LINHAS; de += PAGINA_BANCO) {
    const { data: rows, error } = await montar().range(de, de + PAGINA_BANCO - 1)
    if (error) throw error
    linhas.push(...((rows ?? []) as Linha[]))
    if (!rows || rows.length < PAGINA_BANCO) return { linhas, truncado: false }
  }
  return { linhas, truncado: true }
}

export async function emLotes(tabela: string, colunas: string, coluna: string, ids: string[], empresaId?: string): Promise<Linha[]> {
  const unicos = [...new Set(ids.filter(Boolean))]
  const out: Linha[] = []
  for (let i = 0; i < unicos.length; i += LOTE_IN) {
    const lote = unicos.slice(i, i + LOTE_IN)
    const { linhas } = await todas(() => {
      let q = db().from(tabela).select(colunas).in(coluna, lote)
      if (empresaId) q = q.eq('empresa_id', empresaId)
      return q.order('id')
    })
    out.push(...linhas)
  }
  return out
}

export async function nomes(tabela: string, ids: unknown[], empresaId: string): Promise<Map<string, string>> {
  const coluna = tabela === 'fornecedores' ? 'razao_social' : 'nome'
  const rows = await emLotes(tabela, `id, ${coluna}`, 'id', ids.map((i) => (i == null ? '' : String(i))), empresaId)
  return new Map(rows.map((r) => [String(r.id), String(r[coluna] ?? '').trim()]))
}

export async function umDaEmpresa(tabela: string, colunas: string, id: string, empresaId: string, rotulo: string): Promise<Linha> {
  const { data: row, error } = await db().from(tabela).select(colunas).eq('empresa_id', empresaId).eq('id', id).maybeSingle()
  if (error) throw error
  if (!row) throw new ApiErro(404, 'nao_encontrado', `${rotulo} não encontrado(a).`)
  return row as unknown as Linha
}

export function paginacao(p: Params) {
  const pagina = inteiro(p, 'pagina', 1, 100_000)
  const limite = inteiro(p, 'limite', 50, 200)
  return { pagina, limite, de: (pagina - 1) * limite }
}

export function envelope(itens: unknown[], total: number, pg: { pagina: number; limite: number }, extra: Linha = {}) {
  return {
    dados: itens,
    paginacao: { pagina: pg.pagina, limite: pg.limite, total_registros: total, total_paginas: Math.ceil(total / pg.limite) },
    ...extra,
  }
}

/** Página direto no banco, com contagem total. */
export async function listar(q: any, p: Params, mapa: (rows: Linha[]) => unknown[] | Promise<unknown[]>) {
  const pg = paginacao(p)
  const { data: rows, error, count } = await q.range(pg.de, pg.de + pg.limite - 1)
  if (error) {
    if (error.code === 'PGRST103') {
      const primeira = await q.range(0, 0) // página além do fim: busca só o total
      if (primeira.error) throw primeira.error
      return envelope([], primeira.count ?? 0, pg)
    }
    throw error
  }
  return envelope(await mapa((rows ?? []) as Linha[]), count ?? 0, pg)
}
