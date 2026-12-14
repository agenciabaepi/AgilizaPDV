import { RECURSOS, type ParamDef } from './recursos'

/** Especificação OpenAPI 3.1 gerada do catálogo (para importar em ChatGPT Actions, n8n, Postman etc.). */
export function openapi(origem: string) {
  const paths: Record<string, object> = {}
  for (const r of RECURSOS) {
    const todos = Object.entries(r.params ?? {})
    const esquema = (d: ParamDef) => ({ type: d.tipo, ...(d.valores ? { enum: d.valores } : {}) })
    const noCaminho = (nome: string) => r.caminho.includes(`{${nome}}`)
    const noCorpo = r.metodo ? todos.filter(([nome]) => !noCaminho(nome)) : []
    const operacao = {
      operationId: r.nome,
      summary: r.descricao.slice(0, 120),
      description: r.descricao,
      parameters: todos
        .filter(([nome]) => !r.metodo || noCaminho(nome))
        .map(([nome, d]) => ({
          name: nome,
          in: noCaminho(nome) ? 'path' : 'query',
          required: noCaminho(nome),
          description: d.descricao,
          schema: esquema(d),
        })),
      ...(r.metodo
        ? {
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: Object.fromEntries(noCorpo.map(([nome, d]) => [nome, { ...esquema(d), description: d.descricao }])),
                    required: noCorpo.filter(([, d]) => d.obrigatorio).map(([nome]) => nome),
                    additionalProperties: false,
                  },
                },
                ...(noCorpo.some(([nome]) => nome === 'arquivo_base64')
                  ? {
                      'multipart/form-data': {
                        schema: {
                          type: 'object',
                          properties: {
                            arquivo: { type: 'string', format: 'binary' },
                            ...Object.fromEntries(noCorpo.filter(([n]) => !['arquivo_base64', 'url'].includes(n)).map(([n, d]) => [n, esquema(d)])),
                          },
                        },
                      },
                    }
                  : {}),
              },
            },
          }
        : {}),
      responses: {
        [r.metodo === 'POST' ? 201 : 200]: { description: 'OK', content: { 'application/json': { schema: { type: 'object' } } } },
        401: { description: 'Chave ausente, inválida ou revogada.' },
        429: { description: 'Limite de requisições excedido.' },
      },
    }
    paths[r.caminho] = { ...paths[r.caminho], [(r.metodo ?? 'GET').toLowerCase()]: operacao }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'API AgilizaPDV',
      version: '1.0.0',
      description: 'Consulta de vendas, produtos, estoque e financeiro da loja. Alterações (produtos, estoque, categorias e fornecedores) exigem chave com permissão de escrita.',
    },
    servers: [{ url: `${origem}/api/v1` }],
    security: [{ chave: [] }],
    components: { securitySchemes: { chave: { type: 'http', scheme: 'bearer' } } },
    paths,
  }
}
