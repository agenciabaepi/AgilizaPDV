/**
 * Plano anual: contratação, ativação, régua de inadimplência, cancelamento e virada para mensal.
 *
 * A fonte da verdade é `assinatura_contratos_anuais` (só o servidor acessa). A linha de
 * `empresa_assinaturas` é um reflexo dela, para que o controle de acesso continue sendo um só.
 */
import {
  createInstallmentPayment,
  createPayment,
  deletePayment,
  deleteSubscription,
  garantirSemAntecipacaoAutomatica,
  getPayment,
  getPixQrCode,
  listInstallmentPayments,
  PAYMENT_RECEIVED_STATUSES,
  addDays,
  type AsaasPayment,
  type AsaasPixQrCode,
} from './asaas'
import {
  avisoRenovacao,
  calcularCancelamento,
  dataSaoPaulo,
  etapaDaRegua,
  MESES_ANUAL,
  precoAnual,
  somarMeses,
  type CalculoCancelamento,
} from './anual-regras'
import { dadosContratada, gerarTermosAnual, type FormaPagamentoAnual } from './anual-termos'
import { emailConfigurado, enviarEmail } from './email'
import type { PlanoId } from './planos'
import { getPlanoAsync } from './planos-service'
import {
  applyPlanoToEmpresa,
  computePublicStatus,
  createCheckout,
  ensureAsaasCustomer,
  getOrCreateAssinatura,
  loadEmpresaContext,
  registrarPagamento,
} from './subscription'
import { getSupabaseAdmin } from './supabase'

export type ContratoStatus =
  | 'aguardando_pagamento'
  | 'ativo'
  | 'suspenso'
  | 'cancelado'
  | 'rescindido'
  | 'concluido'
  | 'expirado'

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
  status: ContratoStatus
  vencimento: string
  inicio: string | null
  fim: string | null
  asaas_payment_id: string | null
  asaas_installment_id: string | null
  asaas_invoice_url: string | null
  inadimplente_desde: string | null
  em_revisao: boolean
  motivo_revisao: string | null
  aceite_em: string
  aceite_usuario_nome: string | null
  termos_versao: string
  termos_hash: string
  encerrado_em: string | null
  encerrado_por: string | null
  encerramento_calculo: CalculoCancelamento | null
  multa_payment_id: string | null
  multa_invoice_url: string | null
  multa_valor: number | null
  multa_paga_em: string | null
  created_at: string
}

const TABELA = 'assinatura_contratos_anuais'
/** Colunas sem o texto integral dos termos (longo) nem IP/navegador do aceite. */
export const COLUNAS_CONTRATO =
  'id, empresa_id, plano, plano_nome, valor_mensal_cheio, valor_mensal_anual, valor_total, forma_pagamento, parcelas, status, vencimento, inicio, fim, asaas_payment_id, asaas_installment_id, asaas_invoice_url, inadimplente_desde, em_revisao, motivo_revisao, aceite_em, aceite_usuario_nome, termos_versao, termos_hash, encerrado_em, encerrado_por, encerramento_calculo, multa_payment_id, multa_invoice_url, multa_valor, multa_paga_em, created_at'

const VIVOS: ContratoStatus[] = ['ativo', 'suspenso']
const EM_ABERTO = new Set(['PENDING', 'OVERDUE'])
const ESTORNO_OU_CHARGEBACK = new Set([
  'REFUNDED',
  'REFUND_REQUESTED',
  'REFUND_IN_PROGRESS',
  'CHARGEBACK_REQUESTED',
  'CHARGEBACK_DISPUTE',
  'AWAITING_CHARGEBACK_REVERSAL',
])
/** Contratação não paga é descartada este número de dias após o vencimento. */
const DIAS_EXPIRA_PENDENTE = 5
const DIAS_VENCIMENTO_MULTA = 5
const DIAS_ANTES_RENOVAR = 30

const CONTRATACAO_EM_ANDAMENTO = 'Já existe uma contratação em andamento. Aguarde um minuto e tente de novo.'

const REF_CONTRATO = 'anual:'
const REF_MULTA = 'multa-anual:'

const db = () => getSupabaseAdmin()
const agoraIso = () => new Date().toISOString()
const mensagemErro = (e: unknown) => (e instanceof Error ? e.message : String(e))
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dataBr = (iso: string | Date) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })

type ErroBanco = { code?: string; message: string } | null

export function tabelaAnualAusente(error: ErroBanco): boolean {
  return !!error && ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(String(error.code))
}

function falhar(error: ErroBanco, acao: string): void {
  if (!error) return
  if (tabelaAnualAusente(error)) {
    throw new Error('Plano anual ainda não instalado no banco (rodar web/sql/supabase-plano-anual.sql).')
  }
  throw new Error(`${acao}: ${error.message}`)
}

// ---------------------------------------------------------------- consultas

async function contratosDaEmpresa(empresaId: string, status: ContratoStatus[]): Promise<ContratoAnual[]> {
  const { data, error } = await db()
    .from(TABELA)
    .select(COLUNAS_CONTRATO)
    .eq('empresa_id', empresaId)
    .in('status', status)
    .order('created_at', { ascending: true })
  falhar(error, 'Falha ao buscar contrato anual')
  return (data ?? []) as unknown as ContratoAnual[]
}

export async function contratoPorId(id: string): Promise<ContratoAnual | null> {
  const { data, error } = await db().from(TABELA).select(COLUNAS_CONTRATO).eq('id', id).maybeSingle()
  falhar(error, 'Falha ao buscar contrato anual')
  return (data as unknown as ContratoAnual | null) ?? null
}

/** Contratos em vigor (ativos ou suspensos, dentro do prazo), do mais antigo para o mais novo. */
export async function contratosVigentes(empresaId: string): Promise<ContratoAnual[]> {
  const agora = Date.now()
  return (await contratosDaEmpresa(empresaId, VIVOS))
    .filter((c) => c.fim && Date.parse(c.fim) > agora)
    .sort((a, b) => Date.parse(a.inicio!) - Date.parse(b.inicio!))
}

async function atualizarContrato(id: string, campos: Record<string, unknown>): Promise<void> {
  const { error } = await db().from(TABELA).update({ ...campos, updated_at: agoraIso() }).eq('id', id)
  falhar(error, 'Falha ao atualizar contrato anual')
}

/** Muda o status só se ainda estiver em um dos esperados. False = outra execução chegou antes. */
async function trocarStatus(
  id: string,
  de: ContratoStatus[],
  campos: Record<string, unknown> & { status: ContratoStatus }
): Promise<boolean> {
  const { data, error } = await db()
    .from(TABELA)
    .update({ ...campos, updated_at: agoraIso() })
    .eq('id', id)
    .in('status', de)
    .select('id')
  falhar(error, 'Falha ao atualizar contrato anual')
  return (data ?? []).length > 0
}

async function atualizarLinha(empresaId: string, campos: Record<string, unknown>): Promise<void> {
  const { error } = await db()
    .from('empresa_assinaturas')
    .update({ ...campos, updated_at: agoraIso() })
    .eq('empresa_id', empresaId)
  falhar(error, 'Falha ao atualizar assinatura')
}

async function pagamentosDoContrato(c: ContratoAnual): Promise<AsaasPayment[]> {
  if (c.asaas_installment_id) return (await listInstallmentPayments(c.asaas_installment_id)).data
  return c.asaas_payment_id ? [await getPayment(c.asaas_payment_id)] : []
}

// ---------------------------------------------------------------- contratação

export async function prepararTermos(empresaId: string, planoId: PlanoId, forma: FormaPagamentoAnual) {
  const [plano, ctx] = await Promise.all([getPlanoAsync(planoId), loadEmpresaContext(empresaId)])
  return { plano, preco: precoAnual(plano.valor), termos: gerarTermosAnual({ plano, forma, empresa: ctx }) }
}

export type CheckoutAnual = {
  contratoId: string
  forma: FormaPagamentoAnual
  valorTotal: number
  parcelas: number
  vencimento: string
  pix: AsaasPixQrCode | null
  invoiceUrl: string | null
}

async function montarCheckout(c: ContratoAnual): Promise<CheckoutAnual> {
  return {
    contratoId: c.id,
    forma: c.forma_pagamento,
    valorTotal: Number(c.valor_total),
    parcelas: c.parcelas,
    vencimento: c.vencimento,
    pix: c.forma_pagamento === 'pix' ? await getPixQrCode(c.asaas_payment_id!) : null,
    invoiceUrl: c.asaas_invoice_url,
  }
}

export type Aceite = { usuarioId: string; usuarioNome: string; ip: string | null; userAgent: string | null }

export async function criarCheckoutAnual(input: {
  empresaId: string
  planoId: PlanoId
  forma: FormaPagamentoAnual
  termosHash: string
  aceite: Aceite
}): Promise<CheckoutAnual> {
  const { empresaId, planoId, forma, aceite } = input
  if (!dadosContratada().cnpj) {
    throw new Error('Plano anual indisponível: falta configurar o CNPJ da Agiliza (AGILIZA_CNPJ) no servidor.')
  }
  const { plano, preco, termos } = await prepararTermos(empresaId, planoId, forma)
  if (termos.hash !== input.termosHash) {
    throw new Error('Os termos ou o preço mudaram. Leia novamente os Termos do Plano Anual e confirme o aceite.')
  }

  // Um pagamento feito há instantes pode ainda não ter chegado pelo webhook.
  await atualizarAnual(empresaId)

  const vigentes = await contratosVigentes(empresaId)
  if (vigentes.length > 1) throw new Error('Você já contratou o próximo ciclo anual.')
  const atual = vigentes[0]
  if (atual?.status === 'suspenso') {
    throw new Error('Seu plano anual está suspenso. Regularize o contrato atual antes de contratar outro.')
  }
  if (atual && Date.parse(atual.fim!) > addDays(new Date(), DIAS_ANTES_RENOVAR).getTime()) {
    throw new Error(`Seu plano anual vai até ${dataBr(atual.fim!)}. O novo ciclo pode ser contratado nos últimos 30 dias.`)
  }

  const [pendente] = await contratosDaEmpresa(empresaId, ['aguardando_pagamento'])
  if (pendente) {
    const aproveitavel =
      pendente.asaas_payment_id &&
      pendente.termos_hash === termos.hash &&
      pendente.vencimento >= dataSaoPaulo(new Date())
    if (aproveitavel) return montarCheckout(pendente)
    // Outra requisição acabou de gravar o contrato e ainda está criando a cobrança.
    if (!pendente.asaas_payment_id && Date.now() - Date.parse(pendente.created_at) < 60_000) {
      throw new Error(CONTRATACAO_EM_ANDAMENTO)
    }
    await expirarPendente(pendente)
  }

  const linha = await getOrCreateAssinatura(empresaId)
  const ctx = await loadEmpresaContext(empresaId)
  const customer = await ensureAsaasCustomer(linha, ctx)
  // A conta tem um interruptor só: sem confirmar que está desligado, não cria cobrança no cartão.
  if (forma === 'cartao') await garantirSemAntecipacaoAutomatica()

  // Teste grátis: a primeira cobrança só vence quando ele acaba.
  const emTeste = linha.status === 'trial' && !!linha.trial_fim && Date.parse(linha.trial_fim) > Date.now()
  const vencimento = dataSaoPaulo(emTeste ? new Date(linha.trial_fim!) : new Date())
  const id = crypto.randomUUID()
  const parcelas = forma === 'cartao' ? MESES_ANUAL : 1

  // Grava o contrato (com o aceite) antes de cobrar; o índice único barra clique duplo.
  const { error } = await db().from(TABELA).insert({
    id,
    empresa_id: empresaId,
    plano: plano.id,
    plano_nome: plano.nome,
    valor_mensal_cheio: plano.valor,
    valor_mensal_anual: preco.mensal,
    valor_total: preco.total,
    forma_pagamento: forma,
    parcelas,
    status: 'aguardando_pagamento',
    vencimento,
    aceite_em: agoraIso(),
    aceite_ip: aceite.ip,
    aceite_user_agent: aceite.userAgent,
    aceite_usuario_id: aceite.usuarioId,
    aceite_usuario_nome: aceite.usuarioNome,
    termos_versao: termos.versao,
    termos_hash: termos.hash,
    termos_texto: termos.texto,
  })
  if (error?.code === '23505') throw new Error(CONTRATACAO_EM_ANDAMENTO)
  falhar(error, 'Falha ao registrar o contrato')

  let payment: AsaasPayment
  try {
    const base = {
      customer,
      dueDate: vencimento,
      description: `Agiliza PDV — Plano ${plano.nome} anual (12 meses)`,
      externalReference: `${REF_CONTRATO}${id}`,
    }
    payment =
      forma === 'pix'
        ? await createPayment({ ...base, billingType: 'PIX', value: preco.total })
        : await createInstallmentPayment({
            ...base,
            billingType: 'CREDIT_CARD',
            installmentCount: parcelas,
            totalValue: preco.total,
          })
  } catch (err) {
    await atualizarContrato(id, { status: 'expirado', motivo_revisao: `Cobrança não criada: ${mensagemErro(err)}` })
    throw err
  }

  await atualizarContrato(id, {
    asaas_payment_id: payment.id,
    asaas_installment_id: payment.installment ?? null,
    asaas_invoice_url: payment.invoiceUrl ?? null,
  })
  return montarCheckout((await contratoPorId(id))!)
}

/** Descarta uma contratação não paga e apaga a cobrança. Se ela já foi paga, ativa em vez de descartar. */
async function expirarPendente(c: ContratoAnual): Promise<void> {
  const pagamentos = await pagamentosDoContrato(c)
  const pago = pagamentos.find((p) => PAYMENT_RECEIVED_STATUSES.has(p.status))
  if (pago) {
    await ativarContrato(c, pago)
    throw new Error('O pagamento do plano anual já foi confirmado. Atualize a página.')
  }
  if (pagamentos.some((p) => p.status === 'AWAITING_RISK_ANALYSIS')) {
    throw new Error('O pagamento do plano anual está em análise pela operadora do cartão. Aguarde a confirmação.')
  }
  await apagarEmAberto(pagamentos)
  await trocarStatus(c.id, ['aguardando_pagamento'], { status: 'expirado' })
}

async function apagarEmAberto(pagamentos: AsaasPayment[]): Promise<void> {
  for (const p of pagamentos) if (EM_ABERTO.has(p.status)) await deletePayment(p.id)
}

/** Ao gerar cobrança mensal, uma contratação anual não paga perde a validade (evita pagar as duas). */
export async function descartarContratacaoPendente(empresaId: string): Promise<void> {
  for (const c of await contratosDaEmpresa(empresaId, ['aguardando_pagamento'])) await expirarPendente(c)
}

// ---------------------------------------------------------------- ativação e reflexo na assinatura

async function ativarContrato(c: ContratoAnual, payment: AsaasPayment): Promise<void> {
  const linha = await getOrCreateAssinatura(c.empresa_id)
  const confirmacao = payment.confirmedDate || payment.paymentDate
  const hoje = dataSaoPaulo(new Date())
  let inicio = confirmacao && confirmacao.slice(0, 10) !== hoje ? new Date(`${confirmacao.slice(0, 10)}T12:00:00-03:00`) : new Date()
  // Período já pago (mensal em dia ou anual em curso) não é perdido: os 12 meses começam depois dele.
  if (linha.status === 'active' && linha.periodo_fim && Date.parse(linha.periodo_fim) > inicio.getTime()) {
    inicio = new Date(linha.periodo_fim)
  }
  const ativou = await trocarStatus(c.id, ['aguardando_pagamento'], {
    status: 'ativo',
    inicio: inicio.toISOString(),
    fim: somarMeses(inicio, MESES_ANUAL).toISOString(),
  })
  await sincronizarLinha(c.empresa_id)
  if (!ativou) return
  await limparCobrancaMensal(c.empresa_id)
  await avisar({ ...c, status: 'ativo' }, 'ativacao', 'Seu plano anual está ativo', [
    `O pagamento do plano ${c.plano_nome} anual foi confirmado.`,
    `Vigência: de ${dataBr(inicio)} a ${dataBr(somarMeses(inicio, MESES_ANUAL))}.`,
  ])
}

/** Reflete os contratos em vigor em empresa_assinaturas. Não faz nada se não houver contrato em vigor. */
async function sincronizarLinha(empresaId: string): Promise<void> {
  const vigentes = await contratosVigentes(empresaId)
  if (!vigentes.length) return
  const atual = vigentes[0]
  const ultimo = vigentes[vigentes.length - 1]
  const linha = await getOrCreateAssinatura(empresaId)
  const alvo = {
    status: 'active' as const,
    formato: 'anual' as const,
    forma_pagamento: atual.forma_pagamento,
    somente_leitura: atual.status === 'suspenso',
    periodo_inicio: atual.inicio,
    periodo_fim: ultimo.fim,
  }
  const mesmaData = (a: string | null, b: string | null) => (a ? Date.parse(a) : 0) === (b ? Date.parse(b) : 0)

  // Contrato que ainda vai começar não rebaixa o plano do período já pago.
  const comecou = Date.parse(atual.inicio!) <= Date.now()
  const planoLinha = await getPlanoAsync(linha.plano)
  const trocaPlano = linha.plano !== atual.plano && (comecou || planoLinha.valor <= Number(atual.valor_mensal_cheio))

  const mudou =
    linha.status !== alvo.status ||
    linha.formato !== alvo.formato ||
    linha.forma_pagamento !== alvo.forma_pagamento ||
    !!linha.somente_leitura !== alvo.somente_leitura ||
    !mesmaData(linha.periodo_inicio, alvo.periodo_inicio) ||
    !mesmaData(linha.periodo_fim, alvo.periodo_fim)
  if (mudou) await atualizarLinha(empresaId, alvo)
  if (trocaPlano) await applyPlanoToEmpresa(empresaId, atual.plano)
}

/** Encerra a recorrência mensal no Asaas para o cliente do anual não receber cobrança dos dois. */
async function limparCobrancaMensal(empresaId: string): Promise<void> {
  const linha = await getOrCreateAssinatura(empresaId)
  if (!linha.asaas_subscription_id && !linha.asaas_payment_id) return
  try {
    if (linha.asaas_payment_id) {
      const p = await getPayment(linha.asaas_payment_id)
      if (EM_ABERTO.has(p.status)) await deletePayment(p.id)
    }
    if (linha.asaas_subscription_id) await deleteSubscription(linha.asaas_subscription_id)
    await atualizarLinha(empresaId, { asaas_payment_id: null, asaas_subscription_id: null })
  } catch (err) {
    // Os ids continuam gravados: o job diário tenta de novo.
    console.error('[plano-anual] cobrança mensal não removida', empresaId, mensagemErro(err))
  }
}

/** Fim dos 12 meses: volta ao mensal, sem fidelidade nem desconto, já com a cobrança mensal gerada. */
async function concluirContrato(c: ContratoAnual): Promise<void> {
  if (!(await trocarStatus(c.id, ['ativo'], { status: 'concluido' }))) return
  if ((await contratosVigentes(c.empresa_id)).length) {
    await sincronizarLinha(c.empresa_id)
    return
  }
  await atualizarLinha(c.empresa_id, {
    ...LINHA_MENSAL,
    status: 'pending_payment',
    periodo_fim: c.fim,
  })
  try {
    await createCheckout(c.empresa_id)
  } catch (err) {
    // O cliente ainda pode gerar o PIX mensal pela tela de assinatura.
    console.error('[plano-anual] cobrança mensal não gerada na virada', c.empresa_id, mensagemErro(err))
  }
}

const LINHA_MENSAL = {
  formato: 'mensal',
  forma_pagamento: 'pix',
  somente_leitura: false,
  asaas_payment_id: null,
  asaas_subscription_id: null,
}

/** Confere pagamentos pendentes, contratos vencidos e o reflexo na assinatura de uma empresa. */
export async function atualizarAnual(empresaId: string): Promise<void> {
  const contratos = await contratosDaEmpresa(empresaId, ['aguardando_pagamento', ...VIVOS])
  if (!contratos.length) return
  for (const c of contratos) {
    if (c.status === 'aguardando_pagamento' && c.asaas_payment_id) {
      const p = await getPayment(c.asaas_payment_id)
      if (PAYMENT_RECEIVED_STATUSES.has(p.status)) {
        await registrarPagamento(empresaId, p)
        await ativarContrato(c, p)
      }
    } else if (c.status === 'ativo' && !c.inadimplente_desde && c.fim && Date.parse(c.fim) <= Date.now()) {
      await concluirContrato(c)
    }
  }
  await sincronizarLinha(empresaId)
}

// ---------------------------------------------------------------- webhook

/** Contrato ao qual a cobrança pertence, ou null se for uma cobrança mensal. */
export async function contratoDoPagamento(
  p: AsaasPayment
): Promise<{ contrato: ContratoAnual; multa: boolean } | null> {
  const ref = p.externalReference ?? ''
  for (const [prefixo, multa] of [[REF_MULTA, true], [REF_CONTRATO, false]] as const) {
    if (!ref.startsWith(prefixo)) continue
    const contrato = await contratoPorId(ref.slice(prefixo.length))
    return contrato ? { contrato, multa } : null
  }
  if (!p.installment) return null
  const { data, error } = await db()
    .from(TABELA)
    .select(COLUNAS_CONTRATO)
    .eq('asaas_installment_id', p.installment)
    .maybeSingle()
  if (tabelaAnualAusente(error)) return null
  falhar(error, 'Falha ao buscar contrato anual')
  return data ? { contrato: data as unknown as ContratoAnual, multa: false } : null
}

export async function tratarPagamentoAnual(c: ContratoAnual, multa: boolean, p: AsaasPayment): Promise<void> {
  const recebido = PAYMENT_RECEIVED_STATUSES.has(p.status)
  const revertido = ESTORNO_OU_CHARGEBACK.has(p.status)
  if (recebido || revertido) await registrarPagamento(c.empresa_id, p)

  if (multa) {
    if (recebido) await atualizarContrato(c.id, { multa_paga_em: agoraIso() })
    return
  }

  if (recebido) {
    if (c.status === 'aguardando_pagamento') return ativarContrato(c, p)
    if (c.status === 'expirado') {
      return atualizarContrato(c.id, { em_revisao: true, motivo_revisao: 'Pagamento recebido depois de a contratação expirar.' })
    }
    if (VIVOS.includes(c.status)) {
      // Reentrega do webhook também conserta o reflexo se a primeira tentativa falhou no meio.
      if (c.inadimplente_desde) await conferirAtraso(c)
      await sincronizarLinha(c.empresa_id)
    }
    return
  }

  if (revertido) {
    if (c.status === 'aguardando_pagamento' || c.status === 'expirado') return
    const motivo = p.status.startsWith('REFUND') ? 'Pagamento estornado.' : 'Contestação (chargeback) no cartão.'
    await atualizarContrato(c.id, { em_revisao: true, motivo_revisao: motivo })
    if (await trocarStatus(c.id, ['ativo'], { status: 'suspenso' })) await sincronizarLinha(c.empresa_id)
    return
  }

  if (p.status === 'OVERDUE' && VIVOS.includes(c.status)) await conferirAtraso(c)
}

// ---------------------------------------------------------------- régua de inadimplência

/** Recalcula o atraso pelas parcelas no Asaas: inicia, mantém ou encerra a régua. */
async function conferirAtraso(c: ContratoAnual): Promise<ContratoAnual> {
  const vencidas = (await pagamentosDoContrato(c)).filter((p) => p.status === 'OVERDUE').map((p) => p.dueDate).sort()
  const desde = vencidas[0] ?? null
  if (desde === (c.inadimplente_desde?.slice(0, 10) ?? null)) return c

  await atualizarContrato(c.id, { inadimplente_desde: desde })
  if (c.inadimplente_desde) {
    // A parcela que causou a régua foi paga: libera o acesso (em revisão, só o admin libera) e
    // zera os avisos, para um próximo atraso avisar de novo.
    const etapa = etapaDaRegua(desde, new Date())
    if (!c.em_revisao && (etapa === 'em_dia' || etapa === 'atraso')) {
      await trocarStatus(c.id, ['suspenso'], { status: 'ativo' })
      await sincronizarLinha(c.empresa_id)
    }
    await db().from('assinatura_avisos').delete().eq('contrato_id', c.id).in('tipo', ['atraso', 'suspensao'])
  }
  const novo = (await contratoPorId(c.id)) ?? c
  if (!desde) return novo
  await avisar(novo, 'atraso', 'Pagamento do plano anual não confirmado', [
    `Uma parcela do seu plano ${c.plano_nome} anual, com vencimento em ${dataBr(`${desde}T12:00:00-03:00`)}, não foi paga.`,
    'Após 5 dias do vencimento o acesso fica somente para leitura. Após 30 dias o contrato é rescindido, com a multa prevista nos termos.',
    ...(c.asaas_invoice_url ? [`Regularize em: ${c.asaas_invoice_url}`] : []),
  ])
  return novo
}

async function aplicarRegua(c: ContratoAnual): Promise<'suspenso' | 'rescindido' | null> {
  const etapa = etapaDaRegua(c.inadimplente_desde, new Date())
  if (etapa === 'rescindido' && !c.em_revisao) {
    await encerrarContrato(c, { status: 'rescindido', por: 'sistema (30 dias de inadimplência)' })
    return 'rescindido'
  }
  if (etapa !== 'suspenso' && etapa !== 'rescindido') return null
  if (!(await trocarStatus(c.id, ['ativo'], { status: 'suspenso' }))) return null
  await sincronizarLinha(c.empresa_id)
  await avisar(c, 'suspensao', 'Acesso suspenso (somente leitura)', [
    `O pagamento do seu plano ${c.plano_nome} anual continua em aberto e o acesso ficou somente para leitura.`,
    'Após 30 dias do vencimento o contrato é rescindido, com a multa prevista nos termos.',
    ...(c.asaas_invoice_url ? [`Regularize em: ${c.asaas_invoice_url}`] : []),
  ])
  return 'suspenso'
}

// ---------------------------------------------------------------- cancelamento

function totalPago(pagamentos: AsaasPayment[]): number {
  const estornado = (p: AsaasPayment) =>
    (p.refunds ?? []).filter((r) => r.status === 'DONE').reduce((s, r) => s + r.value, 0)
  return pagamentos
    .filter((p) => PAYMENT_RECEIVED_STATUSES.has(p.status))
    .reduce((s, p) => s + p.value - estornado(p), 0)
}

export async function simularCancelamento(c: ContratoAnual): Promise<CalculoCancelamento> {
  if (!VIVOS.includes(c.status) || !c.inicio) throw new Error('Este contrato anual não está em vigor.')
  return calcularCancelamento({
    valorMensalCheio: Number(c.valor_mensal_cheio),
    valorMensalAnual: Number(c.valor_mensal_anual),
    inicio: new Date(c.inicio),
    agora: new Date(),
    valorPago: totalPago(await pagamentosDoContrato(c)),
  })
}

/** Até quando o acesso vai se cancelar agora (fim do mês em curso, que é cobrado inteiro). */
export function acessoAposCancelar(c: ContratoAnual, calculo: CalculoCancelamento): string | null {
  if (c.status !== 'ativo' || !c.inicio) return null
  return somarMeses(new Date(c.inicio), calculo.mesesUtilizados).toISOString()
}

export class SimulacaoMudou extends Error {}

export async function encerrarContrato(
  c: ContratoAnual,
  opts: { status: 'cancelado' | 'rescindido'; por: string; totalEsperado?: number; cobrarEsperado?: number }
): Promise<{ calculo: CalculoCancelamento; multaUrl: string | null; pendencia: string | null }> {
  const calculo = await simularCancelamento(c)
  const difere = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) >= 0.01
  if (difere(opts.totalEsperado, calculo.totalDevido) || difere(opts.cobrarEsperado, calculo.valorACobrar)) {
    throw new SimulacaoMudou('Os valores mudaram desde a simulação. Confira novamente antes de confirmar.')
  }
  const acessoAte = opts.status === 'cancelado' ? acessoAposCancelar(c, calculo) : null

  const ok = await trocarStatus(c.id, VIVOS, {
    status: opts.status,
    encerrado_em: agoraIso(),
    encerrado_por: opts.por,
    encerramento_calculo: calculo,
  })
  if (!ok) throw new Error('Este contrato já foi encerrado.')

  // Acesso: primeiro o reflexo no sistema; a cobrança vem depois e, se falhar, vai para revisão.
  const outros = await contratosVigentes(c.empresa_id)
  if (outros.length) await sincronizarLinha(c.empresa_id)
  else {
    await atualizarLinha(c.empresa_id, {
      ...LINHA_MENSAL,
      status: acessoAte ? 'active' : 'cancelled',
      periodo_fim: acessoAte ?? agoraIso(),
    })
  }

  let multaUrl: string | null = null
  let pendencia: string | null = null
  try {
    // Remove parcelas não pagas antes de cobrar, para não cobrar o mesmo saldo duas vezes.
    await apagarEmAberto(await pagamentosDoContrato(c))
    if (calculo.valorACobrar > 0) {
      const linha = await getOrCreateAssinatura(c.empresa_id)
      const customer = await ensureAsaasCustomer(linha, await loadEmpresaContext(c.empresa_id))
      const p = await createPayment({
        customer,
        billingType: 'PIX',
        value: calculo.valorACobrar,
        dueDate: dataSaoPaulo(addDays(new Date(), DIAS_VENCIMENTO_MULTA)),
        description: `Agiliza PDV — Encerramento antecipado do plano ${c.plano_nome} anual`,
        externalReference: `${REF_MULTA}${c.id}`,
      })
      multaUrl = p.invoiceUrl ?? null
      await atualizarContrato(c.id, { multa_payment_id: p.id, multa_invoice_url: multaUrl, multa_valor: calculo.valorACobrar })
    }
  } catch (err) {
    pendencia = mensagemErro(err)
    await atualizarContrato(c.id, { em_revisao: true, motivo_revisao: `Encerrado, mas a cobrança não foi concluída: ${pendencia}` })
  }

  await avisar(c, opts.status, opts.status === 'cancelado' ? 'Plano anual cancelado' : 'Contrato anual rescindido', [
    opts.status === 'cancelado'
      ? `Seu plano ${c.plano_nome} anual foi cancelado.`
      : `Seu contrato do plano ${c.plano_nome} anual foi rescindido por falta de pagamento.`,
    `Meses utilizados pelo preço mensal: ${calculo.mesesUtilizados} × ${brl(calculo.valorMensalCheio)} = ${brl(calculo.usoRecalculado)}. Multa de 10% sobre ${calculo.mesesRestantes} meses restantes: ${brl(calculo.multa)}. Total: ${brl(calculo.totalDevido)}. Já pago: ${brl(calculo.valorPago)}.`,
    calculo.valorACobrar > 0
      ? `Diferença a pagar: ${brl(calculo.valorACobrar)}.${multaUrl ? ` Pague em: ${multaUrl}` : ''}`
      : 'Não há valor a pagar.',
    ...(acessoAte ? [`Seu acesso continua até ${dataBr(acessoAte)}.`] : []),
  ])
  return { calculo, multaUrl, pendencia }
}

/** Admin conclui a revisão. Contrato em vigor volta a ficar ativo (se não houver parcela vencida). */
export async function concluirRevisao(c: ContratoAnual): Promise<void> {
  await atualizarContrato(c.id, { em_revisao: false, motivo_revisao: null })
  if (!VIVOS.includes(c.status)) return
  if (!c.inadimplente_desde) await trocarStatus(c.id, ['suspenso'], { status: 'ativo' })
  await sincronizarLinha(c.empresa_id)
}

// ---------------------------------------------------------------- avisos

async function avisar(c: ContratoAnual, tipo: string, assunto: string, paragrafos: string[]): Promise<boolean> {
  try {
    const { data } = await db()
      .from('assinatura_avisos')
      .select('enviado_em')
      .eq('contrato_id', c.id)
      .eq('tipo', tipo)
      .maybeSingle()
    if (data?.enviado_em) return false
    const { email } = await loadEmpresaContext(c.empresa_id)
    let erro: string | null = null
    if (!email) erro = 'Empresa sem e-mail cadastrado.'
    else if (!emailConfigurado()) erro = 'Envio de e-mail não configurado (RESEND_API_KEY e ASSINATURA_EMAIL_FROM).'
    else {
      try {
        await enviarEmail(email, assunto, paragrafos)
      } catch (err) {
        erro = mensagemErro(err)
      }
    }
    await db().from('assinatura_avisos').upsert(
      { contrato_id: c.id, tipo, destinatario: email, enviado_em: erro ? null : agoraIso(), erro, updated_at: agoraIso() },
      { onConflict: 'contrato_id,tipo' }
    )
    return !erro
  } catch (err) {
    // Aviso nunca pode desfazer pagamento, suspensão ou cancelamento já gravados.
    console.error('[plano-anual] aviso não registrado', c.id, tipo, mensagemErro(err))
    return false
  }
}

// ---------------------------------------------------------------- job diário

export type ResumoJob = {
  contratos: number
  expirados: number
  concluidos: number
  suspensos: number
  rescindidos: number
  avisos: number
  erros: string[]
}

export async function executarJobDiario(): Promise<ResumoJob> {
  const resumo: ResumoJob = { contratos: 0, expirados: 0, concluidos: 0, suspensos: 0, rescindidos: 0, avisos: 0, erros: [] }
  const { data, error } = await db()
    .from(TABELA)
    .select(COLUNAS_CONTRATO)
    .in('status', ['aguardando_pagamento', ...VIVOS])
    .order('fim', { ascending: true, nullsFirst: true })
    .limit(1000)
  falhar(error, 'Falha ao listar contratos anuais')
  const contratos = (data ?? []) as unknown as ContratoAnual[]
  resumo.contratos = contratos.length

  if (contratos.some((c) => c.forma_pagamento === 'cartao')) {
    // Alguém pode ter religado no painel do Asaas depois da contratação.
    await garantirSemAntecipacaoAutomatica().catch((e) => resumo.erros.push(`antecipação: ${mensagemErro(e)}`))
  }

  const processar = async (c: ContratoAnual) => {
    try {
      await processarContrato(c, resumo)
    } catch (err) {
      resumo.erros.push(`${c.id}: ${mensagemErro(err)}`)
    }
  }
  // Em grupos pequenos: cabe no limite da função sem estourar o limite do Asaas.
  for (let i = 0; i < contratos.length; i += 5) await Promise.all(contratos.slice(i, i + 5).map(processar))
  return resumo
}

async function processarContrato(inicial: ContratoAnual, resumo: ResumoJob): Promise<void> {
  let c = inicial
  const agora = new Date()

  if (c.status === 'aguardando_pagamento') {
    const limite = dataSaoPaulo(addDays(agora, -DIAS_EXPIRA_PENDENTE))
    await atualizarAnual(c.empresa_id)
    c = (await contratoPorId(c.id)) ?? c
    if (c.status === 'aguardando_pagamento' && c.vencimento < limite) {
      await expirarPendente(c)
      resumo.expirados++
    }
    return
  }

  // Cobre também webhook de atraso perdido.
  if (c.forma_pagamento === 'cartao') c = await conferirAtraso(c)
  if (c.inadimplente_desde) {
    const r = await aplicarRegua(c)
    if (r === 'suspenso') resumo.suspensos++
    if (r === 'rescindido') resumo.rescindidos++
    return
  }
  if (c.status !== 'ativo') return

  if (Date.parse(c.fim!) <= agora.getTime()) {
    await concluirContrato(c)
    resumo.concluidos++
    return
  }

  await sincronizarLinha(c.empresa_id)
  await limparCobrancaMensal(c.empresa_id)

  const marco = avisoRenovacao(new Date(c.fim!), agora)
  if (!marco || (await contratosVigentes(c.empresa_id)).length > 1) return
  const plano = await getPlanoAsync(c.plano)
  const enviado = await avisar(c, `renovacao_${marco}`, `Seu plano anual termina em ${dataBr(c.fim!)}`, [
    `Os 12 meses do seu plano ${c.plano_nome} anual terminam em ${dataBr(c.fim!)}.`,
    `Depois dessa data ele continua no formato mensal, por ${brl(plano.valor)} por mês, sem fidelidade e sem desconto.`,
    `Para manter os 20% de desconto (12x de ${brl(precoAnual(plano.valor).mensal)}), contrate um novo ciclo anual na tela de assinatura.`,
  ])
  if (enviado) resumo.avisos++
}

// ---------------------------------------------------------------- leitura para as telas

export async function resumoAnualDaEmpresa(empresaId: string) {
  const contratos = await contratosDaEmpresa(empresaId, ['aguardando_pagamento', ...VIVOS, 'cancelado', 'rescindido'])
  const vigentes = await contratosVigentes(empresaId)
  const vigente = vigentes[0] ?? null
  const pendente = contratos.find((c) => c.status === 'aguardando_pagamento' && c.asaas_payment_id) ?? null
  const encerrado = [...contratos].reverse().find((c) => c.multa_payment_id && !c.multa_paga_em) ?? null
  const linha = await getOrCreateAssinatura(empresaId)
  const podeContratar =
    !vigente ||
    (vigentes.length === 1 &&
      vigente.status === 'ativo' &&
      Date.parse(vigente.fim!) <= addDays(new Date(), DIAS_ANTES_RENOVAR).getTime())
  return {
    vigente,
    proximo: vigentes[1] ?? null,
    pendente: pendente ? await montarCheckout(pendente) : null,
    multaEmAberto: encerrado
      ? { valor: Number(encerrado.multa_valor), invoiceUrl: encerrado.multa_invoice_url, plano: encerrado.plano_nome }
      : null,
    podeContratar,
    /** Início previsto quando há período pago em vigor; null = começa na confirmação do pagamento. */
    inicioPrevisto: computePublicStatus(linha).status === 'active' ? linha.periodo_fim : null,
  }
}
