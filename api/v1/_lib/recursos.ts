/**
 * Catálogo de consultas da API. REST, OpenAPI e MCP saem todos desta lista:
 * para expor um dado novo, basta acrescentar um item aqui.
 */
import {
  ApiErro, addDias, arred, booleano, data, db, emLotes, envelope, fimDoDia, hojeIso, inicioDoDia, inteiro,
  listar, nomes, num, paginacao, termoBusca, texto, todas, umDaEmpresa, type Linha, type Params,
} from './base'
import { ajustarEstoque, atualizarProduto, criarProduto, PARAMS_ATUALIZAR, PARAMS_CRIAR, PARAMS_ESTOQUE } from './escrita'
import { enviarImagem, PARAMS_IMAGEM } from './imagem'
import { cadastrarCategoria, cadastrarFornecedor, FORNECEDOR_COLS, PARAMS_CATEGORIA, PARAMS_FORNECEDOR } from './cadastros'
import { CLIENTE_COLS, PARAMS_CLIENTE, PARAMS_CONTA_RECEBER, cadastrarCliente, cadastrarContaReceber } from './clientes-receber'
import { PARAMS_AVALIACAO, adicionarAvaliacao } from './avaliacoes'
import { PRODUTO_COLS, analisarEstoqueBaixo, mapProdutos } from './produto'

export type ParamDef = { tipo: 'string' | 'integer' | 'number' | 'boolean'; descricao: string; valores?: string[]; obrigatorio?: boolean }

export type Recurso = {
  /** Nome da ferramenta MCP. */
  nome: string
  /** Caminho depois de /api/v1. "{id}" indica consulta de um registro. */
  caminho: string
  descricao: string
  /** Só nas operações que alteram dados. */
  metodo?: 'POST' | 'PATCH'
  params?: Record<string, ParamDef>
  executar: (empresaId: string, p: Params) => Promise<unknown>
}

const pDe: ParamDef = { tipo: 'string', descricao: 'Data inicial AAAA-MM-DD (horário de Brasília).' }
const pAte: ParamDef = { tipo: 'string', descricao: 'Data final AAAA-MM-DD, incluída no período.' }
const pBusca: ParamDef = { tipo: 'string', descricao: 'Texto para procurar.' }
const PAG: Record<string, ParamDef> = {
  pagina: { tipo: 'integer', descricao: 'Página, começando em 1.' },
  limite: { tipo: 'integer', descricao: 'Itens por página (padrão 50, máximo 200).' },
}
const ID: Record<string, ParamDef> = { id: { tipo: 'string', descricao: 'Identificador do registro.', obrigatorio: true } }

const flag = (v: unknown) => num(v) === 1
const str = (v: unknown) => (v == null || v === '' ? null : String(v))
const idDe = (p: Params) => {
  const id = texto(p, 'id')
  if (!id) throw new ApiErro(400, 'parametro_invalido', 'Informe o "id".')
  return id
}

/* ───────── Vendas ───────── */

const VENDA_COLS =
  'id, numero, status, subtotal, desconto_total, total, troco, cashback_usado, venda_a_prazo, data_vencimento, venda_online, cliente_id, usuario_id, created_at'

/** Itens devolvidos (tabela do painel; vazio se ela ainda não existe). */
async function devolucoes(vendaIds: string[], empresaId: string): Promise<Linha[]> {
  try {
    return await emLotes('venda_devolucoes', 'id, venda_id, produto_id, quantidade, valor', 'venda_id', vendaIds, empresaId)
  } catch (e) {
    if (['42P01', 'PGRST205'].includes(String((e as { code?: string }).code))) return []
    throw e
  }
}

function devolvidoPorVenda(rows: Linha[]): Map<string, number> {
  const mapa = new Map<string, number>()
  for (const r of rows) mapa.set(String(r.venda_id), arred((mapa.get(String(r.venda_id)) ?? 0) + num(r.valor)))
  return mapa
}

async function mapVendas(rows: Linha[], empresaId: string) {
  const devolvido = devolvidoPorVenda(await devolucoes(rows.map((r) => String(r.id)), empresaId))
  const [clientes, vendedores] = await Promise.all([
    nomes('clientes', rows.map((r) => r.cliente_id), empresaId),
    nomes('usuarios', rows.map((r) => r.usuario_id), empresaId),
  ])
  return rows.map((r) => ({
    id: r.id,
    numero: r.numero,
    status: r.status,
    data: r.created_at,
    subtotal: num(r.subtotal),
    desconto: num(r.desconto_total),
    total: num(r.total),
    valor_devolvido: devolvido.get(String(r.id)) ?? 0,
    troco: num(r.troco),
    cashback_usado: num(r.cashback_usado),
    a_prazo: flag(r.venda_a_prazo),
    vencimento_prazo: str(r.data_vencimento),
    online: flag(r.venda_online),
    cliente_id: str(r.cliente_id),
    cliente_nome: clientes.get(String(r.cliente_id)) || null,
    vendedor_nome: vendedores.get(String(r.usuario_id)) || null,
  }))
}

function filtrarVendas(empresaId: string, p: Params, colunas: string, opcoes?: { count: 'exact' }) {
  const de = data(p, 'de')
  const ate = data(p, 'ate')
  const status = texto(p, 'status')?.toUpperCase()
  const cliente = texto(p, 'cliente_id')
  let q = db().from('vendas').select(colunas, opcoes).eq('empresa_id', empresaId)
  if (de) q = q.gte('created_at', inicioDoDia(de))
  if (ate) q = q.lt('created_at', fimDoDia(ate))
  if (status) q = q.eq('status', status)
  if (cliente) q = q.eq('cliente_id', cliente)
  return q.order('created_at', { ascending: false }).order('id')
}

/** Vendas concluídas do período (padrão: últimos 30 dias), com itens. */
async function vendasConcluidas(empresaId: string, p: Params) {
  const ate = data(p, 'ate') ?? hojeIso()
  const de = data(p, 'de') ?? addDias(ate, -29)
  const { linhas, truncado } = await todas(() =>
    filtrarVendas(empresaId, { de, ate, status: 'CONCLUIDA' }, 'id, total, created_at, venda_online')
  )
  return { de, ate, vendas: linhas, truncado }
}

async function rankingProdutos(vendaIds: string[], devolvidos: Linha[]) {
  const itens = await emLotes('venda_itens', 'id, produto_id, descricao, quantidade, total', 'venda_id', vendaIds)
  const mapa = new Map<string, { produto_id: string | null; nome: string; quantidade: number; total: number }>()
  for (const i of itens) {
    const chave = String(i.produto_id ?? i.descricao)
    const e = mapa.get(chave) ?? { produto_id: str(i.produto_id), nome: String(i.descricao ?? ''), quantidade: 0, total: 0 }
    e.quantidade += num(i.quantidade)
    e.total += num(i.total)
    mapa.set(chave, e)
  }
  for (const d of devolvidos) {
    const e = mapa.get(String(d.produto_id))
    if (!e) continue
    e.quantidade -= num(d.quantidade)
    e.total -= num(d.valor)
  }
  return [...mapa.values()].filter((e) => e.quantidade > 0).map((e) => ({ ...e, quantidade: arred(e.quantidade), total: arred(e.total) }))
}

/* ───────── Produtos / estoque ───────── */

async function listarProdutos(empresaId: string, p: Params) {
  const busca = termoBusca(p)
  const ativo = booleano(p, 'ativo') ?? true
  const categoria = texto(p, 'categoria_id')
  const baixo = booleano(p, 'estoque_baixo')
  const montar = () => {
    let q = db().from('produtos').select(PRODUTO_COLS, { count: 'exact' }).eq('empresa_id', empresaId).eq('ativo', ativo ? 1 : 0)
    if (categoria) q = q.eq('categoria_id', categoria)
    if (busca) {
      const partes = [`nome.ilike.%${busca}%`, `sku.ilike.%${busca}%`, `codigo_barras.ilike.%${busca}%`]
      if (/^\d{1,9}$/.test(busca)) partes.push(`codigo.eq.${busca}`)
      q = q.or(partes.join(','))
    }
    return q.order('nome').order('id')
  }
  if (!baixo) return listar(montar(), p, (rows) => mapProdutos(rows, empresaId))
  // O PostgREST não compara duas colunas: o filtro de estoque baixo é aplicado aqui.
  // Lê todos os ativos (sem busca/categoria) para saber quais produtos têm variações.
  const [{ linhas }, todos] = await Promise.all([
    todas(() => montar().eq('controla_estoque', 1)),
    todas(() => db().from('produtos').select('id, produto_pai_id, alerta_estoque_minimo').eq('empresa_id', empresaId).eq('ativo', ativo ? 1 : 0).order('id')),
  ])
  const comVariacoes = new Set(todos.linhas.map((r) => r.produto_pai_id).filter(Boolean))
  const semAlerta = new Set(todos.linhas.filter((r) => r.alerta_estoque_minimo === 0).map((r) => r.id))
  const filtradas = analisarEstoqueBaixo(linhas).linhas.filter((r) => !comVariacoes.has(r.id) && !semAlerta.has(r.produto_pai_id))
  const pg = paginacao(p)
  return envelope(await mapProdutos(filtradas.slice(pg.de, pg.de + pg.limite), empresaId), filtradas.length, pg)
}

/* ───────── Financeiro ───────── */

const PAGAR_COLS =
  'id, descricao, categoria_id, conta_fixa_id, valor, vencimento, competencia, tipo, status, pago_em, forma_pagamento, observacao, created_at'
const RECEBER_COLS = 'id, venda_id, cliente_id, descricao, valor, vencimento, status, recebido_em, forma_recebimento, created_at'

async function mapPagar(rows: Linha[], empresaId: string) {
  const categorias = await nomes('categorias_despesa', rows.map((r) => r.categoria_id), empresaId)
  const hoje = hojeIso()
  return rows.map((r) => ({
    id: r.id,
    descricao: r.descricao,
    categoria: categorias.get(String(r.categoria_id)) || null,
    valor: num(r.valor),
    vencimento: r.vencimento,
    competencia: r.competencia,
    tipo: r.tipo,
    status: r.status,
    vencida: r.status === 'PENDENTE' && String(r.vencimento) < hoje,
    pago_em: r.pago_em,
    forma_pagamento: str(r.forma_pagamento),
    observacao: str(r.observacao),
    conta_fixa_id: str(r.conta_fixa_id),
    criado_em: r.created_at,
  }))
}

async function mapReceber(rows: Linha[], empresaId: string) {
  const [clientes, vendas] = await Promise.all([
    nomes('clientes', rows.map((r) => r.cliente_id), empresaId),
    emLotes('vendas', 'id, numero', 'id', rows.map((r) => String(r.venda_id ?? '')), empresaId),
  ])
  const numeros = new Map(vendas.map((v) => [String(v.id), v.numero]))
  const hoje = hojeIso()
  return rows.map((r) => ({
    id: r.id,
    cliente_id: str(r.cliente_id),
    cliente_nome: clientes.get(String(r.cliente_id)) || null,
    venda_id: str(r.venda_id),
    venda_numero: numeros.get(String(r.venda_id)) ?? null,
    descricao: str(r.descricao),
    valor: num(r.valor),
    vencimento: r.vencimento,
    status: r.status,
    vencida: r.status === 'PENDENTE' && String(r.vencimento) < hoje,
    recebido_em: r.recebido_em,
    forma_recebimento: str(r.forma_recebimento),
    criado_em: r.created_at,
  }))
}

/** Lista contas com a soma de TODO o filtro (não só da página). */
async function listarContas(tipo: 'pagar' | 'receber', empresaId: string, p: Params) {
  const tabela = tipo === 'pagar' ? 'contas_pagar' : 'contas_receber'
  const colunas = tipo === 'pagar' ? PAGAR_COLS : RECEBER_COLS
  const de = data(p, 'de')
  const ate = data(p, 'ate')
  const status = texto(p, 'status')?.toUpperCase()
  const vencidas = booleano(p, 'vencidas')
  const filtrar = (cols: string, opcoes?: { count: 'exact' }) => {
    let q = db().from(tabela).select(cols, opcoes).eq('empresa_id', empresaId)
    if (de) q = q.gte('vencimento', de)
    if (ate) q = q.lte('vencimento', ate)
    if (status) q = q.eq('status', status)
    if (vencidas) q = q.eq('status', 'PENDENTE').lt('vencimento', hojeIso())
    return q.order('vencimento').order('id')
  }
  const [pagina, soma] = await Promise.all([
    listar(filtrar(colunas, { count: 'exact' }), p, (rows) => (tipo === 'pagar' ? mapPagar : mapReceber)(rows, empresaId)),
    todas(() => filtrar('id, valor, status')),
  ])
  const porStatus: Record<string, number> = {}
  for (const r of soma.linhas) porStatus[r.status] = arred((porStatus[r.status] ?? 0) + num(r.valor))
  return {
    ...pagina,
    totais: { valor_por_status: porStatus, truncado: soma.truncado },
  }
}

const pContas = (statusValidos: string[]): Record<string, ParamDef> => ({
  de: { ...pDe, descricao: 'Vencimento a partir de AAAA-MM-DD.' },
  ate: { ...pAte, descricao: 'Vencimento até AAAA-MM-DD.' },
  status: { tipo: 'string', descricao: 'Situação da conta.', valores: statusValidos },
  vencidas: { tipo: 'boolean', descricao: 'true = só contas pendentes com vencimento anterior a hoje.' },
  ...PAG,
})

/* ───────── Avaliações (loja online) ───────── */

const AVALIACAO_COLS = 'id, produto_id, cliente_nome, nota, comentario, midias_json, pedido_id, origem, created_at'

/** Endereços das fotos e vídeos enviados com a avaliação. */
function midiasDaAvaliacao(json: unknown): { tipo: string; url: string }[] {
  try {
    const lista = JSON.parse(String(json || '[]'))
    if (!Array.isArray(lista)) return []
    return lista
      .filter((m) => m && typeof m.url === 'string' && m.url)
      .map((m) => ({ tipo: m.tipo === 'video' ? 'video' : 'imagem', url: m.url as string }))
  } catch {
    return []
  }
}

/** Lista avaliações com a média de TODO o filtro (não só da página). */
async function listarAvaliacoes(empresaId: string, p: Params) {
  const produtoId = texto(p, 'produto_id')
  const nota = texto(p, 'nota') === undefined ? undefined : Number(texto(p, 'nota'))
  if (nota !== undefined && (!Number.isInteger(nota) || nota < 1 || nota > 5)) {
    throw new ApiErro(400, 'parametro_invalido', '"nota" deve ser de 1 a 5.')
  }
  const de = data(p, 'de')
  const ate = data(p, 'ate')
  const filtrar = (cols: string, opcoes?: { count: 'exact' }) => {
    let q = db().from('loja_online_avaliacoes').select(cols, opcoes).eq('empresa_id', empresaId)
    if (produtoId) q = q.eq('produto_id', produtoId)
    if (nota !== undefined) q = q.eq('nota', nota)
    if (de) q = q.gte('created_at', inicioDoDia(de))
    if (ate) q = q.lt('created_at', fimDoDia(ate))
    return q.order('created_at', { ascending: false }).order('id')
  }
  const [pagina, soma] = await Promise.all([
    listar(filtrar(AVALIACAO_COLS, { count: 'exact' }), p, async (rows) => {
      const produtos = await nomes('produtos', rows.map((r) => r.produto_id), empresaId)
      return rows.map((r) => ({
        id: r.id,
        produto_id: r.produto_id,
        produto_nome: produtos.get(String(r.produto_id)) || null,
        cliente_nome: r.cliente_nome,
        nota: num(r.nota),
        comentario: str(r.comentario),
        midias: midiasDaAvaliacao(r.midias_json),
        pedido_id: str(r.pedido_id),
        origem: str(r.origem),
        criado_em: r.created_at,
      }))
    }),
    todas(() => filtrar('id, nota')),
  ])
  const porNota: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 }
  for (const r of soma.linhas) porNota[String(r.nota)] = (porNota[String(r.nota)] ?? 0) + 1
  const total = soma.linhas.length
  const media = total ? arred(soma.linhas.reduce((s, r) => s + num(r.nota), 0) / total) : null
  return { ...pagina, totais: { avaliacoes: total, media, por_nota: porNota, truncado: soma.truncado } }
}

/* ───────── Cadastros ───────── */

function cadastro(tabela: string, colunas: string, ordem: string, camposBusca: string[]) {
  return (empresaId: string, p: Params) => {
    const busca = termoBusca(p)
    let q = db().from(tabela).select(colunas, { count: 'exact' }).eq('empresa_id', empresaId)
    if (busca && camposBusca.length) q = q.or(camposBusca.map((c) => `${c}.ilike.%${busca}%`).join(','))
    return listar(q.order(ordem).order('id'), p, (rows) => rows)
  }
}

/* ───────── Catálogo ───────── */

export const RECURSOS: Recurso[] = [
  {
    nome: 'empresa',
    caminho: '/empresa',
    descricao: 'Dados da empresa dona da chave.',
    executar: async (empresaId) => {
      const { data: e, error } = await db().from('empresas').select('id, nome, cnpj, created_at').eq('id', empresaId).maybeSingle()
      if (error) throw error
      return { dados: e, hoje: hojeIso() }
    },
  },
  {
    nome: 'resumo_do_negocio',
    caminho: '/resumo',
    descricao:
      'Visão geral: faturamento e quantidade de vendas concluídas no período (padrão: últimos 30 dias), vendas por dia e por forma de pagamento, produtos mais vendidos, contas em aberto e vencidas, e produtos com estoque baixo.',
    params: { de: pDe, ate: pAte },
    executar: async (empresaId, p) => {
      const { de, ate, vendas, truncado } = await vendasConcluidas(empresaId, p)
      const ids = vendas.map((v) => String(v.id))
      const devolvidos = await devolucoes(ids, empresaId)
      const devolvido = devolvidoPorVenda(devolvidos)
      const liquido = (v: Linha) => num(v.total) - (devolvido.get(String(v.id)) ?? 0)
      const [pagamentos, ranking, pagar, receber, produtos] = await Promise.all([
        emLotes('pagamentos', 'id, forma, valor', 'venda_id', ids),
        rankingProdutos(ids, devolvidos),
        todas(() => db().from('contas_pagar').select('valor, vencimento').eq('empresa_id', empresaId).eq('status', 'PENDENTE').order('id')),
        todas(() => db().from('contas_receber').select('valor, vencimento').eq('empresa_id', empresaId).eq('status', 'PENDENTE').order('id')),
        todas(() =>
          db().from('produtos').select('id, produto_pai_id, ativo, controla_estoque, alerta_estoque_minimo, estoque_atual, estoque_minimo')
            .eq('empresa_id', empresaId).eq('ativo', 1).eq('controla_estoque', 1).order('id')
        ),
      ])
      const faturamento = vendas.reduce((s, v) => s + liquido(v), 0)
      const porDia: Record<string, number> = {}
      for (const v of vendas) {
        const dia = new Date(new Date(v.created_at).getTime() - 3 * 3600_000).toISOString().slice(0, 10)
        porDia[dia] = arred((porDia[dia] ?? 0) + liquido(v))
      }
      const porForma: Record<string, number> = {}
      for (const pg of pagamentos) {
        if (pg.forma === 'A_PRAZO') continue
        porForma[pg.forma] = arred((porForma[pg.forma] ?? 0) + num(pg.valor))
      }
      const hoje = hojeIso()
      const abertas = (rows: Linha[]) => ({
        quantidade: rows.length,
        valor: arred(rows.reduce((s, r) => s + num(r.valor), 0)),
        valor_vencido: arred(rows.filter((r) => String(r.vencimento) < hoje).reduce((s, r) => s + num(r.valor), 0)),
      })
      return {
        periodo: { de, ate },
        vendas: {
          quantidade: vendas.length,
          faturamento: arred(faturamento),
          ticket_medio: vendas.length ? arred(faturamento / vendas.length) : 0,
          por_dia: porDia,
          por_forma_pagamento: porForma,
        },
        produtos_mais_vendidos: ranking.sort((a, b) => b.quantidade - a.quantidade).slice(0, 10),
        contas_a_pagar_em_aberto: abertas(pagar.linhas),
        contas_a_receber_em_aberto: abertas(receber.linhas),
        produtos_com_estoque_baixo: analisarEstoqueBaixo(produtos.linhas).produtos,
        truncado,
      }
    },
  },
  {
    nome: 'listar_vendas',
    caminho: '/vendas',
    descricao: 'Vendas da empresa, da mais recente para a mais antiga. "totais" soma todo o filtro, não só a página.',
    params: {
      de: pDe,
      ate: pAte,
      status: { tipo: 'string', descricao: 'Situação da venda.', valores: ['CONCLUIDA', 'CANCELADA'] },
      cliente_id: { tipo: 'string', descricao: 'Só vendas deste cliente.' },
      ...PAG,
    },
    executar: async (empresaId, p) => {
      const [pagina, soma] = await Promise.all([
        listar(filtrarVendas(empresaId, p, VENDA_COLS, { count: 'exact' }), p, (rows) => mapVendas(rows, empresaId)),
        todas(() => filtrarVendas(empresaId, p, 'id, total, status')),
      ])
      const concluidas = soma.linhas.filter((v) => v.status === 'CONCLUIDA')
      const devolvido = devolvidoPorVenda(await devolucoes(concluidas.map((v) => String(v.id)), empresaId))
      return {
        ...pagina,
        totais: {
          vendas_concluidas: concluidas.length,
          faturamento: arred(concluidas.reduce((s, v) => s + num(v.total) - (devolvido.get(String(v.id)) ?? 0), 0)),
          truncado: soma.truncado,
        },
      }
    },
  },
  {
    nome: 'detalhar_venda',
    caminho: '/vendas/{id}',
    descricao: 'Uma venda com itens e pagamentos.',
    params: ID,
    executar: async (empresaId, p) => {
      const venda = await umDaEmpresa('vendas', VENDA_COLS, idDe(p), empresaId, 'Venda')
      const [itens, pagamentos] = await Promise.all([
        db().from('venda_itens').select('produto_id, descricao, preco_unitario, quantidade, desconto, total').eq('venda_id', venda.id),
        db().from('pagamentos').select('forma, valor').eq('venda_id', venda.id),
      ])
      if (itens.error) throw itens.error
      if (pagamentos.error) throw pagamentos.error
      return { dados: { ...(await mapVendas([venda], empresaId))[0], itens: itens.data, pagamentos: pagamentos.data } }
    },
  },
  {
    nome: 'produtos_mais_vendidos',
    caminho: '/mais-vendidos',
    descricao: 'Ranking de produtos vendidos no período (padrão: últimos 30 dias).',
    params: {
      de: pDe,
      ate: pAte,
      ordenar_por: { tipo: 'string', descricao: 'Critério (padrão: quantidade).', valores: ['quantidade', 'total'] },
      limite: { tipo: 'integer', descricao: 'Quantos produtos (padrão 20, máximo 200).' },
    },
    executar: async (empresaId, p) => {
      const { de, ate, vendas, truncado } = await vendasConcluidas(empresaId, p)
      const campo = texto(p, 'ordenar_por') === 'total' ? 'total' : 'quantidade'
      const ids = vendas.map((v) => String(v.id))
      const ranking = await rankingProdutos(ids, await devolucoes(ids, empresaId))
      return {
        periodo: { de, ate },
        dados: ranking.sort((a, b) => b[campo] - a[campo]).slice(0, inteiro(p, 'limite', 20, 200)),
        truncado,
      }
    },
  },
  {
    nome: 'listar_produtos',
    caminho: '/produtos',
    descricao: 'Produtos com preço, custo e saldo de estoque.',
    params: {
      busca: { ...pBusca, descricao: 'Nome, SKU, código de barras ou código interno.' },
      categoria_id: { tipo: 'string', descricao: 'Só desta categoria.' },
      ativo: { tipo: 'boolean', descricao: 'Padrão true.' },
      estoque_baixo: { tipo: 'boolean', descricao: 'true = só itens no estoque mínimo ou abaixo (cada variação aparece; o produto principal de variações não).' },
      ...PAG,
    },
    executar: listarProdutos,
  },
  {
    nome: 'detalhar_produto',
    caminho: '/produtos/{id}',
    descricao: 'Um produto, com suas variações (se houver).',
    params: ID,
    executar: async (empresaId, p) => {
      const produto = await umDaEmpresa('produtos', PRODUTO_COLS, idDe(p), empresaId, 'Produto')
      const { linhas } = await todas(() =>
        db().from('produtos').select(PRODUTO_COLS).eq('empresa_id', empresaId).eq('produto_pai_id', produto.id).order('nome').order('id')
      )
      const [dados] = await mapProdutos([produto], empresaId)
      return { dados: { ...dados, variacoes: await mapProdutos(linhas, empresaId) } }
    },
  },
  {
    nome: 'movimentos_de_estoque',
    caminho: '/movimentos-estoque',
    descricao: 'Entradas, saídas, ajustes e devoluções de estoque, do mais recente para o mais antigo.',
    params: { produto_id: { tipo: 'string', descricao: 'Só deste produto.' }, de: pDe, ate: pAte, ...PAG },
    executar: (empresaId, p) => {
      const de = data(p, 'de')
      const ate = data(p, 'ate')
      const produto = texto(p, 'produto_id')
      let q = db().from('estoque_movimentos')
        .select('id, produto_id, tipo, quantidade, custo_unitario, referencia_tipo, referencia_id, created_at', { count: 'exact' })
        .eq('empresa_id', empresaId)
      if (produto) q = q.eq('produto_id', produto)
      if (de) q = q.gte('created_at', inicioDoDia(de))
      if (ate) q = q.lt('created_at', fimDoDia(ate))
      return listar(q.order('created_at', { ascending: false }).order('id'), p, async (rows) => {
        const produtos = await nomes('produtos', rows.map((r) => r.produto_id), empresaId)
        return rows.map((r) => ({ ...r, produto_nome: produtos.get(String(r.produto_id)) || null }))
      })
    },
  },
  {
    nome: 'listar_contas_a_pagar',
    caminho: '/contas-pagar',
    descricao:
      'Contas a pagar por vencimento. Contas fixas de meses futuros só aparecem depois que o mês é gerado no painel; veja também listar_contas_fixas.',
    params: pContas(['PENDENTE', 'PAGA', 'CANCELADA']),
    executar: (empresaId, p) => listarContas('pagar', empresaId, p),
  },
  {
    nome: 'detalhar_conta_a_pagar',
    caminho: '/contas-pagar/{id}',
    descricao: 'Uma conta a pagar.',
    params: ID,
    executar: async (empresaId, p) => {
      const r = await umDaEmpresa('contas_pagar', PAGAR_COLS, idDe(p), empresaId, 'Conta a pagar')
      return { dados: (await mapPagar([r], empresaId))[0] }
    },
  },
  {
    nome: 'listar_contas_fixas',
    caminho: '/contas-fixas',
    descricao: 'Despesas recorrentes (modelo mensal que gera as contas a pagar).',
    params: PAG,
    executar: (empresaId, p) =>
      listar(
        db().from('contas_pagar_fixas')
          .select('id, descricao, categoria_id, fornecedor_id, valor_padrao, dia_vencimento, ativa, observacao', { count: 'exact' })
          .eq('empresa_id', empresaId).order('descricao').order('id'),
        p,
        (rows) => rows.map((r) => ({ ...r, valor_padrao: num(r.valor_padrao), ativa: flag(r.ativa) }))
      ),
  },
  {
    nome: 'listar_contas_a_receber',
    caminho: '/contas-receber',
    descricao: 'Contas a receber (vendas a prazo) por vencimento.',
    params: pContas(['PENDENTE', 'RECEBIDA', 'CANCELADA']),
    executar: (empresaId, p) => listarContas('receber', empresaId, p),
  },
  {
    nome: 'detalhar_conta_a_receber',
    caminho: '/contas-receber/{id}',
    descricao: 'Uma conta a receber.',
    params: ID,
    executar: async (empresaId, p) => {
      const r = await umDaEmpresa('contas_receber', RECEBER_COLS, idDe(p), empresaId, 'Conta a receber')
      return { dados: (await mapReceber([r], empresaId))[0] }
    },
  },
  {
    nome: 'listar_avaliacoes',
    caminho: '/avaliacoes',
    descricao:
      'Avaliações que os clientes deixaram nos produtos da loja online, das mais novas para as mais antigas, com média e contagem por nota. Em produto com variações, use o id do produto principal.',
    params: {
      produto_id: { tipo: 'string', descricao: 'Só as avaliações deste produto.' },
      nota: { tipo: 'integer', descricao: 'Só com esta nota (1 a 5).' },
      de: { tipo: 'string', descricao: 'Feitas a partir desta data (AAAA-MM-DD).' },
      ate: { tipo: 'string', descricao: 'Feitas até esta data (AAAA-MM-DD).' },
      ...PAG,
    },
    executar: listarAvaliacoes,
  },
  {
    nome: 'adicionar_avaliacao',
    caminho: '/avaliacoes',
    metodo: 'POST',
    descricao:
      'Traz para a loja online uma avaliação que um cliente REAL deixou em outro lugar (marketplace, WhatsApp, balcão). Copie nome, nota e texto como o cliente escreveu e informe a origem, que aparece na página do produto. Nunca invente, reescreva ou gere avaliações: se não houver uma avaliação real, não use esta ferramenta.',
    params: PARAMS_AVALIACAO,
    executar: adicionarAvaliacao,
  },
  {
    nome: 'listar_clientes',
    caminho: '/clientes',
    descricao: 'Clientes cadastrados.',
    params: { busca: { ...pBusca, descricao: 'Nome, CPF/CNPJ, telefone ou e-mail.' }, ...PAG },
    executar: cadastro('clientes', CLIENTE_COLS, 'nome', ['nome', 'cpf_cnpj', 'telefone', 'email']),
  },
  {
    nome: 'listar_fornecedores',
    caminho: '/fornecedores',
    descricao: 'Fornecedores cadastrados (sem dados bancários).',
    params: { busca: { ...pBusca, descricao: 'Razão social, nome fantasia ou CNPJ.' }, ...PAG },
    executar: cadastro('fornecedores', FORNECEDOR_COLS, 'razao_social', ['razao_social', 'nome_fantasia', 'cnpj']),
  },
  {
    nome: 'listar_categorias',
    caminho: '/categorias',
    descricao: 'Categorias de produtos (hierarquia por parent_id).',
    params: PAG,
    executar: cadastro('categorias', 'id, nome, parent_id, nivel, ativo', 'nome', []),
  },
  {
    nome: 'listar_marcas',
    caminho: '/marcas',
    descricao: 'Marcas de produtos.',
    params: PAG,
    executar: cadastro('marcas', 'id, nome, ativo', 'nome', []),
  },
  {
    nome: 'cadastrar_produto',
    caminho: '/produtos',
    metodo: 'POST',
    descricao:
      'Cadastra um produto. Antes, procure em listar_produtos para não duplicar. Informe preco (ou custo e markup). Categoria e marca podem ir pelo nome: se não existirem, são criadas.',
    params: PARAMS_CRIAR,
    executar: criarProduto,
  },
  {
    nome: 'cadastrar_categoria',
    caminho: '/categorias',
    metodo: 'POST',
    descricao:
      'Cadastra grupo, categoria e subcategoria pelos nomes. O que já existe é reaproveitado. Devolve o id do último nível, para usar em categoria_id ao cadastrar produtos.',
    params: PARAMS_CATEGORIA,
    executar: cadastrarCategoria,
  },
  {
    nome: 'cadastrar_fornecedor',
    caminho: '/fornecedores',
    metodo: 'POST',
    descricao:
      'Cadastra um fornecedor. Recusa CPF/CNPJ ou nome já cadastrado. Devolve o id, para usar em fornecedor_id nos produtos.',
    params: PARAMS_FORNECEDOR,
    executar: cadastrarFornecedor,
  },
  {
    nome: 'cadastrar_cliente',
    caminho: '/clientes',
    metodo: 'POST',
    descricao:
      'Cadastra um cliente. Recusa CPF/CNPJ ou nome já cadastrado. Devolve o id, para usar em cadastrar_conta_a_receber.',
    params: PARAMS_CLIENTE,
    executar: cadastrarCliente,
  },
  {
    nome: 'cadastrar_conta_a_receber',
    caminho: '/contas-receber',
    metodo: 'POST',
    descricao:
      'Lança uma conta a receber de um cliente já cadastrado, sem venda (ex.: serviço, fiado). Pode dividir em parcelas mensais. Entra como pendente; o recebimento é feito no painel, no caixa.',
    params: PARAMS_CONTA_RECEBER,
    executar: cadastrarContaReceber,
  },
  {
    nome: 'atualizar_produto',
    caminho: '/produtos/{id}',
    metodo: 'PATCH',
    descricao:
      'Altera só os campos enviados de um produto. Texto vazio apaga o campo. Para tirar de venda, envie ativo=false (não há exclusão). O estoque é alterado por movimentar_estoque.',
    params: PARAMS_ATUALIZAR,
    executar: atualizarProduto,
  },
  {
    nome: 'movimentar_estoque',
    caminho: '/movimentos-estoque',
    metodo: 'POST',
    descricao:
      'Atualiza o estoque de um produto: "entrada" soma, "saida" subtrai, "saldo" define a quantidade contada. Envie chave_idempotencia única para não lançar duas vezes se repetir o pedido.',
    params: PARAMS_ESTOQUE,
    executar: ajustarEstoque,
  },
  {
    nome: 'enviar_imagem',
    caminho: '/imagens',
    metodo: 'POST',
    descricao:
      'Salva uma imagem no sistema e devolve o link; com produto_id, já coloca no produto. Se a imagem está na internet, envie "url". Para um arquivo local, prefira o envio direto pela API REST (multipart) em vez de base64. JPG, PNG, WEBP ou GIF, até 4 MB.',
    params: PARAMS_IMAGEM,
    executar: enviarImagem,
  },
]
