// Rodar: node --test api/assinaturas/_tests/anual-regras.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  avisoRenovacao,
  calcularCancelamento,
  etapaDaRegua,
  mesesUtilizados,
  precoAnual,
  somarMeses,
} from '../_lib/anual-regras.ts'

const inicio = new Date('2027-01-10T15:00:00Z')
const noMes = (n: number) => new Date(somarMeses(inicio, n - 1).getTime() + 5 * 86_400_000)

test('preços do anual: 20% sobre o mensal', () => {
  assert.deepEqual(precoAnual(89.9), { mensal: 71.92, total: 863.04 })
  assert.deepEqual(precoAnual(149.9), { mensal: 119.92, total: 1439.04 })
  assert.deepEqual(precoAnual(297), { mensal: 237.6, total: 2851.2 })
})

const profissional = (mes: number, valorPago: number) =>
  calcularCancelamento({ valorMensalCheio: 149.9, valorMensalAnual: 119.92, inicio, agora: noMes(mes), valorPago })

test('exemplo de referência: Profissional cancelado no mês 5', () => {
  const c = profissional(5, 1439.04)
  assert.equal(c.mesesUtilizados, 5)
  assert.equal(c.mesesRestantes, 7)
  assert.equal(c.usoRecalculado, 749.5)
  assert.equal(c.multa, 83.94)
  assert.equal(c.totalDevido, 833.44)
  assert.equal(c.valorACobrar, 0) // Pix à vista: pagou mais, sem reembolso
})

test('cobra só a diferença quando o devido passa do pago', () => {
  assert.equal(profissional(5, 599.6).valorACobrar, 233.84)
  assert.equal(profissional(9, 1439.04).valorACobrar, 0)
  assert.equal(profissional(10, 1439.04).valorACobrar, 83.94)
  assert.equal(profissional(12, 1439.04).valorACobrar, 359.76)
})

test('meses utilizados contam o mês em curso', () => {
  assert.equal(mesesUtilizados(inicio, new Date(inicio.getTime() - 1)), 0)
  assert.equal(mesesUtilizados(inicio, inicio), 1)
  assert.equal(mesesUtilizados(inicio, new Date(somarMeses(inicio, 1).getTime() - 1)), 1)
  assert.equal(mesesUtilizados(inicio, somarMeses(inicio, 1)), 2)
  assert.equal(mesesUtilizados(inicio, somarMeses(inicio, 20)), 12)
})

test('somar meses não vaza para o mês seguinte', () => {
  assert.equal(somarMeses(new Date('2027-01-31T12:00:00Z'), 1).toISOString().slice(0, 10), '2027-02-28')
  assert.equal(somarMeses(new Date('2028-02-29T12:00:00Z'), 12).toISOString().slice(0, 10), '2029-02-28')
})

test('régua: 5 dias suspende, 30 dias rescinde', () => {
  const em = (d: string) => etapaDaRegua('2027-03-01', new Date(`${d}T12:00:00-03:00`))
  assert.equal(etapaDaRegua(null, new Date()), 'em_dia')
  assert.equal(em('2027-03-05'), 'atraso')
  assert.equal(em('2027-03-06'), 'suspenso')
  assert.equal(em('2027-03-30'), 'suspenso')
  assert.equal(em('2027-03-31'), 'rescindido')
})

test('avisos de renovação em 30, 15 e 7 dias', () => {
  const fim = new Date('2027-06-30T12:00:00Z')
  const faltando = (d: number) => avisoRenovacao(fim, new Date(fim.getTime() - d * 86_400_000))
  assert.deepEqual([31, 30, 16, 15, 8, 7, 1, 0].map(faltando), [null, 30, 30, 15, 15, 7, 7, null])
})
