import type { VercelRequest, VercelResponse } from '@vercel/node'
import { ApiErro } from './_lib/base'
import { autenticar } from './_lib/chave'
import { executar } from './_lib/executar'
import { gerenciarChaves } from './_lib/gerenciar'
import { atenderMcp } from './_lib/mcp'
import { openapi } from './_lib/openapi'
import { RECURSOS } from './_lib/recursos'

/**
 * API de integração do AgilizaPDV (docs/api.md). Uma única função na Vercel:
 * /api/v1/<recurso>[/<id>] (o id chega como query, via rewrite no vercel.json), /api/v1/mcp e /api/v1/openapi.json.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    const { route: rota, ...query } = req.query as Record<string, string | string[]>
    const route = String((Array.isArray(rota) ? rota[0] : rota) ?? '')

    if (route === 'openapi.json') {
      const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost')
      const proto = String(req.headers['x-forwarded-proto'] ?? 'https')
      res.status(200).json(openapi(`${proto}://${host}`))
      return
    }
    if (route === 'chaves') return await gerenciarChaves(req, res)

    const empresaId = await autenticar(req.headers)
    if (route === 'mcp') return await atenderMcp(req, res, empresaId)

    if (req.method !== 'GET') throw new ApiErro(405, 'metodo', 'A API é somente leitura: use GET.')
    const caminho = query.id !== undefined ? `/${route}/{id}` : `/${route}`
    const recurso = RECURSOS.find((r) => r.caminho === caminho)
    if (!recurso) throw new ApiErro(404, 'rota_inexistente', 'Rota não encontrada. Veja /api/v1/openapi.json.')
    res.status(200).json(await executar(recurso, empresaId, query))
  } catch (e) {
    if (e instanceof ApiErro) {
      if (e.status === 429) res.setHeader('Retry-After', '60')
      res.status(e.status).json({ ok: false, codigo: e.codigo, error: e.message })
      return
    }
    console.error('[api-v1]', e)
    res.status(500).json({ ok: false, codigo: 'erro_interno', error: 'Erro interno.' })
  }
}
