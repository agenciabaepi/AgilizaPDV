import { formatPhone } from './validators'
import type { SaasAlerta, SaasEmpresaPainel, SaasPendencia, SaasSituacao } from './saas-api'

export const SITUACAO_LABEL: Record<SaasSituacao, string> = {
  ativa: 'Ativa',
  trial: 'Trial',
  pendente: 'Pendente',
  cancelada: 'Cancelada',
  sem_assinatura: 'Sem assinatura',
}

export const MOTIVO_LABEL: Record<SaasPendencia['motivo'], string> = {
  mensalidade: 'Mensalidade vencida',
  anual: 'Plano anual em atraso',
  revisao: 'Pagamento anual em revisão',
  trial: 'Teste acabou sem assinar',
  cobranca: 'Cobrança gerada, sem pagamento',
}

/** Situações do Asaas gravadas em assinatura_pagamentos. */
export const PAGAMENTO_LABEL: Record<string, string> = {
  RECEIVED: 'Recebido',
  CONFIRMED: 'Confirmado',
  RECEIVED_IN_CASH: 'Recebido em dinheiro',
  PENDING: 'Pendente',
  OVERDUE: 'Vencido',
  REFUNDED: 'Estornado',
  REFUND_REQUESTED: 'Estorno pedido',
  REFUND_IN_PROGRESS: 'Estorno em andamento',
  CHARGEBACK_REQUESTED: 'Contestado no cartão',
  CHARGEBACK_DISPUTE: 'Contestado no cartão',
  AWAITING_CHARGEBACK_REVERSAL: 'Contestado no cartão',
}

export const brl = (v: number) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const numero = (v: number) => Number(v ?? 0).toLocaleString('pt-BR')

/** Data sem hora (ou à meia-noite UTC, como o Asaas manda) não pode voltar um dia no fuso do Brasil. */
export function data(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('pt-BR', { timeZone: d.getTime() % 86_400_000 === 0 ? 'UTC' : 'America/Sao_Paulo' })
}

export function dataHora(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export function diasRestantes(n: number | null): string {
  if (n == null) return ''
  if (n < 0) return `há ${plural(-n, 'dia', 'dias')}`
  if (n === 0) return 'hoje'
  if (n === 1) return 'amanhã'
  return `em ${n} dias`
}

export function haQuanto(iso: string | null): string {
  if (!iso) return ''
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000))
  if (min < 60) return min < 2 ? 'agora' : `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h} h`
  return `há ${plural(Math.floor(h / 24), 'dia', 'dias')}`
}

const ORIGEM = { acesso: 'entrou no sistema', venda: 'última venda', caixa: 'último caixa' }
export const origemAtividade = (e: SaasEmpresaPainel) =>
  e.ultima_atividade_origem ? ORIGEM[e.ultima_atividade_origem] : ''

export function textoAlerta(a: SaasAlerta): string {
  if (a.tipo === 'trial') return `Trial termina ${diasRestantes(a.dias)} (${data(a.data)})`
  if (a.tipo === 'pagamento') return `${a.motivo ? MOTIVO_LABEL[a.motivo] : 'Pagamento pendente'}${a.data ? ` desde ${data(a.data)}` : ''}`
  return a.dias == null ? 'Nenhum acesso registrado' : `Sem uso há ${plural(a.dias, 'dia', 'dias')} (desde ${data(a.data)})`
}

/** Alguns cadastros têm o 55 do Brasil na frente do DDD. */
export function telefoneBr(valor: string): string {
  const d = valor.replace(/\D/g, '')
  return formatPhone(d.length > 11 && d.startsWith('55') ? d.slice(2) : d)
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function empresaCombina(e: SaasEmpresaPainel, busca: string): boolean {
  const termo = semAcento(busca.trim())
  if (!termo) return true
  const texto = [e.nome, e.razao_social, e.responsavel_nome, e.responsavel_email, e.config_email, e.empresa_id, e.codigo_acesso, e.cnpj]
  if (texto.some((t) => t != null && semAcento(String(t)).includes(termo))) return true
  // CNPJ e telefone: com ou sem pontuação.
  const digitos = termo.replace(/\D/g, '')
  if (digitos.length < 3 || /[a-z]/.test(termo)) return false
  return [e.cnpj, e.responsavel_telefone].some((t) => (t ?? '').replace(/\D/g, '').includes(digitos))
}
