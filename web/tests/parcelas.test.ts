// Rodar: node --test web/tests/parcelas.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  atrasadasAntesDe, dataPrimeiraParcela, diasDeAtraso, gerarParcelas, hojeLocal, jurosDoAtraso, maisMeses, simularAbatimento,
} from '../src/lib/parcelas.ts'

const c = (id: string, vencimento: string, valor = 100, venda_id = 'v1') => ({ id, venda_id, cliente_id: 'c1', valor, vencimento, status: 'PENDENTE' })

test('datas: mantém o dia e respeita o fim do mês', () => {
  assert.equal(maisMeses('2027-01-31', 1), '2027-02-28')
  assert.equal(maisMeses('2027-01-31', 2), '2027-03-31')
  assert.equal(maisMeses('2026-12-27', 1), '2027-01-27')
  assert.equal(maisMeses('2026-12-27', 0), '2026-12-27')
  assert.equal(dataPrimeiraParcela('neste_mes', '2026-12-27'), '2026-12-31')
  assert.equal(dataPrimeiraParcela('mes_seguinte', '2026-12-27'), '2027-01-27')
  assert.equal(hojeLocal(new Date(2026, 11, 27, 23, 30)), '2026-12-27')
})
test('parcelas fecham com o total', () => {
  assert.deepEqual(gerarParcelas(100, 3, '2027-01-31').map((p) => [p.valor, p.vencimento]), [
    [33.33, '2027-01-31'], [33.33, '2027-02-28'], [33.34, '2027-03-31'],
  ])
  for (const n of [1, 2, 7, 12, 24])
    for (const t of [0.5, 89.9, 1361.9, 1234.56])
      assert.equal(Math.round(gerarParcelas(t, n, '2027-01-10').reduce((a, p) => a + p.valor, 0) * 100), Math.round(t * 100))
})
test('juros proporcionais ao atraso', () => {
  const mes = { juros_pct: 2, juros_periodo: 'mes' as const }
  assert.equal(diasDeAtraso('2026-12-12', '2026-12-27'), 15)
  assert.equal(jurosDoAtraso(c('a', '2026-12-12'), mes, '2026-12-27'), 1)
  assert.equal(jurosDoAtraso(c('a', '2026-12-27'), mes, '2026-12-27'), 0)
  assert.equal(jurosDoAtraso(c('a', '2026-12-17'), { juros_pct: 0.5, juros_periodo: 'dia' }, '2026-12-27'), 5)
  assert.equal(jurosDoAtraso(c('a', '2026-12-17'), { juros_pct: 0, juros_periodo: 'dia' }, '2026-12-27'), 0)
})
test('soma só as atrasadas anteriores da mesma compra', () => {
  const l = [c('a', '2026-10-10'), c('b', '2026-11-10'), c('x', '2026-10-01', 50, 'v2'), c('d', '2027-01-10'), c('e', '2027-02-10')]
  assert.deepEqual(atrasadasAntesDe(l, l[3], '2026-12-27').map((x) => x.id), ['a', 'b'])
  assert.deepEqual(atrasadasAntesDe(l, l[0], '2026-12-27'), [])
})
test('pago a mais abate da próxima da mesma compra e depois das outras', () => {
  const l = [c('a', '2027-01-10'), c('b', '2027-02-10'), c('x', '2027-01-01', 50, 'v2')]
  assert.deepEqual(simularAbatimento(l, l[0], ['a'], 30).itens.map((i) => [i.conta.id, i.abatido, i.restante]), [['b', 30, 70]])
  assert.deepEqual(simularAbatimento(l, l[0], ['a'], 120).itens.map((i) => [i.conta.id, i.abatido, i.restante]), [['b', 100, 0], ['x', 20, 30]])
  assert.equal(simularAbatimento(l, l[0], ['a'], 200).sobra, 50)
})
