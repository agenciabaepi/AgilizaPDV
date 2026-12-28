// Rodar: node --test web/tests/loja-online-marcas.test.ts
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  logoAutomaticoDaMarca, lojaOnlineMarcasVisiveis, marcasDosProdutos, parseLojaOnlineMarcasConfig, serializeLojaOnlineMarcasConfig,
} from '../src/lib/loja-online-marcas.ts'

const p = (id: string, nome: string) => ({ marca_id: id, marcas: { nome } })
const daLoja = marcasDosProdutos([p('s', 'SONY'), p('l', 'LG'), p('l', 'LG'), p('x', 'MARCA SEM LOGO'), { marca_id: null }])
const nomes = (json: string) => lojaOnlineMarcasVisiveis(parseLojaOnlineMarcasConfig(json), daLoja).map((m) => m.nome)

test('nome do cadastro casa sem acento, hífen ou maiúscula, e só nome igual', () => {
  assert.equal(logoAutomaticoDaMarca('O Boticário'), '/logos-marcas/oboticario.png')
  assert.equal(logoAutomaticoDaMarca('IT-BLUE'), '/logos-marcas/itblue.svg')
  for (const n of ['SPACE', 'LG Import', 'constructor', '', null]) assert.equal(logoAutomaticoDaMarca(n), null)
})

test('configuração antiga vira automática e mantém o logo enviado na frente', () => {
  assert.deepEqual(nomes('{"ativo":true,"titulo":"","itens":[{"marca_id":"a","nome":"AGOLD","logo":"https://x/a.png"}]}'), ['AGOLD', 'LG', 'SONY'])
})

test('logo trocado vale mais que o automático; removida some; desligado não mostra nada', () => {
  const c = parseLojaOnlineMarcasConfig('{"ativo":true,"itens":[{"marca_id":"s","nome":"SONY","logo":"https://x/s.png"}],"ocultas":["l"]}')
  assert.deepEqual(lojaOnlineMarcasVisiveis(c, daLoja).map((m) => m.logo), ['https://x/s.png'])
  assert.deepEqual(parseLojaOnlineMarcasConfig(serializeLojaOnlineMarcasConfig(c)), c)
  assert.deepEqual(lojaOnlineMarcasVisiveis({ ...c, ativo: false }, daLoja), [])
  assert.deepEqual(nomes('{"ativo":true,"automatico":false,"itens":[{"marca_id":"l","nome":"LG","logo":null}]}'), ['LG'])
})

test('marca sem produto na loja não aparece com logo automático', () => {
  assert.deepEqual(nomes('{"ativo":true,"automatico":false,"itens":[{"marca_id":"z","nome":"SAMSUNG","logo":null}]}'), [])
})

test('todo logo da lista existe na pasta e nenhum SVG traz script', () => {
  const dir = new URL('../public/logos-marcas/', import.meta.url)
  const fonte = readFileSync(new URL('../src/lib/loja-online-marcas.ts', import.meta.url), 'utf8')
  for (const [, f] of fonte.matchAll(/: '([a-z]+\.(?:svg|png|webp))'/g)) assert.ok(existsSync(new URL(f, dir)), f)
  for (const f of readdirSync(dir)) if (f.endsWith('.svg')) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /<script|onload/i, f)
})
