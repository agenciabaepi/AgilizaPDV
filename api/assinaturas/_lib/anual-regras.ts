/** Regras do plano anual (preço, vigência, multa e régua). Funções puras, sem banco nem Asaas. */

export const MESES_ANUAL = 12
export const DESCONTO_ANUAL = 0.2
export const MULTA_SALDO = 0.1
export const DIAS_SUSPENSAO = 5
export const DIAS_RESCISAO = 30
export const AVISOS_RENOVACAO = [30, 15, 7] as const

const DIA_MS = 24 * 60 * 60 * 1000

const centavos = (v: number) => Math.round(v * 100)
const reais = (c: number) => Math.round(c) / 100

/** 20% sobre o mensal, com a parcela arredondada: o total é sempre 12 × a parcela exibida. */
export function precoAnual(valorMensal: number): { mensal: number; total: number } {
  const parcela = Math.round(centavos(valorMensal) * (1 - DESCONTO_ANUAL))
  return { mensal: reais(parcela), total: reais(parcela * MESES_ANUAL) }
}

/** Soma meses sem "vazar" para o mês seguinte (31/01 + 1 mês = 28/02; 29/02 + 12 meses = 28/02). */
export function somarMeses(data: Date, meses: number): Date {
  const d = new Date(data)
  const dia = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + meses)
  const ultimoDia = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(dia, ultimoDia))
  return d
}

/** Meses utilizados, contando o mês em curso (cancelar "no mês 5" = 5). Antes do início = 0. */
export function mesesUtilizados(inicio: Date, agora: Date): number {
  if (agora.getTime() < inicio.getTime()) return 0
  let n = 1
  while (n < MESES_ANUAL && somarMeses(inicio, n).getTime() <= agora.getTime()) n++
  return n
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
  /** Diferença a cobrar. Zero quando o pago cobre o devido (não há reembolso). */
  valorACobrar: number
}

/** Perda do desconto (uso pelo mensal cheio) + 10% sobre os meses restantes. */
export function calcularCancelamento(input: {
  valorMensalCheio: number
  valorMensalAnual: number
  inicio: Date
  agora: Date
  valorPago: number
}): CalculoCancelamento {
  const usados = mesesUtilizados(input.inicio, input.agora)
  const restantes = MESES_ANUAL - usados
  const uso = centavos(input.valorMensalCheio) * usados
  const saldo = centavos(input.valorMensalAnual) * restantes
  const multa = Math.round(saldo * MULTA_SALDO)
  const devido = uso + multa
  return {
    mesesUtilizados: usados,
    mesesRestantes: restantes,
    valorMensalCheio: input.valorMensalCheio,
    valorMensalAnual: input.valorMensalAnual,
    usoRecalculado: reais(uso),
    saldoRestante: reais(saldo),
    multa: reais(multa),
    totalDevido: reais(devido),
    valorPago: reais(centavos(input.valorPago)),
    valorACobrar: reais(Math.max(0, devido - centavos(input.valorPago))),
  }
}

/** Data (AAAA-MM-DD) no fuso de São Paulo. */
export function dataSaoPaulo(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
}

/** Dias corridos desde o vencimento (vencimento e hoje em AAAA-MM-DD). */
export function diasDeAtraso(vencimento: string, agora: Date): number {
  const hoje = Date.parse(dataSaoPaulo(agora))
  return Math.max(0, Math.round((hoje - Date.parse(vencimento.slice(0, 10))) / DIA_MS))
}

export type EtapaRegua = 'em_dia' | 'atraso' | 'suspenso' | 'rescindido'

export function etapaDaRegua(inadimplenteDesde: string | null, agora: Date): EtapaRegua {
  if (!inadimplenteDesde) return 'em_dia'
  const dias = diasDeAtraso(inadimplenteDesde, agora)
  if (dias >= DIAS_RESCISAO) return 'rescindido'
  if (dias >= DIAS_SUSPENSAO) return 'suspenso'
  return 'atraso'
}

/** Aviso que cabe hoje: o menor marco já alcançado (se o job falhar num dia, o seguinte ainda envia). */
export function avisoRenovacao(fim: Date, agora: Date): (typeof AVISOS_RENOVACAO)[number] | null {
  const dias = Math.ceil((fim.getTime() - agora.getTime()) / DIA_MS)
  if (dias <= 0) return null
  for (const marco of [...AVISOS_RENOVACAO].reverse()) if (dias <= marco) return marco
  return null
}
