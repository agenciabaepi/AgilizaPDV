/**
 * Leitura do XML da nota fiscal de compra (NF-e modelo 55 e NFC-e modelo 65).
 * Não depende de tela nem de banco: testes em web/tests/nfe-xml.test.ts.
 */

export type NfeEmitente = {
  doc: string
  razao_social: string
  nome_fantasia: string
  ie: string
  telefone: string
  email: string
  cep: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  cidade: string
  uf: string
}

export type NfeItem = {
  /** Número da linha na nota (nItem). */
  numero: number
  codigo: string
  descricao: string
  ncm: string
  cfop: string
  unidade: string
  quantidade: number
  /** Código de barras da embalagem comprada e da unidade menor, já conferidos (vazio se inválido). */
  ean: string
  eanUnidade: string
  unidadeTributavel: string
  quantidadeTributavel: number
  valorProdutos: number
  desconto: number
  /** IPI, ICMS-ST, FCP-ST, monofásico e imposto de importação: o que encarece a mercadoria. */
  impostos: number
  /** Frete, seguro e outras despesas cobrados na nota. */
  despesas: number
}

export type NfeParcela = { numero: string; vencimento: string; valor: number }

export type NfeLida = {
  chave: string
  numero: string
  serie: string
  emissao: string
  emitente: NfeEmitente
  destinatarioDoc: string
  valorTotal: number
  itens: NfeItem[]
  parcelas: NfeParcela[]
  avisos: string[]
  xml: string
}

/** Mantém letras: desde 2026 o CNPJ pode ser alfanumérico. */
export function limparDoc(v: string | null | undefined): string {
  return String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '')
}

export function formatarDoc(v: string): string {
  const d = limparDoc(v)
  if (d.length === 14) return d.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5')
  if (d.length === 11) return d.replace(/^(.{3})(.{3})(.{3})(.{2})$/, '$1.$2.$3-$4')
  return d
}

export function chaveValida(chave: string): boolean {
  if (!/^\d{6}[0-9A-Z]{12}\d{26}$/.test(chave)) return false
  let soma = 0
  for (let i = 0; i < 43; i++) soma += (chave.charCodeAt(42 - i) - 48) * (2 + (i % 8))
  const resto = soma % 11
  return Number(chave[43]) === (resto < 2 ? 0 : 11 - resto)
}

/** Devolve o código de barras se o dígito verificador bater; "SEM GTIN" e códigos internos viram vazio. */
export function gtinValido(v: string): string {
  const d = v.trim()
  if (!/^(\d{8}|\d{12,14})$/.test(d) || /^0+$/.test(d)) return ''
  let soma = 0
  for (let i = 0; i < d.length - 1; i++) soma += Number(d[d.length - 2 - i]) * (i % 2 === 0 ? 3 : 1)
  return (10 - (soma % 10)) % 10 === Number(d[d.length - 1]) ? d : ''
}

const cent = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

function filhos(el: Element | null | undefined, nome?: string): Element[] {
  const saida: Element[] = []
  for (let n = el?.firstChild ?? null; n; n = n.nextSibling) {
    if (n.nodeType === 1 && (!nome || nomeDe(n as Element) === nome)) saida.push(n as Element)
  }
  return saida
}
const nomeDe = (el: Element) => el.localName || el.nodeName.replace(/^.*:/, '')
function ir(el: Element | null | undefined, caminho: string): Element | null {
  let atual: Element | null = el ?? null
  for (const parte of caminho.split('/')) atual = filhos(atual, parte)[0] ?? null
  return atual
}
const texto = (el: Element | null | undefined, caminho: string) => (ir(el, caminho)?.textContent ?? '').trim()
const numero = (el: Element | null | undefined, caminho: string) => {
  const n = Number(texto(el, caminho))
  return Number.isFinite(n) ? n : 0
}
function achar(el: Element, nome: string): Element | null {
  if (nomeDe(el) === nome) return el
  for (const f of filhos(el)) {
    const r = achar(f, nome)
    if (r) return r
  }
  return null
}

/** O arquivo pode vir em ISO-8859-1: respeita a codificação declarada no próprio XML. */
export function decodificarXml(bytes: Uint8Array): string {
  const inicio = new TextDecoder('latin1').decode(bytes.slice(0, 200))
  const declarada = /encoding\s*=\s*["']([^"']+)["']/i.exec(inicio)?.[1]?.toLowerCase() ?? 'utf-8'
  try {
    return new TextDecoder(declarada).decode(bytes).replace(/^\uFEFF/, '')
  } catch {
    return new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '')
  }
}

function lerItem(det: Element, indice: number): NfeItem & { foraDoTotal: boolean } {
  const prod = ir(det, 'prod')
  const imposto = ir(det, 'imposto')
  const icms = filhos(ir(imposto, 'ICMS'))[0]
  const descricao = texto(prod, 'xProd')
  const quantidade = numero(prod, 'qCom')
  return {
    numero: Number(det.getAttribute('nItem')) || indice + 1,
    codigo: texto(prod, 'cProd'),
    descricao: descricao || `Item ${indice + 1}`,
    ncm: texto(prod, 'NCM').replace(/^0{8}$/, ''),
    cfop: texto(prod, 'CFOP'),
    unidade: texto(prod, 'uCom').toUpperCase(),
    quantidade,
    ean: gtinValido(texto(prod, 'cEAN')),
    eanUnidade: gtinValido(texto(prod, 'cEANTrib')),
    unidadeTributavel: texto(prod, 'uTrib').toUpperCase(),
    quantidadeTributavel: numero(prod, 'qTrib'),
    valorProdutos: numero(prod, 'vProd'),
    desconto: numero(prod, 'vDesc') + (texto(icms, 'indDeduzDeson') === '1' ? numero(icms, 'vICMSDeson') : 0),
    impostos:
      numero(imposto, 'IPI/IPITrib/vIPI') +
      numero(det, 'impostoDevol/IPI/vIPIDevol') +
      numero(imposto, 'II/vII') +
      numero(icms, 'vICMSST') +
      numero(icms, 'vFCPST') +
      numero(icms, 'vICMSMonoReten'),
    despesas: numero(prod, 'vFrete') + numero(prod, 'vSeg') + numero(prod, 'vOutro'),
    // indTot = 0: aparece na nota, mas o valor não entra no total (brinde, componente).
    foraDoTotal: texto(prod, 'indTot') === '0',
  }
}

/** Divide um valor entre os itens na proporção do preço deles; a sobra dos centavos vai no último. */
export function ratear(valor: number, pesos: number[]): number[] {
  const total = pesos.reduce((a, b) => a + b, 0)
  if (!pesos.length || !valor) return pesos.map(() => 0)
  let restante = cent(valor)
  return pesos.map((peso, i) => {
    const parte = i === pesos.length - 1 ? restante : cent(total > 0 ? (valor * peso) / total : valor / pesos.length)
    restante = cent(restante - parte)
    return parte
  })
}

/** Lança erro com texto pronto para a tela quando o arquivo não é uma nota que dê para importar. */
export function lerNfe(xml: string): NfeLida {
  let raiz: Element | null = null
  try {
    raiz = new DOMParser().parseFromString(xml, 'text/xml').documentElement
  } catch {
    raiz = null
  }
  if (!raiz || achar(raiz, 'parsererror')) throw new Error('O arquivo está corrompido ou não é um XML.')

  const inf = achar(raiz, 'infNFe')
  if (!inf) {
    if (achar(raiz, 'infCte')) throw new Error('Este XML é de frete (CT-e), não de mercadoria.')
    if (achar(raiz, 'infEvento')) throw new Error('Este XML é de um evento da nota (cancelamento ou carta de correção), não da nota.')
    if (achar(raiz, 'resNFe')) throw new Error('Este XML é só o resumo da nota. Peça ao fornecedor o XML completo.')
    if (achar(raiz, 'infNFSe') || achar(raiz, 'InfNfse')) throw new Error('Este XML é de nota de serviço, sem produtos.')
    throw new Error('Este XML não é de uma nota fiscal de produto (NF-e).')
  }

  const ide = ir(inf, 'ide')
  const emit = ir(inf, 'emit')
  const ender = ir(emit, 'enderEmit')
  const total = ir(inf, 'total/ICMSTot')
  const prot = achar(raiz, 'infProt')
  const chave = (inf.getAttribute('Id') ?? '').replace(/^NFe/, '').toUpperCase() || texto(prot, 'chNFe').toUpperCase()
  if (!chaveValida(chave)) throw new Error('A chave de acesso da nota é inválida. Baixe o XML de novo.')

  const situacao = texto(prot, 'cStat')
  if (['101', '110', '135', '151', '155', '301', '302', '303'].includes(situacao)) {
    throw new Error('Esta nota está cancelada ou foi denegada pela SEFAZ.')
  }
  const avisos: string[] = []
  if (!prot) avisos.push('O XML não traz o protocolo de autorização da SEFAZ. Confirme com o fornecedor se a nota foi autorizada.')
  if (texto(ide, 'tpAmb') === '2') avisos.push('Esta nota foi emitida em ambiente de teste e não tem valor fiscal.')
  if (texto(ide, 'finNFe') === '4') avisos.push('Esta é uma nota de devolução, não de compra.')
  if (texto(ide, 'finNFe') === '2' || texto(ide, 'finNFe') === '3') avisos.push('Esta é uma nota complementar ou de ajuste: confira se há mercadoria entrando.')

  const lidos = filhos(inf, 'det').map(lerItem)
  if (!lidos.length) throw new Error('A nota não tem itens.')

  // Alguns emissores informam frete e desconto só no total: distribui a diferença entre os itens.
  const pesos = lidos.map((i) => i.valorProdutos)
  const descontoItens = filhos(inf, 'det').reduce((s, d) => s + numero(d, 'prod/vDesc'), 0)
  const faltaDesconto = numero(total, 'vDesc') - descontoItens
  const faltaDespesas = numero(total, 'vFrete') + numero(total, 'vSeg') + numero(total, 'vOutro') - lidos.reduce((s, i) => s + i.despesas, 0)
  const descontos = ratear(faltaDesconto > 0.01 ? faltaDesconto : 0, pesos)
  const despesas = ratear(faltaDespesas > 0.01 ? faltaDespesas : 0, pesos)
  lidos.forEach((i, k) => {
    i.desconto = cent(i.desconto + descontos[k])
    i.despesas = cent(i.despesas + despesas[k])
    i.impostos = cent(i.impostos)
  })

  const valorTotal = numero(total, 'vNF')
  const soma = lidos.reduce((s, i) => s + (i.foraDoTotal ? 0 : i.valorProdutos) - i.desconto + i.impostos + i.despesas, 0)
  if (Math.abs(soma - valorTotal) > 0.05 + lidos.length * 0.01) {
    avisos.push('A soma dos itens não bate com o total da nota. Confira os custos antes de importar.')
  }

  // O mesmo código em mais de uma linha (lotes diferentes) vira um item só.
  const porCodigo = new Map<string, NfeItem>()
  for (const { foraDoTotal: _, ...i } of lidos) {
    const chaveItem = [i.codigo, i.unidade, i.ean, i.descricao].join('|')
    const igual = porCodigo.get(chaveItem)
    if (!igual) {
      porCodigo.set(chaveItem, i)
      continue
    }
    igual.quantidade += i.quantidade
    igual.quantidadeTributavel += i.quantidadeTributavel
    igual.valorProdutos = cent(igual.valorProdutos + i.valorProdutos)
    igual.desconto = cent(igual.desconto + i.desconto)
    igual.impostos = cent(igual.impostos + i.impostos)
    igual.despesas = cent(igual.despesas + i.despesas)
  }

  return {
    chave,
    numero: texto(ide, 'nNF'),
    serie: texto(ide, 'serie'),
    emissao: (texto(ide, 'dhEmi') || texto(ide, 'dEmi')).slice(0, 10),
    emitente: {
      doc: limparDoc(texto(emit, 'CNPJ') || texto(emit, 'CPF')),
      razao_social: texto(emit, 'xNome'),
      nome_fantasia: texto(emit, 'xFant'),
      ie: texto(emit, 'IE'),
      telefone: texto(ender, 'fone'),
      email: texto(emit, 'email'),
      cep: texto(ender, 'CEP'),
      logradouro: texto(ender, 'xLgr'),
      numero: texto(ender, 'nro'),
      complemento: texto(ender, 'xCpl'),
      bairro: texto(ender, 'xBairro'),
      cidade: texto(ender, 'xMun'),
      uf: texto(ender, 'UF'),
    },
    destinatarioDoc: limparDoc(texto(inf, 'dest/CNPJ') || texto(inf, 'dest/CPF')),
    valorTotal,
    itens: [...porCodigo.values()],
    parcelas: filhos(ir(inf, 'cobr'), 'dup')
      .map((d, i) => ({ numero: texto(d, 'nDup') || String(i + 1), vencimento: texto(d, 'dVenc'), valor: numero(d, 'vDup') }))
      .filter((d) => d.valor > 0),
    avisos,
    xml,
  }
}
