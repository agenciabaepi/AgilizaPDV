import assert from 'node:assert/strict'
import test from 'node:test'
import { parseLojaOnlineCardsConfig, serializeLojaOnlineCardsConfig } from '../src/lib/loja-online-cards.ts'

test('loja sem a opção salva continua mostrando as avaliações zeradas', () => {
  assert.equal(parseLojaOnlineCardsConfig(null).ocultarAvaliacoesZeradas, false)
  assert.equal(parseLojaOnlineCardsConfig('{"v":1,"catalogoColunas":3}').ocultarAvaliacoesZeradas, false)
})

test('a opção de ocultar avaliações zeradas sobrevive a salvar e abrir', () => {
  const config = { ...parseLojaOnlineCardsConfig('{"v":1,"catalogoColunas":3}'), ocultarAvaliacoesZeradas: true }
  const lida = parseLojaOnlineCardsConfig(serializeLojaOnlineCardsConfig(config))
  assert.equal(lida.ocultarAvaliacoesZeradas, true)
  assert.equal(lida.catalogoColunas, 3)
})
