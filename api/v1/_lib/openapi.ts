import { RECURSOS } from './recursos'

/** Especificação OpenAPI 3.1 gerada do catálogo (para importar em ChatGPT Actions, n8n, Postman etc.). */
export function openapi(origem: string) {
  const paths: Record<string, unknown> = {}
  for (const r of RECURSOS) {
    paths[r.caminho] = {
      get: {
        operationId: r.nome,
        summary: r.descricao.slice(0, 120),
        description: r.descricao,
        parameters: Object.entries(r.params ?? {}).map(([nome, d]) => ({
          name: nome,
          in: r.caminho.includes(`{${nome}}`) ? 'path' : 'query',
          required: r.caminho.includes(`{${nome}}`),
          description: d.descricao,
          schema: { type: d.tipo, ...(d.valores ? { enum: d.valores } : {}) },
        })),
        responses: {
          200: { description: 'OK', content: { 'application/json': { schema: { type: 'object' } } } },
          401: { description: 'Chave ausente, inválida ou revogada.' },
          429: { description: 'Limite de requisições excedido.' },
        },
      },
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'API AgilizaPDV',
      version: '1.0.0',
      description: 'Consulta de vendas, produtos, estoque e financeiro da loja. Somente leitura.',
    },
    servers: [{ url: `${origem}/api/v1` }],
    security: [{ chave: [] }],
    components: { securitySchemes: { chave: { type: 'http', scheme: 'bearer' } } },
    paths,
  }
}
