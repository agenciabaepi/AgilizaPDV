/** Contas do painel SaaS (situação, MRR, recebido no mês e alertas). Funções puras, sem banco nem Asaas. */
import type { SaasEmpresaResumo } from './types'

const DIA_MS = 24 * 60 * 60 * 1000
export const DIAS_ALERTA_TRIAL = 2
export const DIAS_SEM_ACESSO = 7
const DESCONTO_ANUAL = 0.2

export type Situacao = 'ativa' | 'trial' | 'pendente' | 'cancelada' | 'sem_assinatura'

export type ContratoResumo = {
  empresa_id: string
  status: string
  valor_mensal_anual: number | string
  inicio: string | null
  fim: string | null
  inadimplente_desde: string | null
  em_revisao: boolean
  motivo_revisao: string | null
}

export type PagamentoResumo = { empresa_id: string; valor: number; status: string; pago_em: string | null }

export type AtividadeResumo = {
  empresa_id: string
  ultima_venda_em: string | null
  ultimo_caixa_em: string | null
  primeiro_acesso_em: string | null
  ultimo_acesso_em: string | null
}

export type ResponsavelResumo = { empresa_id: string; nome: string | null; email: string | null }

export type MotivoPendencia = 'mensalidade' | 'anual' | 'revisao' | 'trial' | 'cobranca'

export type Pendencia = {
  empresa_id: string
  nome: string
  valor: number
  desde: string | null
  motivo: MotivoPendencia
  detalhe: string | null
}

export type EmpresaPainel = SaasEmpresaResumo & {
  situacao: Situacao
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

export type Alerta = {
  tipo: 'trial' | 'sem_acesso' | 'pagamento'
  empresa_id: string
  nome: string
  telefone: string | null
  dias: number | null
  data: string | null
  motivo?: MotivoPendencia
}

const centavos = (v: number) => Math.round(v * 100)
const ms = (iso: string | null | undefined): number => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isNaN(t) ? 0 : t
}

const dataSp = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)

/** Dias de calendário entre hoje e a data, no fuso de São Paulo (0 = hoje, negativo = já passou). */
export function diasAte(iso: string | null, agora: Date): number | null {
  const t = ms(iso)
  if (!t) return null
  return Math.round((Date.parse(dataSp(new Date(t))) - Date.parse(dataSp(agora))) / DIA_MS)
}

/**
 * Mês (AAAA-MM) do pagamento. O Asaas manda só a data ("2026-12-01"), gravada como meia-noite UTC:
 * converter para São Paulo jogaria o dia 1º para o mês anterior.
 */
export function mesDoPagamento(pagoEm: string | null): string | null {
  const t = ms(pagoEm)
  if (!t) return null
  const d = new Date(t)
  return (t % DIA_MS === 0 ? d.toISOString() : dataSp(d)).slice(0, 7)
}

/** O status gravado só muda quando a loja abre o sistema; aqui o prazo vencido já conta como pendente. */
export function situacaoDa(e: Pick<SaasEmpresaResumo, 'assinatura_status' | 'trial_fim' | 'periodo_fim'>, agora: Date): Situacao {
  const vencido = (iso: string | null) => ms(iso) > 0 && ms(iso) < agora.getTime()
  switch (e.assinatura_status) {
    case null:
    case undefined:
      return 'sem_assinatura'
    case 'cancelled':
      return 'cancelada'
    case 'trial':
      return vencido(e.trial_fim) ? 'pendente' : 'trial'
    case 'active':
      return vencido(e.periodo_fim) ? 'pendente' : 'ativa'
    default:
      return 'pendente'
  }
}

const RECEBIDOS = new Set(['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'])

export function montarPainel(entrada: {
  empresas: SaasEmpresaResumo[]
  precos: Record<string, number>
  contratos: ContratoResumo[]
  pagamentos: PagamentoResumo[]
  atividades: AtividadeResumo[]
  responsaveis: ResponsavelResumo[]
  agora: Date
}) {
  const { precos, agora } = entrada
  const hoje = agora.getTime()

  const contratoDe = new Map<string, ContratoResumo>()
  for (const c of [...entrada.contratos].sort((a, b) => ms(b.inicio) - ms(a.inicio))) {
    // Fica o mais antigo ainda em vigor (o próximo ciclo pode já estar contratado).
    if ((c.status === 'ativo' || c.status === 'suspenso') && ms(c.fim) > hoje) contratoDe.set(c.empresa_id, c)
  }
  const atividadeDe = new Map(entrada.atividades.map((a) => [a.empresa_id, a]))
  const responsavelDe = new Map(entrada.responsaveis.map((r) => [r.empresa_id, r]))
  const recebidos = entrada.pagamentos.filter((p) => RECEBIDOS.has(p.status))
  const jaPagou = new Set(recebidos.map((p) => p.empresa_id))

  const empresas: EmpresaPainel[] = entrada.empresas.map((e) => {
    const contrato = contratoDe.get(e.empresa_id)
    const at = atividadeDe.get(e.empresa_id)
    const resp = responsavelDe.get(e.empresa_id)
    const anual = !!contrato || e.formato === 'anual'
    const cheio = precos[e.plano ?? ''] ?? Number(e.valor_mensal ?? 0)
    const valor = contrato
      ? Number(contrato.valor_mensal_anual)
      : anual
        ? Math.round(centavos(cheio) * (1 - DESCONTO_ANUAL)) / 100
        : cheio
    // Anual suspenso por atraso segue "active" no banco (acesso só de leitura), mas para o painel está pendente.
    const situacao = contrato?.status === 'suspenso' ? 'pendente' : situacaoDa(e, agora)
    const sinais = (
      [
        ['acesso', at?.ultimo_acesso_em],
        ['venda', at?.ultima_venda_em],
        ['caixa', at?.ultimo_caixa_em],
      ] as const
    ).filter(([, d]) => ms(d) > 0)
    const ultimo = sinais.reduce<(typeof sinais)[number] | null>((m, s) => (!m || ms(s[1]) > ms(m[1]) ? s : m), null)
    return {
      ...e,
      situacao,
      formato: anual ? 'anual' : 'mensal',
      valor_mensal_equivalente: e.assinatura_status ? valor : 0,
      responsavel_nome: resp?.nome ?? null,
      responsavel_email: resp?.email || e.config_email || null,
      responsavel_telefone: e.config_telefone || null,
      ultima_atividade_em: ultimo?.[1] ?? null,
      ultima_atividade_origem: ultimo?.[0] ?? null,
      trial_dias: situacao === 'trial' ? diasAte(e.trial_fim, agora) : null,
      vence_dias: situacao === 'ativa' ? diasAte(e.periodo_fim, agora) : null,
      sem_pagamento: situacao === 'ativa' && !jaPagou.has(e.empresa_id),
    }
  })

  const pendencias: Pendencia[] = []
  for (const e of empresas) {
    const c = contratoDe.get(e.empresa_id)
    const base = { empresa_id: e.empresa_id, nome: e.nome, valor: e.valor_mensal_equivalente }
    if (c?.inadimplente_desde) {
      pendencias.push({ ...base, desde: c.inadimplente_desde, motivo: 'anual', detalhe: c.status === 'suspenso' ? 'suspenso' : null })
    } else if (c?.em_revisao) {
      pendencias.push({ ...base, desde: null, motivo: 'revisao', detalhe: c.motivo_revisao })
    } else if (e.situacao === 'pendente') {
      const venceu = ms(e.periodo_fim) > 0 && ms(e.periodo_fim) < hoje
      const testou = ms(e.trial_fim) > 0 && ms(e.trial_fim) < hoje
      if (venceu) pendencias.push({ ...base, desde: e.periodo_fim, motivo: 'mensalidade', detalhe: null })
      else if (testou && !jaPagou.has(e.empresa_id)) pendencias.push({ ...base, desde: e.trial_fim, motivo: 'trial', detalhe: null })
      else pendencias.push({ ...base, desde: e.assinatura_updated_at, motivo: 'cobranca', detalhe: null })
    }
  }
  // Cliente que já pagava vem antes de teste que acabou; dentro do grupo, o mais recente primeiro.
  const peso = (m: MotivoPendencia) => (m === 'trial' ? 1 : 0)
  pendencias.sort((a, b) => peso(a.motivo) - peso(b.motivo) || ms(b.desde) - ms(a.desde))

  const noMrr = empresas.filter((e) => e.situacao === 'ativa')
  const somar = (l: { valor: number }[]) => l.reduce((s, x) => s + centavos(x.valor), 0) / 100
  const mrrDe = (l: EmpresaPainel[]) => somar(l.map((e) => ({ valor: e.valor_mensal_equivalente })))
  const mes = dataSp(agora).slice(0, 7)
  const doMes = recebidos.filter((p) => mesDoPagamento(p.pago_em) === mes)
  const semPagamento = noMrr.filter((e) => e.sem_pagamento)
  const trials = empresas.filter((e) => e.situacao === 'trial').sort((a, b) => ms(a.trial_fim) - ms(b.trial_fim))

  const alertas: Alerta[] = []
  const contato = (e: EmpresaPainel) => ({ empresa_id: e.empresa_id, nome: e.nome, telefone: e.responsavel_telefone })
  const porId = new Map(empresas.map((e) => [e.empresa_id, e]))
  for (const p of pendencias) {
    if (p.motivo === 'trial') continue
    alertas.push({ tipo: 'pagamento', ...contato(porId.get(p.empresa_id)!), dias: null, data: p.desde, motivo: p.motivo })
  }
  for (const e of trials) {
    if (e.trial_dias != null && e.trial_dias <= DIAS_ALERTA_TRIAL) {
      alertas.push({ tipo: 'trial', ...contato(e), dias: e.trial_dias, data: e.trial_fim })
    }
  }
  // Sem nenhum sinal gravado, só dá para afirmar a ausência depois de 7 dias de coleta.
  const inicioColeta = Math.min(...entrada.atividades.map((a) => ms(a.primeiro_acesso_em)).filter((t) => t > 0))
  const parados = empresas
    .filter((e) => e.situacao === 'ativa')
    .map((e) => ({ e, desde: ms(e.ultima_atividade_em) || Math.max(inicioColeta, ms(e.empresa_created_at)) }))
    .filter(({ desde }) => Number.isFinite(desde) && hoje - desde >= DIAS_SEM_ACESSO * DIA_MS)
    .sort((a, b) => a.desde - b.desde)
  for (const { e } of parados) {
    const d = diasAte(e.ultima_atividade_em, agora)
    alertas.push({ tipo: 'sem_acesso', ...contato(e), dias: d == null ? null : -d, data: e.ultima_atividade_em })
  }

  const contar = (s: Situacao) => empresas.filter((e) => e.situacao === s).length
  const total = (k: 'produtos_count' | 'nfce_autorizadas_count' | 'nfe_autorizadas_count' | 'registros_estimados_count') =>
    empresas.reduce((s, e) => s + Number(e[k] ?? 0), 0)

  return {
    empresas,
    totais: {
      empresas: empresas.length,
      trial: contar('trial'),
      active: contar('ativa'),
      pending: contar('pendente'),
      cancelled: contar('cancelada'),
      semAssinatura: contar('sem_assinatura'),
      produtos: total('produtos_count'),
      nfce: total('nfce_autorizadas_count'),
      nfe: total('nfe_autorizadas_count'),
      registros: total('registros_estimados_count'),
    },
    financeiro: {
      mrr: mrrDe(noMrr),
      assinaturasNoMrr: noMrr.length,
      anuaisNoMrr: noMrr.filter((e) => e.formato === 'anual').length,
      ativasSemPagamento: semPagamento.length,
      mrrSemPagamento: mrrDe(semPagamento),
      recebidoMes: somar(doMes),
      pagamentosMes: doMes.length,
      mes,
      pendencias,
    },
    alertas,
  }
}
