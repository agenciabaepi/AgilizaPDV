import { supabase } from './supabase'
import { analisarEstoqueBaixo } from './estoque-baixo'
import { labelCombinacao, parseVariacaoEixos, parseVariacaoValores } from './produto-variacoes'
import type { Categoria, ProdutoSaldo } from '../vite-env'

/** zerado: sem estoque; abaixo: menos que o mínimo; limite: exatamente no mínimo. */
export type Situacao = 'zerado' | 'abaixo' | 'limite'
export const SITUACOES: { id: Situacao; rotulo: string }[] = [
  { id: 'zerado', rotulo: 'Sem estoque' },
  { id: 'abaixo', rotulo: 'Abaixo do mínimo' },
  { id: 'limite', rotulo: 'No mínimo' },
]

export type ItemBaixo = { id: string; rotulo: string; saldo: number; minimo: number; situacao: Situacao }

export type ProdutoBaixo = {
  id: string
  nome: string
  codigo: number | null
  imagem: string | null
  unidade: string
  categoriaId: string | null
  totalVariacoes: number
  /** Uma entrada por variação em falta; produto simples tem só uma. */
  itens: ItemBaixo[]
}

export type GrupoBaixo = {
  id: string
  nome: string
  produtos: number
  secoes: { id: string; titulo: string; produtos: ProdutoBaixo[] }[]
}

export function situacaoDe(saldo: number, minimo: number): Situacao {
  if (saldo <= 0) return 'zerado'
  return saldo < minimo ? 'abaixo' : 'limite'
}

const PESO: Record<Situacao, number> = { zerado: 0, abaixo: 1, limite: 2 }
export const piorSituacao = (itens: ItemBaixo[]): Situacao =>
  itens.reduce<Situacao>((pior, i) => (PESO[i.situacao] < PESO[pior] ? i.situacao : pior), 'limite')

type Linha = Record<string, any>

export async function carregarEstoqueBaixo(empresaId: string): Promise<ProdutoBaixo[]> {
  const linhas: Linha[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from('produtos')
      .select('id, nome, unidade, categoria_id, produto_pai_id, variacao_valores_json, controla_estoque, estoque_atual, estoque_minimo, alerta_estoque_minimo')
      .eq('empresa_id', empresaId)
      .eq('ativo', 1)
      .order('id')
      .range(de, de + 999)
    if (error) throw new Error(error.message)
    linhas.push(...(data ?? []))
    if ((data?.length ?? 0) < 1000) break
  }

  // Mesma regra (e mesma contagem) do card do painel inicial.
  const saldos = linhas
    .filter((r) => r.controla_estoque === 1)
    .map((r) => ({
      produto_id: r.id,
      produto_pai_id: r.produto_pai_id,
      saldo: Number(r.estoque_atual) || 0,
      estoque_minimo: Number(r.estoque_minimo) || 0,
      alerta_estoque_minimo: r.alerta_estoque_minimo ?? 1,
    })) as ProdutoSaldo[]
  const { ids } = analisarEstoqueBaixo(saldos)

  const porProduto = new Map<string, ProdutoSaldo[]>()
  const variacoes = new Map<string, number>()
  const comVariacoes = new Set(saldos.map((s) => s.produto_pai_id).filter(Boolean))
  for (const s of saldos) {
    if (s.produto_pai_id) variacoes.set(s.produto_pai_id, (variacoes.get(s.produto_pai_id) ?? 0) + 1)
    if (!ids.has(s.produto_id) || comVariacoes.has(s.produto_id)) continue
    const chave = s.produto_pai_id || s.produto_id
    porProduto.set(chave, [...(porProduto.get(chave) ?? []), s])
  }

  // Imagem, código e eixos só dos produtos que aparecem (as imagens podem ser pesadas).
  const detalhes = new Map<string, Linha>()
  const chaves = [...porProduto.keys()]
  for (let i = 0; i < chaves.length; i += 100) {
    const { data, error } = await supabase
      .from('produtos')
      .select('id, nome, codigo, imagem, unidade, categoria_id, variacao_eixos_json')
      .eq('empresa_id', empresaId)
      .in('id', chaves.slice(i, i + 100))
    if (error) throw new Error(error.message)
    for (const r of data ?? []) detalhes.set(r.id, r)
  }

  const porId = new Map(linhas.map((r) => [r.id, r]))
  return chaves.map((id) => {
    const p: Linha = detalhes.get(id) ?? porId.get(id) ?? {}
    const eixos = parseVariacaoEixos(p.variacao_eixos_json)
    const nome = String(p.nome ?? porId.get(porProduto.get(id)![0].produto_id)?.nome ?? 'Produto')
    const itens = porProduto.get(id)!.map((s): ItemBaixo => {
      const linha = porId.get(s.produto_id)!
      let rotulo = ''
      if (s.produto_pai_id) {
        rotulo = eixos.length ? labelCombinacao(eixos, parseVariacaoValores(linha.variacao_valores_json)) : ''
        rotulo ||= String(linha.nome).replace(nome, '').replace(/^[\s—\-–:]+/, '').trim() || String(linha.nome)
      }
      return { id: s.produto_id, rotulo, saldo: s.saldo, minimo: s.estoque_minimo, situacao: situacaoDe(s.saldo, s.estoque_minimo) }
    })
    itens.sort((a, b) => PESO[a.situacao] - PESO[b.situacao] || a.saldo - b.saldo || a.rotulo.localeCompare(b.rotulo, 'pt-BR', { numeric: true }))
    return {
      id,
      nome,
      codigo: p.codigo ?? null,
      imagem: p.imagem ?? null,
      unidade: p.unidade || 'UN',
      categoriaId: p.categoria_id ?? null,
      totalVariacoes: variacoes.get(id) ?? 0,
      itens,
    }
  })
}

/** Grupo (1º nível) > seção "Categoria › Subcategoria". O mais urgente vem primeiro. */
export function agruparPorCategoria(produtos: ProdutoBaixo[], categorias: Categoria[]): GrupoBaixo[] {
  const porId = new Map(categorias.map((c) => [c.id, c]))
  const caminho = (id: string | null) => {
    const partes: Categoria[] = []
    for (let c = id ? porId.get(id) : undefined; c && partes.length < 5; c = c.parent_id ? porId.get(c.parent_id) : undefined) partes.unshift(c)
    return partes
  }
  const grupos = new Map<string, { nome: string; secoes: Map<string, { titulo: string; produtos: ProdutoBaixo[] }> }>()
  for (const p of produtos) {
    const partes = caminho(p.categoriaId)
    const grupoId = partes[0]?.id ?? ''
    const grupo = grupos.get(grupoId) ?? { nome: partes[0]?.nome ?? 'Sem categoria', secoes: new Map() }
    grupos.set(grupoId, grupo)
    const secaoId = partes[partes.length - 1]?.id ?? ''
    const secao = grupo.secoes.get(secaoId) ?? { titulo: partes.slice(1).map((c) => c.nome).join(' › '), produtos: [] }
    grupo.secoes.set(secaoId, secao)
    secao.produtos.push(p)
  }
  const urgencia = (lista: ProdutoBaixo[]) => lista.filter((p) => piorSituacao(p.itens) === 'zerado').length
  return [...grupos.entries()]
    .map(([id, g]) => {
      const secoes = [...g.secoes.entries()]
        .map(([sid, s]) => ({
          id: sid,
          titulo: s.titulo,
          produtos: s.produtos.sort((a, b) => PESO[piorSituacao(a.itens)] - PESO[piorSituacao(b.itens)] || a.nome.localeCompare(b.nome, 'pt-BR')),
        }))
        .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'))
      return { id, nome: g.nome, produtos: secoes.reduce((n, s) => n + s.produtos.length, 0), secoes }
    })
    // "Sem categoria" sempre por último.
    .sort((a, b) =>
      Number(!a.id) - Number(!b.id) ||
      urgencia(b.secoes.flatMap((s) => s.produtos)) - urgencia(a.secoes.flatMap((s) => s.produtos)) ||
      b.produtos - a.produtos ||
      a.nome.localeCompare(b.nome, 'pt-BR')
    )
}
