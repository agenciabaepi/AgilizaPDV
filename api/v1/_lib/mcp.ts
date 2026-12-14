/**
 * Servidor MCP (Model Context Protocol) sem estado, sobre HTTP: POST com JSON-RPC, resposta em JSON.
 * É o que permite uma IA (Claude, Cursor etc.) usar as consultas como ferramentas.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { ApiErro, type Params } from './base'
import type { Contexto } from './chave'
import { executar } from './executar'
import { RECURSOS } from './recursos'

const VERSOES = ['2025-06-18', '2025-03-26', '2024-11-05']

const INSTRUCOES =
  'Dados de uma loja no AgilizaPDV: vendas, produtos, estoque, contas a pagar e a receber, clientes e fornecedores. ' +
  'Valores em reais; datas no horário de Brasília. Para visão geral use resumo_do_negocio. ' +
  'Nas listas, confira paginacao.total_paginas antes de concluir algo sobre o conjunto, e prefira os "totais" já calculados. ' +
  'Ao cadastrar ou alterar: procure o produto antes, use as categorias e marcas existentes, não invente preço, custo ou quantidade — pergunte.'

function ferramentas(ctx: Contexto) {
  return RECURSOS.filter((r) => ctx.escrita || !r.metodo).map((r) => ({
    name: r.nome,
    description: r.descricao,
    inputSchema: {
      type: 'object',
      properties: Object.fromEntries(
        Object.entries(r.params ?? {}).map(([nome, d]) => [
          nome,
          { type: d.tipo, description: d.descricao, ...(d.valores ? { enum: d.valores } : {}) },
        ])
      ),
      required: Object.entries(r.params ?? {}).filter(([, d]) => d.obrigatorio).map(([nome]) => nome),
      additionalProperties: false,
    },
    annotations: r.metodo ? { readOnlyHint: false, destructiveHint: r.metodo === 'PATCH' || r.nome === 'movimentar_estoque' || r.nome === 'enviar_imagem' } : { readOnlyHint: true },
  }))
}

type Pedido = { jsonrpc?: string; id?: string | number | null; method?: string; params?: any }

async function responder(pedido: Pedido, ctx: Contexto): Promise<object | null> {
  if (pedido?.id === undefined || pedido.id === null) return null // notificação: sem resposta
  const base = { jsonrpc: '2.0', id: pedido.id }
  const ok = (result: unknown) => ({ ...base, result })
  const falha = (code: number, message: string) => ({ ...base, error: { code, message } })

  switch (pedido.method) {
    case 'initialize': {
      const pedida = String(pedido.params?.protocolVersion ?? '')
      return ok({
        protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'agiliza-pdv', version: '1.0.0' },
        instructions: INSTRUCOES,
      })
    }
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({ tools: ferramentas(ctx) })
    case 'tools/call': {
      const recurso = RECURSOS.find((r) => r.nome === pedido.params?.name)
      if (!recurso) return falha(-32602, 'Ferramenta desconhecida.')
      try {
        const resultado = await executar(recurso, ctx, (pedido.params?.arguments ?? {}) as Params)
        return ok({ content: [{ type: 'text', text: JSON.stringify(resultado) }] })
      } catch (e) {
        if (!(e instanceof ApiErro)) console.error('[api-mcp]', recurso.nome, e)
        const msg = e instanceof ApiErro ? e.message : 'Erro interno.'
        return ok({ content: [{ type: 'text', text: msg }], isError: true })
      }
    }
    default:
      return falha(-32601, 'Método não suportado.')
  }
}

export async function atenderMcp(req: VercelRequest, res: VercelResponse, ctx: Contexto) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'O endpoint MCP aceita apenas POST.' })
    return
  }
  let corpo: unknown
  try {
    corpo = typeof req.body === 'string' ? JSON.parse(req.body) : req.body
  } catch {
    res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido.' } })
    return
  }
  const lote = Array.isArray(corpo)
  const pedidos = (lote ? corpo : [corpo]) as Pedido[]
  if (pedidos.length > 10) {
    res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Lote grande demais.' } })
    return
  }
  const respostas: object[] = []
  for (const p of pedidos) {
    const r = await responder(p, ctx)
    if (r) respostas.push(r)
  }
  if (!respostas.length) {
    res.status(202).end()
    return
  }
  res.status(200).json(lote ? respostas : respostas[0])
}
