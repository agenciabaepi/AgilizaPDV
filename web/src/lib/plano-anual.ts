import { tokenSessaoAtual } from './supabase'
import type { PlanoId } from './planos'

export type FormaPagamentoAnual = 'pix' | 'cartao'

/** Mesma conta do servidor (api/assinaturas/_lib/anual-regras.ts): total = 12 × parcela com 20% de desconto. */
export function precoAnual(valorMensal: number): { mensal: number; total: number } {
  const parcela = Math.round(Math.round(valorMensal * 100) * 0.8)
  return { mensal: parcela / 100, total: (parcela * 12) / 100 }
}

export const FORMA_ANUAL_LABEL: Record<FormaPagamentoAnual, string> = {
  pix: 'Pix à vista',
  cartao: 'Cartão em 12x',
}

export type CalculoCancelamento = {
  mesesUtilizados: number
  mesesRestantes: number
  valorMensalCheio: number
  valorMensalAnual: number
  usoRecalculado: number
  saldoRestante: number
  multa: number
  totalDevido: number
  valorPago: number
  valorACobrar: number
}

export type ContratoAnual = {
  id: string
  empresa_id: string
  plano: PlanoId
  plano_nome: string
  valor_mensal_cheio: number
  valor_mensal_anual: number
  valor_total: number
  forma_pagamento: FormaPagamentoAnual
  parcelas: number
  status: 'aguardando_pagamento' | 'ativo' | 'suspenso' | 'cancelado' | 'rescindido' | 'concluido' | 'expirado'
  vencimento: string
  inicio: string | null
  fim: string | null
  asaas_invoice_url: string | null
  inadimplente_desde: string | null
  em_revisao: boolean
  motivo_revisao: string | null
  aceite_em: string
  aceite_usuario_nome: string | null
  encerrado_em: string | null
  encerrado_por: string | null
  encerramento_calculo: CalculoCancelamento | null
  multa_invoice_url: string | null
  multa_valor: number | null
  multa_paga_em: string | null
}

export type CheckoutAnual = {
  contratoId: string
  forma: FormaPagamentoAnual
  valorTotal: number
  parcelas: number
  vencimento: string
  pix: { encodedImage: string; payload: string; expirationDate: string } | null
  invoiceUrl: string | null
}

export type ResumoAnual = {
  vigente: ContratoAnual | null
  proximo: ContratoAnual | null
  pendente: CheckoutAnual | null
  multaEmAberto: { valor: number; invoiceUrl: string | null; plano: string } | null
  podeContratar: boolean
  inicioPrevisto: string | null
}

export type TermosAnual = {
  versao: string
  hash: string
  titulo: string
  partes: string
  clausulas: { titulo: string; texto: string }[]
}

export type SimulacaoCancelamento = {
  contratoId: string
  fim: string
  calculo: CalculoCancelamento
  acessoAte: string | null
}

async function post<T>(rota: string, corpo: Record<string, unknown>): Promise<T> {
  const token = tokenSessaoAtual()
  if (!token) throw new Error('Sua sessão expirou. Saia e entre novamente para continuar.')
  const r = await fetch(`/api/assinaturas/${rota}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(corpo),
  })
  const j = (await r.json().catch(() => null)) as ({ ok: boolean; error?: string } & T) | null
  if (!j?.ok) throw new Error(j?.error ?? `Servidor indisponível (HTTP ${r.status}).`)
  return j
}

export const buscarResumoAnual = (empresaId: string) =>
  post<{ resumo: ResumoAnual }>('anual-resumo', { empresaId }).then((r) => r.resumo)

export const buscarTermosAnual = (empresaId: string, planoId: PlanoId, forma: FormaPagamentoAnual) =>
  post<{ termos: TermosAnual; preco: { mensal: number; total: number } }>('anual-termos', { empresaId, planoId, forma })

export const contratarAnual = (empresaId: string, planoId: PlanoId, forma: FormaPagamentoAnual, termosHash: string) =>
  post<{ checkout: CheckoutAnual }>('anual-checkout', { empresaId, planoId, forma, termosHash, aceite: true }).then(
    (r) => r.checkout
  )

export const simularCancelamentoAnual = (empresaId: string) =>
  post<SimulacaoCancelamento>('anual-cancelar', { empresaId })

export const confirmarCancelamentoAnual = (empresaId: string, s: SimulacaoCancelamento) =>
  post<{ calculo: CalculoCancelamento; multaUrl: string | null }>('anual-cancelar', {
    empresaId,
    confirmar: true,
    contratoId: s.contratoId,
    totalDevido: s.calculo.totalDevido,
    valorACobrar: s.calculo.valorACobrar,
  })
