// Rodar: node --test web/tests/importar-nfe.test.ts
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { chaveValida, decodificarXml, gtinValido, lerNfe, ratear } from '../src/lib/nfe-xml.ts'
import { calcularLinhas, codigoBarrasDoNovo, deduzirFator, montarEnvio, montarLinhas, OPCOES_PADRAO, type ProdutoCatalogo } from '../src/lib/importar-nfe.ts'

const { DOMParser } = createRequire(import.meta.url)('@xmldom/xmldom')
Object.assign(globalThis, { DOMParser })

function chave(base43: string): string {
  let s = 0
  for (let i = 0; i < 43; i++) s += (base43.charCodeAt(42 - i) - 48) * (2 + (i % 8))
  const r = s % 11
  return base43 + (r < 2 ? 0 : 11 - r)
}
const CHAVE = chave('3526121122233300018155001000001234100000001')

const det = (n: number, prod: string, imposto = '') => `<det nItem="${n}"><prod>${prod}</prod><imposto>${imposto}</imposto></det>`
const REFRI = '<cProd>R1</cProd><cEAN>17891000000011</cEAN><xProd>REFRIGERANTE COLA 2L</xProd><NCM>22021000</NCM><CFOP>5405</CFOP><uCom>CX</uCom><qCom>10.0000</qCom><vUnCom>60</vUnCom><vProd>600.00</vProd><cEANTrib>7891000000014</cEANTrib><uTrib>UN</uTrib><qTrib>120.0000</qTrib><vFrete>30.00</vFrete><vDesc>60.00</vDesc><indTot>1</indTot>'
const REFRI_IMP = '<ICMS><ICMS10><vICMSST>48.00</vICMSST><vFCPST>2.00</vFCPST></ICMS10></ICMS><IPI><IPITrib><vIPI>20.00</vIPI></IPITrib></IPI>'
const CAMISETA = '<cProd>C9</cProd><cEAN>SEM GTIN</cEAN><xProd>CAMISETA BASICA</xProd><NCM>61091000</NCM><CFOP>5102</CFOP><uCom>PC</uCom><qCom>5</qCom><vProd>100.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>PC</uTrib><qTrib>5</qTrib><indTot>1</indTot>'

type Op = { itens?: string; ide?: string; tot?: string; prot?: string; prefixo?: string }
const nfe = ({ itens = det(1, REFRI, REFRI_IMP) + det(2, CAMISETA), ide = '<tpAmb>1</tpAmb><finNFe>1</finNFe>', tot = '<vFrete>30</vFrete><vDesc>60</vDesc><vNF>740.00</vNF>', prot = '<protNFe><infProt><cStat>100</cStat></infProt></protNFe>' }: Op = {}) =>
  `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe${CHAVE}"><ide><serie>1</serie><nNF>1234</nNF><dhEmi>2026-12-20T10:00:00-03:00</dhEmi>${ide}</ide><emit><CNPJ>11222333000181</CNPJ><xNome>DISTRIBUIDORA &amp; CIA</xNome><enderEmit><xMun>SANTOS</xMun><UF>SP</UF></enderEmit></emit><dest><CNPJ>99888777000166</CNPJ></dest>${itens}<total><ICMSTot>${tot}</ICMSTot></total><cobr><dup><nDup>001</nDup><dVenc>2027-01-20</dVenc><vDup>370.00</vDup></dup><dup><nDup>002</nDup><dVenc>2027-02-20</dVenc><vDup>370.00</vDup></dup></cobr></infNFe></NFe>${prot}</nfeProc>`

const produto = (p: Partial<ProdutoCatalogo>): ProdutoCatalogo => ({
  id: 'p', codigo: 1, nome: 'X', sku: null, codigo_barras: null, custo: 4, preco: 8, markup: 100, unidade: 'UN', ativo: true, controla_estoque: true, pai_id: null, variacao: null, ...p,
})

test('lê cabeçalho, itens, impostos e parcelas', () => {
  const n = lerNfe(nfe())
  assert.equal(n.numero, '1234')
  assert.equal(n.emissao, '2026-12-20')
  assert.equal(n.emitente.razao_social, 'DISTRIBUIDORA & CIA')
  assert.equal(n.destinatarioDoc, '99888777000166')
  assert.equal(n.itens[0].impostos, 70)
  assert.equal(n.itens[0].despesas, 30)
  assert.deepEqual(n.parcelas.map((p) => [p.vencimento, p.valor]), [['2027-01-20', 370], ['2027-02-20', 370]])
  assert.deepEqual(n.avisos, [])
})

test('recusa com texto claro o que não é nota de produto', () => {
  assert.throws(() => lerNfe('isto não é xml'), /corrompido|não é/)
  assert.throws(() => lerNfe('<cteProc><CTe><infCte/></CTe></cteProc>'), /frete/)
  assert.throws(() => lerNfe('<procEventoNFe><evento><infEvento/></evento></procEventoNFe>'), /evento/)
  assert.throws(() => lerNfe('<html/>'), /não é de uma nota/)
  assert.throws(() => lerNfe(nfe({ prot: '<protNFe><infProt><cStat>101</cStat></infProt></protNFe>' })), /cancelada/)
  assert.throws(() => lerNfe(nfe().replace(CHAVE, CHAVE.slice(0, 43) + ((Number(CHAVE[43]) + 1) % 10))), /chave/)
})

test('avisa teste, devolução, falta de protocolo e total que não fecha', () => {
  assert.equal(lerNfe(nfe({ prot: '', ide: '<tpAmb>2</tpAmb><finNFe>4</finNFe>' })).avisos.length, 3)
  assert.match(lerNfe(nfe({ tot: '<vFrete>30</vFrete><vDesc>60</vDesc><vNF>900</vNF>' })).avisos[0], /não bate/)
})

test('frete e desconto só no total são divididos entre os itens', () => {
  const itens = det(1, CAMISETA) + det(2, CAMISETA.replace('C9', 'C8').replace('100.00', '300.00'))
  const n = lerNfe(nfe({ itens, tot: '<vFrete>40</vFrete><vDesc>20</vDesc><vNF>420</vNF>' }))
  assert.deepEqual(n.itens.map((i) => [i.despesas, i.desconto]), [[10, 5], [30, 15]])
  assert.deepEqual(n.avisos, [])
  assert.deepEqual(ratear(10, [1, 1, 1]), [3.33, 3.33, 3.34])
})

test('linhas repetidas do mesmo código viram uma', () => {
  const n = lerNfe(nfe({ itens: det(1, CAMISETA) + det(2, CAMISETA), tot: '<vNF>200</vNF>' }))
  assert.equal(n.itens.length, 1)
  assert.equal(n.itens[0].quantidade, 10)
  assert.equal(n.itens[0].valorProdutos, 200)
})

test('chave (inclusive com CNPJ alfanumérico), código de barras e codificação', () => {
  assert.ok(chaveValida(CHAVE))
  assert.ok(chaveValida(chave('35261212ABC34501DE3555001000001234100000001')))
  assert.equal(gtinValido('SEM GTIN'), '')
  assert.equal(gtinValido('7891000000014'), '7891000000014')
  assert.equal(gtinValido('7891000000012'), '')
  assert.equal(decodificarXml(Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><a>PÃO</a>', 'latin1')).slice(-7), 'PÃO</a>')
})

test('embalagem: pela unidade tributável, pela sigla ou pela descrição', () => {
  const base = lerNfe(nfe()).itens[0]
  assert.equal(deduzirFator(base), 12)
  const f = (x: object) => deduzirFator({ ...base, quantidade: 1, quantidadeTributavel: 1, unidadeTributavel: 'CX', unidade: 'CX', ...x })
  assert.equal(f({ unidade: 'CX24', unidadeTributavel: 'CX24' }), 24)
  assert.equal(f({ descricao: 'BISCOITO C/30' }), 30)
  assert.equal(f({ quantidadeTributavel: 18, unidadeTributavel: 'KG' }), 1)
  assert.equal(f({ unidade: 'UN', unidadeTributavel: 'UN', descricao: 'CAIXA C/30' }), 1)
})

test('custo por unidade soma impostos e frete e tira o desconto', () => {
  const n = lerNfe(nfe())
  const linhas = montarLinhas(n, [], [])
  const r = calcularLinhas(linhas, [], OPCOES_PADRAO)
  // 600 - 60 + 70 + 30 = 640 em 120 unidades
  assert.equal(r[0].quantidade, 120)
  assert.equal(r[0].custoUnitario, 5.3333)
  assert.equal(r[0].preco, 10.67)
  const semNada = calcularLinhas(linhas, [], { ...OPCOES_PADRAO, somarImpostos: false, somarDespesas: false })
  assert.equal(semNada[0].custoUnitario, 4.5)
  const comFrete = calcularLinhas(linhas, [], { ...OPCOES_PADRAO, despesaExtra: 70 })
  assert.deepEqual(comFrete.map((x) => x.custoTotal), [700, 110])
  assert.equal(codigoBarrasDoNovo(linhas[0]), '7891000000014')
})

test('casa pela memória, depois pelo código de barras, e só sugere pelo nome', () => {
  const n = lerNfe(nfe())
  const cat = [produto({ id: 'a', codigo_barras: '7891000000014' }), produto({ id: 'b', nome: 'Camiseta Básica' }), produto({ id: 'bM', nome: 'Camiseta Básica — M', pai_id: 'b', variacao: 'M' }), produto({ id: 'c' })]
  const l = montarLinhas(n, cat, [])
  assert.deepEqual([l[0].acao, l[0].origem, l[0].produtoId], ['vincular', 'codigo_barras', 'a'])
  assert.deepEqual([l[1].acao, l[1].sugestoes], ['conferir', ['b']])
  assert.ok(calcularLinhas(l, cat, OPCOES_PADRAO)[1].erro)
  const m = montarLinhas(n, cat, [{ codigo: 'R1', unidade: 'CX', produto_id: 'c', fator: 6 }])
  assert.deepEqual([m[0].origem, m[0].produtoId, m[0].fator], ['memoria', 'c', 6])
})

test('regras de preço: manter, pelo markup e só subir', () => {
  const n = lerNfe(nfe({ itens: det(1, CAMISETA), tot: '<vNF>100</vNF>' })) // custo 20
  const preco = (p: Partial<ProdutoCatalogo>, regraPreco: 'manter' | 'markup' | 'subir') => {
    const cat = [produto({ id: 'c', ...p })]
    const l = montarLinhas(n, cat, [{ codigo: 'C9', unidade: 'PC', produto_id: 'c', fator: 1 }])
    return calcularLinhas(l, cat, { ...OPCOES_PADRAO, regraPreco })[0].precoNovo
  }
  assert.equal(preco({ preco: 30 }, 'manter'), null)
  assert.equal(preco({ preco: 30 }, 'markup'), 40)
  assert.equal(preco({ preco: 50 }, 'markup'), 40)
  assert.equal(preco({ preco: 50 }, 'subir'), null)
})

test('grade exige distribuir tudo e manda só as variações com quantidade', () => {
  const n = lerNfe(nfe({ itens: det(1, CAMISETA), tot: '<vNF>100</vNF>' }))
  const cat = [produto({ id: 'pai' }), produto({ id: 'P', pai_id: 'pai', variacao: 'P' }), produto({ id: 'M', pai_id: 'pai', variacao: 'M' })]
  const [l] = montarLinhas(n, cat, [{ codigo: 'C9', unidade: 'PC', produto_id: 'pai', fator: 1 }])
  assert.match(calcularLinhas([{ ...l, grade: { P: 2 } }], cat, OPCOES_PADRAO)[0].erro ?? '', /faltam 3/)
  const envio = montarEnvio(n, [{ ...l, grade: { P: 5, M: 0 } }], cat, OPCOES_PADRAO, n.parcelas)
  assert.deepEqual(envio.itens[0].destinos, [{ produto_id: 'P', quantidade: 5 }])
  assert.equal(envio.contas[0].descricao, 'NF 1234 — DISTRIBUIDORA & CIA (1/2)')
})
