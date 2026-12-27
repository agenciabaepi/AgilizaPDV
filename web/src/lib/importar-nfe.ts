/** Regras da importação de nota de compra: casar itens com o cadastro, converter unidade, custo e preço. Sem banco nem tela. */
import { formatarDoc, ratear, type NfeItem, type NfeLida, type NfeParcela } from './nfe-xml.ts'

export type ProdutoCatalogo = {
  id: string
  codigo: number | null
  nome: string
  sku: string | null
  codigo_barras: string | null
  custo: number
  preco: number
  markup: number
  unidade: string
  ativo: boolean
  controla_estoque: boolean
  pai_id: string | null
  /** Preenchido nas variações: "Azul / M". */
  variacao: string | null
}

export type VinculoSalvo = { codigo: string; unidade: string; produto_id: string; fator: number }

export type RegraPreco = 'manter' | 'markup' | 'subir'

export type OpcoesImportacao = {
  somarImpostos: boolean
  somarDespesas: boolean
  /** Frete ou outra despesa paga fora da nota, dividida entre os itens. */
  despesaExtra: number
  atualizarCusto: boolean
  regraPreco: RegraPreco
  /** Markup (%) dos produtos novos. */
  markupNovos: number
  lancarEstoque: boolean
}

export const OPCOES_PADRAO: OpcoesImportacao = {
  somarImpostos: true,
  somarDespesas: true,
  despesaExtra: 0,
  atualizarCusto: true,
  regraPreco: 'manter',
  markupNovos: 100,
  lancarEstoque: true,
}

export type OrigemVinculo = 'memoria' | 'codigo_barras' | 'manual' | null

export type LinhaImportacao = {
  item: NfeItem
  /** conferir = há produto parecido no cadastro e a pessoa precisa decidir. */
  acao: 'vincular' | 'novo' | 'ignorar' | 'conferir'
  origem: OrigemVinculo
  produtoId: string | null
  /** Produto com variações: quanto entra em cada uma. */
  grade: Record<string, number>
  sugestoes: string[]
  /** Quantas unidades do estoque vêm em cada unidade da nota (CX com 12 = 12). */
  fator: number
  /** O fator foi deduzido da nota: vale conferir. */
  fatorDeduzido: boolean
  nome: string
  categoriaId: string
  codigoBarras: string | null
  /** null = calculado pela regra de preço. */
  precoManual: number | null
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const palavras = (t: string) => new Set(semAcento(t).split(/[^a-z0-9]+/).filter((p) => p.length > 1))
const cent = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const mil = (n: number) => Math.round(n * 1000) / 1000

/** De 0 a 1: quanto os nomes têm em comum. */
export function semelhanca(a: string, b: string): number {
  const x = palavras(a)
  const y = palavras(b)
  if (!x.size || !y.size) return 0
  let iguais = 0
  for (const p of x) if (y.has(p)) iguais++
  return (2 * iguais) / (x.size + y.size)
}

/** Unidade do cadastro do Agiliza equivalente à da nota. */
export function unidadeDoCadastro(u: string): string {
  const s = u.toUpperCase().replace(/[^A-Z]/g, '')
  if (['KG', 'G', 'L', 'ML', 'PCT'].includes(s)) return s
  if (['GR', 'GRAMA'].includes(s)) return 'G'
  if (['LT', 'LITRO'].includes(s)) return 'L'
  if (['M', 'MT', 'MTS', 'METRO'].includes(s)) return 'MT'
  if (['PC', 'PCA', 'PECA'].includes(s)) return 'PC'
  if (['PT', 'PCTE', 'PACOTE'].includes(s)) return 'PCT'
  return 'UN'
}

/** Quantas unidades vêm na embalagem: primeiro pela unidade tributável da nota, depois por "CX12" ou "C/12". */
export function deduzirFator(i: NfeItem): number {
  if (i.unidadeTributavel && i.unidadeTributavel !== i.unidade && i.quantidade > 0) {
    const razao = i.quantidadeTributavel / i.quantidade
    // KG, L e outras medidas na unidade tributável não dizem quantas peças há na caixa.
    if (razao > 1 && Math.abs(razao - Math.round(razao)) < 0.001 && ['UN', 'PC'].includes(unidadeDoCadastro(i.unidadeTributavel))
      && !/^(KG|G|L|ML|M|TON|MIL)/.test(i.unidadeTributavel)) return Math.round(razao)
  }
  const naUnidade = /^(?:CX|FD|PCT?|PT|DZ|KIT|EMB|DP)[A-Z]*[\s/.-]*(\d{1,4})$/.exec(i.unidade)
  if (naUnidade && Number(naUnidade[1]) > 1) return Number(naUnidade[1])
  if (/^(DZ|DUZIA)/.test(i.unidade)) return 12
  if (/^(CX|FD|CAIXA|FARDO|DP|DISPLAY)/.test(i.unidade)) {
    const naDescricao = /\bC\/\s*(\d{1,4})\b|\bCOM\s+(\d{1,4})\s*(?:UN|PC|PECAS)/.exec(semAcento(i.descricao).toUpperCase())
    const n = Number(naDescricao?.[1] ?? naDescricao?.[2])
    if (n > 1) return n
  }
  return 1
}

const semZeros = (c: string | null) => (c ?? '').replace(/\D/g, '').replace(/^0+/, '')

export function montarLinhas(nota: NfeLida, catalogo: ProdutoCatalogo[], vinculos: VinculoSalvo[]): LinhaImportacao[] {
  const porId = new Map(catalogo.map((p) => [p.id, p]))
  const porBarras = new Map<string, ProdutoCatalogo[]>()
  for (const p of catalogo) {
    const c = semZeros(p.codigo_barras)
    if (c.length >= 7) porBarras.set(c, [...(porBarras.get(c) ?? []), p])
  }

  return nota.itens.map((item) => {
    const deduzido = deduzirFator(item)
    const linha: LinhaImportacao = {
      item,
      acao: 'novo',
      origem: null,
      produtoId: null,
      grade: {},
      sugestoes: [],
      fator: deduzido,
      fatorDeduzido: deduzido > 1,
      nome: item.descricao,
      categoriaId: '',
      codigoBarras: null,
      precoManual: null,
    }

    const salvo = vinculos.find((v) => v.codigo === item.codigo && v.unidade === item.unidade && porId.has(v.produto_id))
    if (salvo) {
      return { ...linha, acao: 'vincular', origem: 'memoria', produtoId: salvo.produto_id, fator: salvo.fator, fatorDeduzido: false }
    }

    // O código da unidade menor vale mais: é o que está no produto da prateleira.
    for (const codigo of [item.eanUnidade, item.ean]) {
      const achados = codigo ? (porBarras.get(semZeros(codigo)) ?? []) : []
      if (achados.length === 1) return { ...linha, acao: 'vincular', origem: 'codigo_barras', produtoId: achados[0].id }
      if (achados.length > 1) return { ...linha, acao: 'conferir', sugestoes: achados.slice(0, 4).map((p) => p.id) }
    }

    const parecidos = catalogo
      // Nas grades, sugere o produto principal: a pessoa distribui entre as variações.
      .filter((p) => p.ativo && !p.pai_id)
      .map((p) => ({ id: p.id, nota: semelhanca(item.descricao, p.nome) }))
      .filter((p) => p.nota >= 0.6)
      .sort((a, b) => b.nota - a.nota)
      .slice(0, 3)
    return parecidos.length ? { ...linha, acao: 'conferir', sugestoes: parecidos.map((p) => p.id) } : linha
  })
}

export type ResultadoLinha = {
  /** Unidades que entram no estoque. */
  quantidade: number
  custoTotal: number
  custoUnitario: number
  custoAtual: number | null
  precoAtual: number | null
  preco: number
  /** Só quando muda o que está no cadastro. */
  precoNovo: number | null
  markup: number | null
  erro: string | null
}

export const variacoesDe = (catalogo: ProdutoCatalogo[], id: string | null) =>
  id ? catalogo.filter((p) => p.pai_id === id && p.ativo) : []

export function precoPeloMarkup(custo: number, markup: number): number {
  return cent(custo * (1 + markup / 100))
}

/** Preço de um produto que já existe; sem markup cadastrado, não há o que recalcular. */
export function precoPelaRegra(p: ProdutoCatalogo, custo: number, regra: RegraPreco): number {
  if (regra === 'manter' || p.markup <= 0 || custo <= 0) return p.preco
  const novo = precoPeloMarkup(custo, p.markup)
  return regra === 'subir' ? Math.max(p.preco, novo) : novo
}

/** Código de barras do produto novo: o da peça quando a embalagem é aberta, senão o da própria embalagem. */
export function codigoBarrasDoNovo(l: LinhaImportacao): string {
  if (l.codigoBarras != null) return l.codigoBarras.trim()
  if (l.fator > 1) return l.item.eanUnidade !== l.item.ean ? l.item.eanUnidade : ''
  return l.item.ean || l.item.eanUnidade
}

export function calcularLinhas(linhas: LinhaImportacao[], catalogo: ProdutoCatalogo[], op: OpcoesImportacao): ResultadoLinha[] {
  const porId = new Map(catalogo.map((p) => [p.id, p]))
  const entra = linhas.map((l) => l.acao !== 'ignorar')
  // Só os itens importados dividem a despesa de fora da nota.
  const extras = ratear(op.despesaExtra, linhas.filter((_, i) => entra[i]).map((l) => l.item.valorProdutos))
  let k = 0
  const base = linhas.map((l, i) => {
    const extra = entra[i] ? extras[k++] : 0
    const custoTotal = cent(
      l.item.valorProdutos - l.item.desconto + (op.somarImpostos ? l.item.impostos : 0) + (op.somarDespesas ? l.item.despesas : 0) + extra
    )
    return { custoTotal, quantidade: mil(l.item.quantidade * l.fator) }
  })

  // O mesmo produto em duas linhas fica com o custo médio delas (o custo é um só por produto e suas variações).
  const raizDe = (l: LinhaImportacao) => (l.acao === 'vincular' && l.produtoId ? (porId.get(l.produtoId)?.pai_id ?? l.produtoId) : null)
  const somas = new Map<string, { custo: number; quantidade: number }>()
  linhas.forEach((l, i) => {
    const raiz = raizDe(l)
    if (!raiz) return
    const s = somas.get(raiz) ?? { custo: 0, quantidade: 0 }
    somas.set(raiz, { custo: s.custo + base[i].custoTotal, quantidade: s.quantidade + base[i].quantidade })
  })

  return linhas.map((l, i) => {
    const { custoTotal, quantidade } = base[i]
    const s = somas.get(raizDe(l) ?? '') ?? { custo: custoTotal, quantidade }
    const custoUnitario = s.quantidade > 0 ? Math.round((s.custo / s.quantidade) * 10000) / 10000 : 0
    const produto = l.acao === 'vincular' && l.produtoId ? porId.get(l.produtoId) : undefined

    let preco = 0
    if (produto) {
      preco = precoPelaRegra(produto, custoUnitario, op.regraPreco)
    } else preco = precoPeloMarkup(custoUnitario, op.markupNovos)
    if (l.precoManual != null) preco = l.precoManual

    const variacoes = variacoesDe(catalogo, produto?.id ?? null)
    const distribuido = mil(variacoes.reduce((t, v) => t + (l.grade[v.id] || 0), 0))
    let erro: string | null = null
    if (l.acao === 'conferir') erro = 'Escolha se é um produto do cadastro ou um novo.'
    else if (l.acao === 'vincular' && !produto) erro = 'Escolha o produto.'
    else if (l.acao === 'novo' && !l.nome.trim()) erro = 'Informe o nome.'
    else if (l.acao !== 'ignorar' && !(quantidade > 0)) erro = 'Informe quantas unidades vêm na embalagem.'
    else if (variacoes.length && Math.abs(distribuido - quantidade) > 0.0005) {
      erro = `Distribua ${quantidade.toLocaleString('pt-BR')} unidades entre as variações (faltam ${mil(quantidade - distribuido).toLocaleString('pt-BR')}).`
    }

    const custoVale = produto && !op.atualizarCusto ? produto.custo : custoUnitario
    return {
      quantidade,
      custoTotal,
      custoUnitario,
      custoAtual: produto ? produto.custo : null,
      precoAtual: produto ? produto.preco : null,
      preco,
      precoNovo: !produto || Math.abs(preco - produto.preco) > 0.004 ? preco : null,
      markup: custoVale > 0 ? Math.round((preco / custoVale - 1) * 1000) / 10 : null,
      erro,
    }
  })
}

/** Dados enviados à função importar_nfe_entrada (web/sql/supabase-importar-nfe.sql). */
export function montarEnvio(
  nota: NfeLida,
  linhas: LinhaImportacao[],
  catalogo: ProdutoCatalogo[],
  op: OpcoesImportacao,
  parcelas: NfeParcela[]
) {
  const r = calcularLinhas(linhas, catalogo, op)
  const { doc, ...emit } = nota.emitente
  return {
    nota: { chave: nota.chave, numero: nota.numero, serie: nota.serie, emissao: nota.emissao, valor_total: nota.valorTotal, xml: nota.xml },
    fornecedor: { ...emit, doc, doc_formatado: formatarDoc(doc) },
    lancar_estoque: op.lancarEstoque,
    atualizar_custo: op.atualizarCusto,
    itens: linhas.flatMap((l, i) => {
      if (l.acao === 'ignorar') return []
      const variacoes = variacoesDe(catalogo, l.acao === 'vincular' ? l.produtoId : null)
      const produto = l.acao === 'vincular' ? catalogo.find((p) => p.id === l.produtoId) : undefined
      // Em produto com variações, cada uma é recalculada a partir do próprio preço.
      const precos = (produto ? [produto, ...variacoes] : [])
        .map((p) => ({ produto_id: p.id, antes: p.preco, preco: l.precoManual ?? precoPelaRegra(p, r[i].custoUnitario, op.regraPreco) }))
        .filter((p) => p.preco > 0 && Math.abs(p.preco - p.antes) > 0.004)
        .map(({ produto_id, preco }) => ({ produto_id, preco }))
      return [
        {
          descricao: l.item.descricao,
          codigo_fornecedor: l.item.codigo,
          unidade_nota: l.item.unidade,
          fator: l.fator,
          custo_unitario: r[i].custoUnitario,
          /** Preço do produto novo; nos que já existem vale a lista "precos". */
          preco: l.acao === 'novo' ? r[i].preco : null,
          precos,
          grade: variacoes.length > 0,
          novo:
            l.acao === 'novo'
              ? {
                  nome: l.nome.trim().toUpperCase(),
                  categoria_id: l.categoriaId,
                  codigo_barras: codigoBarrasDoNovo(l),
                  ncm: l.item.ncm,
                  unidade: l.fator > 1 ? unidadeDoCadastro(l.item.unidadeTributavel) : unidadeDoCadastro(l.item.unidade),
                }
              : null,
          destinos: variacoes.length
            ? variacoes.filter((v) => l.grade[v.id] > 0).map((v) => ({ produto_id: v.id, quantidade: l.grade[v.id] }))
            : [{ produto_id: l.acao === 'novo' ? null : l.produtoId, quantidade: r[i].quantidade }],
        },
      ]
    }),
    contas: parcelas.map((p, i) => ({
      descricao: `NF ${nota.numero} — ${nota.emitente.nome_fantasia || nota.emitente.razao_social}${parcelas.length > 1 ? ` (${i + 1}/${parcelas.length})` : ''}`,
      valor: p.valor,
      vencimento: p.vencimento,
    })),
  }
}
