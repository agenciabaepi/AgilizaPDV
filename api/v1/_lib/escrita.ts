/**
 * Escrita: cadastro/alteração de produtos e movimentação de estoque.
 * Mesmas regras do painel (web/src/pages/ProdutoCadastro.tsx e web-electron-api.ts).
 */
import { randomUUID } from 'node:crypto'
import { ApiErro, arred, booleano, db, num, texto, todas, umDaEmpresa, type Linha, type Params } from './base'
import { PRODUTO_COLS, mapProdutos } from './produto'
import type { ParamDef } from './recursos'

const s = (descricao: string, extra: Partial<ParamDef> = {}): ParamDef => ({ tipo: 'string', descricao, ...extra })
const n = (descricao: string, extra: Partial<ParamDef> = {}): ParamDef => ({ tipo: 'number', descricao, ...extra })
const b = (descricao: string): ParamDef => ({ tipo: 'boolean', descricao })

const IDEMPOTENCIA = { chave_idempotencia: s('Valor único do pedido; repetir com o mesmo valor não executa de novo.') }

const CAMPOS_PRODUTO: Record<string, ParamDef> = {
  nome: s('Nome do produto.'),
  preco: n('Preço de venda em reais.'),
  custo: n('Custo em reais.'),
  markup: n('Margem sobre o custo, em %. Usada se "preco" não for enviado.'),
  sku: s('SKU.'),
  codigo_barras: s('Código de barras (GTIN/EAN).'),
  unidade: s('Unidade, ex.: UN, KG, CX (padrão UN).'),
  descricao: s('Descrição.'),
  categoria: s('Nome da categoria (criada se não existir).'),
  categoria_id: s('Id de categoria existente.'),
  marca: s('Nome da marca (criada se não existir).'),
  marca_id: s('Id de marca existente.'),
  fornecedor_id: s('Id de fornecedor existente.'),
  ncm: s('NCM, 8 dígitos.'),
  cfop: s('CFOP, 4 dígitos.'),
  imagem_url: s('Link https de uma imagem do produto.'),
  controla_estoque: b('Padrão true.'),
  estoque_minimo: n('Quantidade mínima para alerta.'),
  loja_online: b('Mostrar na loja online (padrão false).'),
  ativo: b('Padrão true.'),
}

export const PARAMS_CRIAR: Record<string, ParamDef> = {
  ...CAMPOS_PRODUTO,
  nome: { ...CAMPOS_PRODUTO.nome, obrigatorio: true },
  estoque_inicial: n('Quantidade em estoque no cadastro.'),
  ...IDEMPOTENCIA,
}
export const PARAMS_ATUALIZAR: Record<string, ParamDef> = {
  id: s('Id do produto.', { obrigatorio: true }),
  ...CAMPOS_PRODUTO,
  ...IDEMPOTENCIA,
}
export const PARAMS_ESTOQUE: Record<string, ParamDef> = {
  produto_id: s('Id do produto (ou da variação).', { obrigatorio: true }),
  operacao: s('entrada soma, saida subtrai, saldo define a quantidade contada.', { obrigatorio: true, valores: ['entrada', 'saida', 'saldo'] }),
  quantidade: n('Quantidade (zero só em "saldo").', { obrigatorio: true }),
  custo_unitario: n('Custo por unidade na entrada (só registra na movimentação).'),
  ...IDEMPOTENCIA,
}

const enviado = (p: Params, nome: string) => Object.prototype.hasOwnProperty.call(p, nome)

/** Número não negativo; aceita vírgula decimal. */
function numero(p: Params, nome: string): number | undefined {
  const t = texto(p, nome)
  if (t === undefined) return undefined
  const v = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
  if (!Number.isFinite(v) || v < 0 || v > 1e9) throw new ApiErro(400, 'parametro_invalido', `"${nome}" deve ser um número positivo.`)
  return v
}

const escaparIlike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`)

async function recusarRepetido(empresaId: string, coluna: string, valor: string, ignorarId?: string) {
  let q = db().from('produtos').select('id, nome').eq('empresa_id', empresaId).ilike(coluna, escaparIlike(valor))
  if (ignorarId) q = q.neq('id', ignorarId)
  if (coluna === 'nome') q = q.eq('ativo', 1)
  const { data, error } = await q.limit(1)
  if (error) throw error
  if (data?.length) {
    const rotulo = coluna === 'codigo_barras' ? 'código de barras' : coluna === 'sku' ? 'SKU' : 'nome'
    throw new ApiErro(409, 'produto_repetido', `Já existe um produto com este ${rotulo}: "${data[0].nome}" (id ${data[0].id}).`)
  }
}

/** Categoria ou marca pelo id (conferido) ou pelo nome (criada se não existir). */
async function vinculo(
  empresaId: string, p: Params, tabela: 'categorias' | 'marcas', campo: 'categoria' | 'marca', criados: string[]
): Promise<string | null | undefined> {
  const id = texto(p, `${campo}_id`)
  if (id) return (await umDaEmpresa(tabela, 'id', id, empresaId, campo === 'marca' ? 'Marca' : 'Categoria')).id
  if (!enviado(p, campo) && !enviado(p, `${campo}_id`)) return undefined
  const nome = texto(p, campo)
  if (!nome) return null
  const { linhas } = await todas(() => db().from(tabela).select('id, nome').eq('empresa_id', empresaId).order('id'))
  const iguais = linhas.filter((r) => String(r.nome).trim().toLowerCase() === nome.toLowerCase())
  if (iguais.length > 1) {
    throw new ApiErro(409, 'nome_ambiguo', `Há mais de uma ${campo} chamada "${nome}". Envie ${campo}_id.`)
  }
  if (iguais.length === 1) return iguais[0].id
  const novo = randomUUID()
  const { error } = await db().from(tabela).insert({
    id: novo, empresa_id: empresaId, nome, ativo: 1, created_at: new Date().toISOString(),
    ...(tabela === 'categorias' ? { nivel: 1, ordem: 0 } : { updated_at: new Date().toISOString() }),
  })
  if (error) throw error
  criados.push(`${campo} "${nome}"`)
  return novo
}

/** Converte os campos de texto/flags enviados em colunas da tabela. */
async function colunas(empresaId: string, p: Params, criados: string[]): Promise<Linha> {
  const c: Linha = {}
  const maiusculas = (campo: string) => texto(p, campo)?.toLocaleUpperCase('pt-BR') ?? null
  if (enviado(p, 'nome')) {
    const nome = maiusculas('nome')
    if (!nome) throw new ApiErro(400, 'parametro_invalido', '"nome" não pode ficar vazio.')
    c.nome = nome
  }
  for (const campo of ['sku', 'codigo_barras', 'cfop']) if (enviado(p, campo)) c[campo] = maiusculas(campo)
  for (const campo of ['descricao', 'ncm']) if (enviado(p, campo)) c[campo] = texto(p, campo) ?? null
  if (enviado(p, 'unidade')) c.unidade = maiusculas('unidade') ?? 'UN'
  if (enviado(p, 'imagem_url')) {
    const url = texto(p, 'imagem_url') ?? null
    if (url && !/^https:\/\/\S+$/i.test(url)) throw new ApiErro(400, 'parametro_invalido', '"imagem_url" deve ser um link https.')
    c.imagem = url
  }
  if (enviado(p, 'fornecedor_id')) {
    const f = texto(p, 'fornecedor_id')
    c.fornecedor_id = f ? (await umDaEmpresa('fornecedores', 'id', f, empresaId, 'Fornecedor')).id : null
  }
  for (const campo of ['controla_estoque', 'loja_online', 'ativo']) {
    const v = booleano(p, campo)
    if (v !== undefined) c[campo] = v ? 1 : 0
  }
  const minimo = numero(p, 'estoque_minimo')
  if (minimo !== undefined) c.estoque_minimo = minimo
  // Por último: podem criar registros, então só depois das validações acima.
  const categoria = await vinculo(empresaId, p, 'categorias', 'categoria', criados)
  if (categoria !== undefined) c.categoria_id = categoria
  const marca = await vinculo(empresaId, p, 'marcas', 'marca', criados)
  if (marca !== undefined) c.marca_id = marca
  return c
}

/** Preço, custo e margem coerentes entre si, como no cadastro do painel. */
function precos(p: Params, atual: { preco: number; custo: number; markup: number }) {
  const preco = numero(p, 'preco')
  const custo = numero(p, 'custo') ?? atual.custo
  const markup = numero(p, 'markup')
  if (preco === undefined && markup !== undefined) {
    if (custo <= 0) throw new ApiErro(400, 'parametro_invalido', 'Para calcular o preço pelo markup, informe o custo.')
    return { preco: arred(custo * (1 + markup / 100)), custo: arred(custo), markup }
  }
  const final = arred(preco ?? atual.preco)
  return { preco: final, custo: arred(custo), markup: custo > 0 ? arred((final / custo - 1) * 100) : (markup ?? atual.markup) }
}

async function historicoPreco(empresaId: string, produtoId: string, antes: Linha | null, depois: Linha) {
  const { error } = await db().from('produto_preco_historico').insert({
    id: randomUUID(), empresa_id: empresaId, produto_id: produtoId,
    preco_anterior: antes ? num(antes.preco) : null, preco_novo: depois.preco,
    custo_anterior: antes ? num(antes.custo) : null, custo_novo: depois.custo,
    markup_anterior: antes ? num(antes.markup) : null, markup_novo: depois.markup,
    origem: antes ? 'API' : 'CRIACAO', usuario_id: null, created_at: new Date().toISOString(),
  })
  if (error) console.warn('[api-v1] histórico de preço não registrado:', error.message)
}

/** Saldo = soma dos movimentos (mesma regra do PDV). */
async function saldo(empresaId: string, produtoId: string): Promise<number> {
  const { linhas } = await todas(() =>
    db().from('estoque_movimentos').select('tipo, quantidade').eq('empresa_id', empresaId).eq('produto_id', produtoId).order('id')
  )
  return linhas.reduce((acc, r) => {
    const q = num(r.quantidade)
    if (r.tipo === 'SAIDA') return acc - q
    return ['ENTRADA', 'DEVOLUCAO', 'AJUSTE'].includes(r.tipo) ? acc + q : acc
  }, 0)
}

/** Grava o movimento e atualiza estoque_atual. Depois do movimento gravado, nada mais lança erro. */
async function lancar(empresaId: string, produtoId: string, tipo: string, quantidade: number, custo?: number) {
  const { error } = await db().from('estoque_movimentos').insert({
    id: randomUUID(), empresa_id: empresaId, produto_id: produtoId, tipo, quantidade,
    custo_unitario: custo ?? null, usuario_id: null, created_at: new Date().toISOString(),
  })
  if (error) throw error
  try {
    const novo = await saldo(empresaId, produtoId)
    const { error: up } = await db().from('produtos').update({ estoque_atual: novo, updated_at: new Date().toISOString() })
      .eq('empresa_id', empresaId).eq('id', produtoId)
    if (up) throw up
  } catch (e) {
    console.error('[api-v1] movimento gravado, saldo do cadastro não atualizado', produtoId, e)
  }
}

async function resposta(empresaId: string, id: string, avisos: string[]) {
  const row = await umDaEmpresa('produtos', PRODUTO_COLS, id, empresaId, 'Produto')
  const [dados] = await mapProdutos([row], empresaId)
  return { ok: true, dados, ...(avisos.length ? { avisos } : {}) }
}

export async function criarProduto(empresaId: string, p: Params) {
  if (texto(p, 'preco') === undefined && !(texto(p, 'custo') && texto(p, 'markup'))) {
    throw new ApiErro(400, 'parametro_obrigatorio', 'Informe "preco" (ou "custo" e "markup").')
  }
  const valores = precos(p, { preco: 0, custo: 0, markup: 0 })
  const inicial = numero(p, 'estoque_inicial') ?? 0
  const controla = booleano(p, 'controla_estoque') ?? true
  if (inicial > 0 && !controla) throw new ApiErro(400, 'parametro_invalido', '"estoque_inicial" exige controla_estoque.')

  const nome = (texto(p, 'nome') ?? '').toLocaleUpperCase('pt-BR')
  await recusarRepetido(empresaId, 'nome', nome)
  for (const campo of ['codigo_barras', 'sku']) {
    const v = texto(p, campo)
    if (v) await recusarRepetido(empresaId, campo, v)
  }

  const criados: string[] = []
  const campos = await colunas(empresaId, p, criados)
  const { data: ultimo, error: cErr } = await db().from('produtos').select('codigo').eq('empresa_id', empresaId)
    .not('codigo', 'is', null).order('codigo', { ascending: false }).limit(1).maybeSingle()
  if (cErr) throw cErr

  const id = randomUUID()
  const agora = new Date().toISOString()
  const { error } = await db().from('produtos').insert({
    unidade: 'UN', controla_estoque: 1, estoque_minimo: 0, ativo: 1, loja_online: 0, loja_online_destaque: 0,
    cashback_ativo: 1, permitir_resgate_cashback_no_produto: 1,
    ...campos, ...valores,
    alerta_estoque_minimo: controla ? 1 : 0,
    id, empresa_id: empresaId, codigo: num(ultimo?.codigo) + 1, created_at: agora, updated_at: agora,
  })
  if (error) throw error
  await historicoPreco(empresaId, id, null, valores)

  const avisos = criados.map((c) => `Criada a ${c}.`)
  if (inicial > 0) {
    try {
      await lancar(empresaId, id, 'AJUSTE', inicial)
    } catch (e) {
      console.error('[api-v1] estoque inicial não lançado', id, e)
      avisos.push('Produto cadastrado, mas o estoque inicial NÃO foi lançado. Use movimentar_estoque.')
    }
  }
  return resposta(empresaId, id, avisos)
}

async function variacoesDe(empresaId: string, id: string): Promise<number> {
  const { count, error } = await db().from('produtos').select('id', { count: 'exact', head: true })
    .eq('empresa_id', empresaId).eq('produto_pai_id', id).eq('ativo', 1)
  if (error) throw error
  return count ?? 0
}

export async function atualizarProduto(empresaId: string, p: Params) {
  const id = texto(p, 'id') as string
  const antes = await umDaEmpresa('produtos', 'id, preco, custo, markup, codigo_barras, sku, controla_estoque', id, empresaId, 'Produto')
  if (!Object.keys(p).some((k) => k !== 'id' && k !== 'chave_idempotencia')) {
    throw new ApiErro(400, 'parametro_obrigatorio', 'Envie ao menos um campo para alterar.')
  }
  const mudouPreco = ['preco', 'custo', 'markup'].some((k) => texto(p, k) !== undefined)
  const valores = precos(p, { preco: num(antes.preco), custo: num(antes.custo), markup: num(antes.markup) })
  for (const campo of ['codigo_barras', 'sku']) {
    const v = texto(p, campo)
    if (v && v.toLowerCase() !== String(antes[campo] ?? '').toLowerCase()) await recusarRepetido(empresaId, campo, v, id)
  }

  const criados: string[] = []
  const campos = await colunas(empresaId, p, criados)
  if (campos.controla_estoque !== undefined) campos.alerta_estoque_minimo = campos.controla_estoque
  const { error } = await db().from('produtos')
    .update({ ...campos, ...(mudouPreco ? valores : {}), updated_at: new Date().toISOString() })
    .eq('empresa_id', empresaId).eq('id', id)
  if (error) throw error

  const avisos = criados.map((c) => `Criada a ${c}.`)
  if (mudouPreco) {
    const mudou = (['preco', 'custo', 'markup'] as const).some((k) => Math.abs(num(antes[k]) - valores[k]) > 0.00005)
    if (mudou) await historicoPreco(empresaId, id, antes, valores)
    if (await variacoesDe(empresaId, id)) avisos.push('Este produto tem variações: o preço delas não foi alterado.')
  }
  return resposta(empresaId, id, avisos)
}

export async function ajustarEstoque(empresaId: string, p: Params) {
  const id = texto(p, 'produto_id') as string
  const operacao = String(texto(p, 'operacao')).toLowerCase()
  const quantidade = numero(p, 'quantidade') as number
  const custo = numero(p, 'custo_unitario')
  if (quantidade === 0 && operacao !== 'saldo') throw new ApiErro(400, 'parametro_invalido', '"quantidade" deve ser maior que zero.')

  const produto = await umDaEmpresa('produtos', 'id, controla_estoque', id, empresaId, 'Produto')
  if (num(produto.controla_estoque) !== 1) {
    throw new ApiErro(409, 'sem_controle_de_estoque', 'Este produto não controla estoque.')
  }
  if (await variacoesDe(empresaId, id)) {
    throw new ApiErro(409, 'produto_com_variacoes', 'Este produto tem variações: lance o estoque em cada variação (veja detalhar_produto).')
  }

  const anterior = await saldo(empresaId, id)
  const delta = operacao === 'saldo' ? quantidade - anterior : operacao === 'saida' ? -quantidade : quantidade
  if (operacao === 'saida' && anterior + delta < -0.0005) {
    throw new ApiErro(409, 'estoque_insuficiente', `Saldo atual é ${anterior}; a saída deixaria o estoque negativo.`)
  }
  if (Math.abs(delta) > 0.0005) {
    if (operacao === 'saldo') await lancar(empresaId, id, 'AJUSTE', delta, custo)
    else await lancar(empresaId, id, operacao === 'entrada' ? 'ENTRADA' : 'SAIDA', quantidade, custo)
  }
  return { ...(await resposta(empresaId, id, [])), saldo_anterior: anterior }
}
