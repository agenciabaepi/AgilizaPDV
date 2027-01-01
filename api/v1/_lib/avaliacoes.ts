/**
 * Escrita: avaliações que o cliente deixou em outro canal (marketplace, WhatsApp, balcão) e a loja
 * traz para a loja online. A origem é obrigatória e aparece na página do produto; a avaliação nunca
 * conta como "Compra verificada" (isso é só de quem comprou e avaliou pela própria loja).
 */
import { randomUUID } from 'node:crypto'
import { ApiErro, data, db, hojeIso, texto, todas, umDaEmpresa, type Linha, type Params } from './base'
import type { ParamDef } from './recursos'

export const ORIGENS_AVALIACAO = ['mercado_livre', 'shopee', 'whatsapp', 'instagram', 'google', 'loja_fisica', 'outro']

const s = (descricao: string, extra: Partial<ParamDef> = {}): ParamDef => ({ tipo: 'string', descricao, ...extra })

export const PARAMS_AVALIACAO: Record<string, ParamDef> = {
  produto_id: s('Produto avaliado (id de listar_produtos). Variação conta para o produto principal.', { obrigatorio: true }),
  cliente_nome: s('Nome de quem avaliou.', { obrigatorio: true }),
  nota: { tipo: 'integer', descricao: 'Nota dada pelo cliente, de 1 a 5.', obrigatorio: true },
  origem: s('Onde o cliente deixou a avaliação.', { obrigatorio: true, valores: ORIGENS_AVALIACAO }),
  comentario: s('Texto do cliente, como foi escrito.'),
  data: s('Quando o cliente avaliou (AAAA-MM-DD). Padrão: hoje.'),
  fotos: s('Endereços https das fotos enviadas pelo cliente, separados por espaço (até 5).'),
  video: s('Endereço https do vídeo enviado pelo cliente.'),
  chave_idempotencia: s('Valor único do pedido; repetir com o mesmo valor não executa de novo.'),
}

const normalizar = (v: unknown) =>
  String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR')
const invalido = (msg: string) => new ApiErro(400, 'parametro_invalido', msg)

function enderecos(p: Params, nome: string, max: number): string[] {
  const lista = (texto(p, nome) ?? '').split(/\s+/).filter(Boolean)
  if (lista.length > max) throw invalido(`"${nome}" aceita no máximo ${max}.`)
  for (const url of lista) {
    if (!/^https:\/\/[^\s"<>]+$/i.test(url)) throw invalido(`"${nome}" deve ter endereços https.`)
  }
  return lista
}

export async function adicionarAvaliacao(empresaId: string, p: Params) {
  const nota = Number(texto(p, 'nota'))
  if (!Number.isInteger(nota) || nota < 1 || nota > 5) throw invalido('"nota" deve ser de 1 a 5.')
  const nome = String(texto(p, 'cliente_nome')).slice(0, 80)
  const comentario = texto(p, 'comentario')?.slice(0, 2000) ?? null
  const dia = data(p, 'data')
  if (dia && (dia > hojeIso() || dia < '2000-01-01')) throw invalido('"data" não pode ser no futuro.')
  const midias = [
    ...enderecos(p, 'fotos', 5).map((url) => ({ tipo: 'image', url })),
    ...enderecos(p, 'video', 1).map((url) => ({ tipo: 'video', url })),
  ]

  const produto = await umDaEmpresa('produtos', 'id, nome, produto_pai_id', String(texto(p, 'produto_id')), empresaId, 'Produto')
  const produtoId = String(produto.produto_pai_id || produto.id)

  const { linhas } = await todas(() =>
    db().from('loja_online_avaliacoes').select('id, cliente_nome, nota, comentario')
      .eq('empresa_id', empresaId).eq('produto_id', produtoId).order('id')
  )
  const repetida = linhas.find(
    (r: Linha) => normalizar(r.cliente_nome) === normalizar(nome) && Number(r.nota) === nota && normalizar(r.comentario) === normalizar(comentario)
  )
  if (repetida) throw new ApiErro(409, 'avaliacao_repetida', `Esta avaliação já está no produto (id ${repetida.id}).`)

  const linha = {
    id: randomUUID(), empresa_id: empresaId, produto_id: produtoId, cliente_id: null, pedido_id: null,
    cliente_nome: nome, nota, comentario, midias_json: midias.length ? JSON.stringify(midias) : null,
    origem: String(texto(p, 'origem')).toLowerCase(),
    // Meio-dia de Brasília: a data não "volta um dia" em nenhuma tela.
    created_at: dia ? `${dia}T12:00:00-03:00` : new Date().toISOString(),
  }
  const { error } = await db().from('loja_online_avaliacoes').insert(linha)
  if (error) {
    // 42703 / PGRST204 = coluna origem ausente: o SQL desta versão não rodou.
    if (['42703', 'PGRST204'].includes(String(error.code))) {
      throw new ApiErro(503, 'api_nao_instalada', 'Falta rodar no banco web/sql/supabase-api-avaliacoes-origem.sql.')
    }
    throw error
  }
  const { empresa_id: _, cliente_id: __, midias_json: ___, ...dados } = linha
  return { ok: true, dados: { ...dados, midias } }
}
