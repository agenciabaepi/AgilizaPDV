// Rodar: node --test api/saas/_tests/painel.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diasAte, mesDoPagamento, montarPainel, situacaoDa } from '../_lib/painel.ts'

const agora = new Date('2026-12-26T12:00:00Z') // 09:00 em São Paulo
const dias = (n: number) => new Date(agora.getTime() + n * 86_400_000).toISOString()
const precos = { basic: 89.9, pro: 149.9, ultra: 297 }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const empresa = (id: string, extra: Record<string, unknown> = {}): any => ({
  empresa_id: id,
  nome: id,
  empresa_created_at: dias(-60),
  assinatura_status: 'active',
  plano: 'pro',
  valor_mensal: 149.9,
  trial_fim: dias(-53),
  periodo_fim: dias(10),
  config_telefone: '12999990000',
  ...extra,
})
const painel = (p: Partial<Parameters<typeof montarPainel>[0]>) =>
  montarPainel({ empresas: [], precos, contratos: [], pagamentos: [], atividades: [], responsaveis: [], agora, ...p })
const contrato = (id: string, extra = {}) => ({
  empresa_id: id, status: 'ativo', valor_mensal_anual: '119.92', inicio: dias(-30), fim: dias(335),
  inadimplente_desde: null, em_revisao: false, motivo_revisao: null, ...extra,
})
const pago = (id: string, valor: number, pago_em: string, status = 'RECEIVED') => ({ empresa_id: id, valor, status, pago_em })

test('MRR soma mensais e o equivalente mensal do anual', () => {
  const r = painel({
    empresas: [
      empresa('a', { plano: 'basic', valor_mensal: 49.9 }), // preço antigo gravado: vale o atual do plano
      empresa('b'),
      empresa('c', { plano: 'ultra' }),
      empresa('d', { formato: 'anual' }),
      empresa('teste', { assinatura_status: 'trial', trial_fim: dias(3) }),
      empresa('vencida', { periodo_fim: dias(-1) }),
    ],
    contratos: [contrato('d')],
  })
  assert.equal(r.financeiro.mrr, 656.72) // 89,90 + 149,90 + 297 + 119,92
  assert.equal(r.financeiro.assinaturasNoMrr, 4)
  assert.equal(r.financeiro.anuaisNoMrr, 1)
})

test('anual sem contrato usa 20% de desconto; suspenso sai do MRR e vira pendência', () => {
  const r = painel({
    empresas: [empresa('x', { formato: 'anual', plano: 'basic' }), empresa('s', { formato: 'anual' })],
    contratos: [contrato('s', { status: 'suspenso', inadimplente_desde: '2026-12-15' })],
  })
  assert.equal(r.financeiro.mrr, 71.92)
  assert.equal(r.empresas[1].situacao, 'pendente')
  assert.deepEqual(r.financeiro.pendencias.map((p) => [p.empresa_id, p.motivo, p.desde]), [['s', 'anual', '2026-12-15']])
})

test('com dois ciclos anuais contratados, vale o que está em vigor', () => {
  const r = painel({
    empresas: [empresa('d')],
    contratos: [contrato('d', { inicio: dias(5), fim: dias(370), valor_mensal_anual: 200 }), contrato('d', { fim: dias(5) })],
  })
  assert.equal(r.financeiro.mrr, 119.92)
})

test('recebido no mês: dia 1º gravado como meia-noite UTC não cai no mês anterior', () => {
  assert.equal(mesDoPagamento('2026-12-01T00:00:00+00:00'), '2026-12')
  assert.equal(mesDoPagamento('2027-01-01T01:30:00Z'), '2026-12') // 22:30 de 31/12 em São Paulo
  assert.equal(mesDoPagamento(null), null)
  const r = painel({
    empresas: [empresa('a')],
    pagamentos: [
      pago('a', 149.9, '2026-12-01T00:00:00+00:00'),
      pago('a', 89.9, '2026-12-20T00:00:00+00:00', 'CONFIRMED'),
      pago('a', 297, '2026-12-10T00:00:00+00:00', 'REFUNDED'),
      pago('a', 297, '2026-11-30T00:00:00+00:00'),
    ],
  })
  assert.equal(r.financeiro.recebidoMes, 239.8)
  assert.equal(r.financeiro.pagamentosMes, 2)
  assert.equal(r.financeiro.ativasSemPagamento, 0)
})

test('ativa sem pagamento registrado é apontada', () => {
  const r = painel({ empresas: [empresa('cortesia')] })
  assert.equal(r.financeiro.ativasSemPagamento, 1)
  assert.equal(r.financeiro.mrrSemPagamento, 149.9)
})

test('prazo vencido conta como pendente mesmo com o status antigo no banco', () => {
  const s = (assinatura_status: string | null, trial_fim: string | null, periodo_fim: string | null) =>
    situacaoDa({ assinatura_status, trial_fim, periodo_fim }, agora)
  assert.equal(s('trial', dias(1), null), 'trial')
  assert.equal(s('trial', dias(-1), null), 'pendente')
  assert.equal(s('active', null, dias(-1)), 'pendente')
  assert.equal(s('active', null, null), 'ativa')
  assert.equal(s('expired', null, null), 'pendente')
  assert.equal(s('cancelled', null, null), 'cancelada')
  assert.equal(s(null, null, null), 'sem_assinatura')
})

test('pendências: quem já pagava vem antes do teste que acabou', () => {
  const r = painel({
    empresas: [
      empresa('testou', { assinatura_status: 'pending_payment', trial_fim: dias(-1), periodo_fim: null }),
      empresa('cliente', { assinatura_status: 'pending_payment', periodo_fim: dias(-9) }),
      empresa('gerou-pix', { assinatura_status: 'pending_payment', trial_fim: dias(3), periodo_fim: null, assinatura_updated_at: dias(-2) }),
    ],
  })
  assert.deepEqual(r.financeiro.pendencias.map((p) => [p.empresa_id, p.motivo]), [
    ['gerou-pix', 'cobranca'], ['cliente', 'mensalidade'], ['testou', 'trial'],
  ])
  assert.deepEqual(r.alertas.map((a) => a.empresa_id), ['gerou-pix', 'cliente'])
})

test('alerta de trial: hoje, amanhã e em 2 dias; 3 dias não', () => {
  const t = (id: string, n: number) => empresa(id, { assinatura_status: 'trial', trial_fim: dias(n), periodo_fim: null })
  const r = painel({ empresas: [t('tres', 3), t('dois', 2), t('hoje', 0.2), t('um', 1)] })
  assert.deepEqual(r.alertas.map((a) => [a.empresa_id, a.dias]), [['hoje', 0], ['um', 1], ['dois', 2]])
  assert.equal(diasAte('2026-12-28T02:00:00Z', agora), 1) // 23:00 do dia 27 em São Paulo
})

test('sem acesso: usa o sinal mais recente e não acusa quem ainda não tem coleta', () => {
  const at = (id: string, extra = {}) => ({ empresa_id: id, ultima_venda_em: null, ultimo_caixa_em: null, primeiro_acesso_em: null, ultimo_acesso_em: null, ...extra })
  const empresas = ['parada', 'vendeu', 'nova', 'sem-sinal'].map((id) => empresa(id))
  const base = [
    at('parada', { ultimo_acesso_em: dias(-8), ultima_venda_em: dias(-12) }),
    at('vendeu', { ultimo_acesso_em: dias(-9), ultima_venda_em: dias(-1) }),
    at('nova', { ultimo_acesso_em: dias(-1) }),
    at('sem-sinal'),
  ]
  const alertas = (atividades: typeof base) => painel({ empresas, atividades }).alertas.map((a) => [a.empresa_id, a.dias])
  assert.deepEqual(alertas(base), [['parada', 8]])
  const coletando = (n: number) => base.map((a) => (a.empresa_id === 'nova' ? { ...a, primeiro_acesso_em: dias(n) } : a))
  assert.deepEqual(alertas(coletando(-3)), [['parada', 8]])
  assert.deepEqual(alertas(coletando(-10)), [['sem-sinal', null], ['parada', 8]])
  assert.deepEqual(painel({ empresas }).alertas, []) // antes da migração
})
