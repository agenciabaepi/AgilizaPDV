import { readSaasSession } from './saas-session'
import type { ModuloId } from './modulos'
import type { CalculoCancelamento, ContratoAnual } from './plano-anual'

export type SaasEmpresaResumo = {
  empresa_id: string
  nome: string
  cnpj: string | null
  codigo_acesso: number | null
  empresa_created_at: string | null
  assinatura_status: string | null
  plano: string | null
  valor_mensal: number | null
  trial_fim: string | null
  periodo_inicio: string | null
  periodo_fim: string | null
  asaas_customer_id: string | null
  asaas_subscription_id: string | null
  assinatura_created_at: string | null
  assinatura_updated_at: string | null
  razao_social: string | null
  config_email: string | null
  config_telefone: string | null
  loja_online_ativa: number | null
  loja_online_slug: string | null
  modulos_json: string | null
  produtos_count: number
  clientes_count: number
  usuarios_count: number
  vendas_count: number
  venda_itens_count: number
  categorias_count: number
  fornecedores_count: number
  nfce_autorizadas_count: number
  nfe_autorizadas_count: number
  registros_estimados_count: number
}

/** Tipos do que api/saas/_lib/painel.ts devolve. */
export type SaasSituacao = 'ativa' | 'trial' | 'pendente' | 'cancelada' | 'sem_assinatura'

export type SaasEmpresaPainel = SaasEmpresaResumo & {
  situacao: SaasSituacao
  formato: 'mensal' | 'anual'
  valor_mensal_equivalente: number
  responsavel_nome: string | null
  responsavel_email: string | null
  responsavel_telefone: string | null
  ultima_atividade_em: string | null
  ultima_atividade_origem: 'acesso' | 'venda' | 'caixa' | null
  trial_dias: number | null
  vence_dias: number | null
  sem_pagamento: boolean
}

export type SaasPendencia = {
  empresa_id: string
  nome: string
  valor: number
  desde: string | null
  motivo: 'mensalidade' | 'anual' | 'revisao' | 'trial' | 'cobranca'
  detalhe: string | null
}

export type SaasAlerta = {
  tipo: 'trial' | 'sem_acesso' | 'pagamento'
  empresa_id: string
  nome: string
  telefone: string | null
  dias: number | null
  data: string | null
  motivo?: SaasPendencia['motivo']
}

export type SaasFinanceiro = {
  mrr: number
  assinaturasNoMrr: number
  anuaisNoMrr: number
  ativasSemPagamento: number
  mrrSemPagamento: number
  recebidoMes: number
  pagamentosMes: number
  mes: string
  pendencias: SaasPendencia[]
}

export type SaasHistoricoAssinatura = {
  id: number
  status: string | null
  plano: string | null
  formato: string | null
  valor_mensal: number | null
  trial_fim: string | null
  periodo_fim: string | null
  status_anterior: string | null
  plano_anterior: string | null
  registrado_em: string
}

export type SaasCadastroEmpresa = {
  razao_social: string | null
  endereco: string | null
  telefone: string | null
  email: string | null
  loja_online_whatsapp: string | null
  loja_online_slug: string | null
  uf_emitente: string | null
  ie_emitente: string | null
}

export type SaasTotais = {
  empresas: number
  trial: number
  active: number
  pending: number
  cancelled: number
  semAssinatura: number
  produtos: number
  nfce: number
  nfe: number
  registros: number
}

export type SaasUsuario = {
  id: string
  nome: string
  login: string
  email: string | null
  role: string
  created_at: string
}

export type SaasPagamento = {
  id: string
  asaas_payment_id: string
  valor: number
  status: string
  pago_em: string | null
  created_at: string
}

function saasHeaders(): Record<string, string> {
  const session = readSaasSession()
  if (!session?.token) return {}
  return { 'X-Saas-Admin-Token': session.token }
}

async function saasApiPost<T extends { ok: boolean; error?: string }>(
  path: string,
  body: Record<string, unknown> = {}
): Promise<T> {
  const res = await fetch(`/api/saas/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...saasHeaders() },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  if (!text.trim()) {
    return {
      ok: false,
      error: res.status === 404
        ? 'API SaaS não encontrada. Reinicie o servidor ou faça deploy.'
        : `Servidor retornou resposta vazia (HTTP ${res.status}).`,
    } as T
  }
  try {
    return JSON.parse(text) as T
  } catch {
    return { ok: false, error: 'Resposta inválida do servidor SaaS.' } as T
  }
}

export async function saasLogin(email: string, password: string): Promise<{
  ok: boolean
  token?: string
  email?: string
  error?: string
}> {
  return saasApiPost('login', { email, password })
}

export async function fetchSaasPainel(): Promise<{
  ok: boolean
  empresas?: SaasEmpresaPainel[]
  totais?: SaasTotais
  financeiro?: SaasFinanceiro
  alertas?: SaasAlerta[]
  migracaoPendente?: boolean
  error?: string
}> {
  return saasApiPost('empresas')
}

export async function fetchSaasEmpresa(empresaId: string): Promise<{
  ok: boolean
  empresa?: SaasEmpresaPainel
  alertas?: SaasAlerta[]
  pendencia?: SaasPendencia | null
  cadastro?: SaasCadastroEmpresa | null
  contratos?: ContratoAnual[]
  historico?: SaasHistoricoAssinatura[]
  usuarios?: SaasUsuario[]
  pagamentos?: SaasPagamento[]
  certificado?: { configurado: boolean; updated_at?: string }
  migracaoPendente?: boolean
  error?: string
}> {
  return saasApiPost('empresa', { empresaId })
}

export async function updateSaasAssinatura(
  empresaId: string,
  data: {
    status?: string
    plano?: string
    trialDias?: number
    periodoDias?: number
    valorMensal?: number
  }
): Promise<{ ok: boolean; message?: string; error?: string }> {
  return saasApiPost('assinatura-update', { empresaId, ...data })
}

export async function updateSaasRecursos(
  empresaId: string,
  data: {
    modulos?: Record<ModuloId, boolean>
    lojaOnlineAtiva?: boolean
  }
): Promise<{ ok: boolean; message?: string; error?: string }> {
  return saasApiPost('recursos-update', { empresaId, ...data })
}

export async function excluirSaasEmpresa(
  empresaId: string,
  password: string
): Promise<{ ok: boolean; message?: string; error?: string }> {
  return saasApiPost('empresa-excluir', { empresaId, password })
}

export type SaasPlanoConfig = {
  id: string
  nome: string
  valor: number
  descricao: string
  notasFiscais: boolean
  lojaOnline: boolean
  destaque: boolean
  ativo: boolean
  recursos: string[]
  ordem: number
}

export async function fetchSaasPlanos(): Promise<{
  ok: boolean
  planos?: SaasPlanoConfig[]
  error?: string
}> {
  return saasApiPost('planos')
}

export async function updateSaasPlanos(
  planos: Array<{
    id: string
    nome?: string
    valor_mensal?: number
    descricao?: string
    notas_fiscais?: boolean
    loja_online?: boolean
    destaque?: boolean
    ativo?: boolean
    recursos?: string[]
    ordem?: number
  }>
): Promise<{ ok: boolean; message?: string; error?: string }> {
  return saasApiPost('planos-update', { planos })
}

export const ASSINATURA_STATUS_LABELS: Record<string, string> = {
  trial: 'Trial',
  active: 'Ativa',
  pending_payment: 'Pagamento pendente',
  expired: 'Expirada',
  cancelled: 'Cancelada',
  sem_assinatura: 'Sem assinatura',
}

export const PLANO_LABELS: Record<string, string> = {
  basic: 'Basic',
  pro: 'Pro',
  ultra: 'Ultra',
}

export type SaasContratoAnual = ContratoAnual & {
  aceite_ip: string | null
  empresas: { nome: string; cnpj: string | null } | null
  assinatura_avisos: { tipo: string; enviado_em: string | null; erro: string | null }[]
  email: string | null
  telefone: string | null
}

export type SaasAceiteAnual = {
  termos_texto: string
  termos_hash: string
  termos_versao: string
  aceite_em: string
  aceite_ip: string | null
  aceite_user_agent: string | null
  aceite_usuario_id: string
  aceite_usuario_nome: string | null
}

export async function fetchSaasAnuais(): Promise<{ ok: boolean; contratos?: SaasContratoAnual[]; error?: string }> {
  return saasApiPost('anuais')
}

export async function saasAnualAcao(
  contratoId: string,
  acao: 'simular' | 'cancelar' | 'concluir-revisao' | 'termos',
  valores: { totalDevido?: number; valorACobrar?: number } = {}
): Promise<{
  ok: boolean
  calculo?: CalculoCancelamento
  acessoAte?: string | null
  multaUrl?: string | null
  pendencia?: string | null
  aceite?: SaasAceiteAnual
  error?: string
}> {
  return saasApiPost('anual-acao', { contratoId, acao, ...valores })
}
