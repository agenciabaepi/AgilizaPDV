import { getSupabaseAdmin } from '../../assinaturas/_lib/supabase'
import { loadPlanosPublic } from '../../assinaturas/_lib/planos-service'
import {
  montarPainel,
  type AtividadeResumo,
  type ContratoResumo,
  type PagamentoResumo,
  type ResponsavelResumo,
} from './painel'
import type { SaasEmpresaResumo } from './types'

const PAGINA = 1000

type Filtro = { coluna: string; valor: string }
type ErroBanco = { code?: string; message: string }

/** Tabela, view ou coluna que ainda não existe no banco (migração não executada). */
export function estruturaAusente(error: ErroBanco): boolean {
  return ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(String(error.code))
}

/** Lê todas as linhas, em páginas: o Supabase corta a resposta em 1.000. */
async function lerTudo<T>(tabela: string, colunas: string, ordem: string, filtros: Filtro[] = []): Promise<T[]> {
  const linhas: T[] = []
  for (let de = 0; ; de += PAGINA) {
    let q = getSupabaseAdmin().from(tabela).select(colunas).order(ordem, { ascending: true })
    for (const f of filtros) q = q.eq(f.coluna, f.valor)
    const { data, error } = await q.range(de, de + PAGINA - 1)
    if (error) throw error
    linhas.push(...((data ?? []) as unknown as T[]))
    if ((data ?? []).length < PAGINA) return linhas
  }
}

/** Igual a lerTudo, mas devolve null se a migração da tabela ainda não rodou. */
async function lerSeExistir<T>(tabela: string, colunas: string, ordem: string, filtros?: Filtro[]): Promise<T[] | null> {
  try {
    return await lerTudo<T>(tabela, colunas, ordem, filtros)
  } catch (err) {
    if (estruturaAusente(err as ErroBanco)) return null
    throw err
  }
}

type LinhaUsuario = { id: string; empresa_id: string; nome: string | null; email: string | null; created_at: string | null }

/** Dados do painel, de todas as empresas ou de uma só. */
export async function carregarPainel(empresaId?: string) {
  const f: Filtro[] = empresaId ? [{ coluna: 'empresa_id', valor: empresaId }] : []
  const [resumos, planos, formatos, contratos, pagamentos, atividades, admins] = await Promise.all([
    lerTudo<SaasEmpresaResumo>('saas_empresa_resumo', '*', 'empresa_id', f),
    loadPlanosPublic(true),
    lerSeExistir<{ empresa_id: string; formato: 'mensal' | 'anual' }>('empresa_assinaturas', 'empresa_id, formato', 'empresa_id', f),
    lerSeExistir<ContratoResumo>(
      'assinatura_contratos_anuais',
      'empresa_id, status, valor_mensal_anual, inicio, fim, inadimplente_desde, em_revisao, motivo_revisao',
      'id',
      f
    ),
    lerSeExistir<PagamentoResumo>('assinatura_pagamentos', 'empresa_id, valor, status, pago_em', 'id', f),
    lerSeExistir<AtividadeResumo>('saas_empresa_atividade', '*', 'empresa_id', f),
    lerTudo<LinhaUsuario>('usuarios', 'id, empresa_id, nome, email, created_at', 'id', [...f, { coluna: 'role', valor: 'admin' }]),
  ])

  // Responsável = administrador mais antigo da empresa (quem fez o cadastro).
  const responsaveis = new Map<string, ResponsavelResumo>()
  for (const u of admins.sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))) {
    responsaveis.set(u.empresa_id, { empresa_id: u.empresa_id, nome: u.nome, email: u.email })
  }
  const formatoDe = new Map((formatos ?? []).map((l) => [l.empresa_id, l.formato]))

  const painel = montarPainel({
    empresas: resumos
      .map((r) => ({ ...r, formato: formatoDe.get(r.empresa_id) ?? null }))
      .sort((a, b) => Date.parse(b.empresa_created_at ?? '') - Date.parse(a.empresa_created_at ?? '') || 0),
    precos: Object.fromEntries(planos.map((p) => [p.id, p.valor])),
    contratos: contratos ?? [],
    pagamentos: pagamentos ?? [],
    atividades: atividades ?? [],
    responsaveis: [...responsaveis.values()],
    agora: new Date(),
  })
  return { ...painel, migracaoPendente: atividades === null }
}
