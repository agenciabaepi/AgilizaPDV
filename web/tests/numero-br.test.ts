// Rodar: node --test web/tests/numero-br.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lerNumero, limparNumero, textoNumero } from '../src/lib/numero-br.ts'

test('dá para apagar tudo e o zero não gruda', () => {
  assert.equal(limparNumero(''), '')
  assert.equal(limparNumero('0'), '0')
  assert.equal(limparNumero('05'), '5')
  assert.equal(limparNumero('007', 0), '7')
  assert.equal(limparNumero('0,5'), '0,5')
  assert.equal(limparNumero(',5'), '0,5')
})
test('ponto ou vírgula servem de decimal; casas a mais somem', () => {
  assert.equal(limparNumero('12.'), '12.')
  assert.equal(limparNumero('12.5'), '12.5')
  assert.equal(limparNumero('12,599'), '12,59')
  assert.equal(limparNumero('12,,5'), '12,5')
  assert.equal(limparNumero('3,7', 0), '3')
  assert.equal(limparNumero('R$ 1.234,56'), '1234,56')
  assert.equal(limparNumero('1.234.567'), '1234567')
  assert.equal(limparNumero('1.234'), '1234')
  assert.equal(limparNumero('0.500'), '0.50')
  assert.equal(limparNumero('1.234', 0), '1234')
  assert.equal(limparNumero('1.234', 3), '1,234')
  assert.equal(limparNumero('-5', 2, true), '-5')
  assert.equal(limparNumero('-5'), '5')
})
test('leitura: milhar não vira zero nem centavos', () => {
  assert.equal(lerNumero('1.234,56'), 1234.56)
  assert.equal(lerNumero('149.90'), 149.9)
  assert.equal(lerNumero('149,90'), 149.9)
  assert.equal(lerNumero('-12,5'), -12.5)
  assert.equal(lerNumero('0,350', 3), 0.35)
  for (const v of ['', '-', 'abc', null, undefined]) assert.equal(lerNumero(v), null)
})
test('ida e volta', () => {
  assert.equal(textoNumero(149.9), '149,90')
  assert.equal(textoNumero(1.5, 3, false), '1,5')
  assert.equal(textoNumero(null), '')
  for (const v of [0.01, 1, 1289.9, 100000]) assert.equal(lerNumero(textoNumero(v)), v)
})

/** Passa cada tecla pelo campo, como na tela. */
const digitar = (teclas: string, casas = 2) => [...teclas].reduce((campo, t) => limparNumero(campo + t, casas), '')

test('digitando tecla por tecla', () => {
  assert.equal(lerNumero(digitar('1.000,50')), 1000.5)
  assert.equal(lerNumero(digitar('12.345,67')), 12345.67)
  assert.equal(lerNumero(digitar('1.234.567,89')), 1234567.89)
  assert.equal(lerNumero(digitar('149.90')), 149.9)
  assert.equal(lerNumero(digitar('149,90')), 149.9)
  assert.equal(lerNumero(digitar('1500')), 1500)
  assert.equal(lerNumero(digitar('1.500', 0), 0), 1500)
  assert.equal(lerNumero(digitar('0.350', 3), 3), 0.35)
  assert.equal(lerNumero(digitar('1.250', 3), 3), 1.25)
})
