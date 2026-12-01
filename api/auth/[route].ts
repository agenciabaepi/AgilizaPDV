import type { VercelRequest, VercelResponse } from '@vercel/node'

type Handler = (req: VercelRequest, res: VercelResponse) => Promise<void> | void

/** Login no servidor (fase 1 do isolamento por empresa): a senha é conferida aqui e o token sai assinado. */
const LOADERS: Record<string, () => Promise<{ default: Handler }>> = {
  'login-painel': () => import('./_handlers/login-painel'),
  renovar: () => import('./_handlers/renovar'),
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const routeParam = req.query.route
  const route = (Array.isArray(routeParam) ? routeParam[0] : routeParam) ?? ''
  const load = LOADERS[route]
  if (!load) {
    res.status(404).json({ ok: false, error: 'Rota não encontrada.' })
    return
  }
  const mod = await load()
  return mod.default(req, res)
}
