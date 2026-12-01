import type { VercelRequest, VercelResponse } from '@vercel/node'
import { verificarToken } from '../../auth/_lib/jwt'
import { COLUNAS_SEGREDO, gravarSegredos, statusSegredos, type Segredos } from '../_lib/segredos'

/**
 * Tokens de integração da loja (Asaas, Mercado Pago, Melhor Envio, Meta).
 * GET  → { configurado: { coluna: boolean } } — nunca devolve os valores.
 * POST { coluna: "valor" | null } → grava (null apaga).
 * Exige o token do login no servidor (fase 1), de administrador e da própria empresa.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
  let claims: ReturnType<typeof verificarToken> = null
  try {
    claims = auth ? verificarToken(auth) : null
  } catch {
    claims = null
  }
  if (!claims || claims.conta !== 'painel') {
    res.status(401).json({ ok: false, error: 'Saia e entre novamente no painel para alterar os tokens.', codigo: 'sem_sessao' })
    return
  }
  if (claims.app_role !== 'admin') {
    res.status(403).json({ ok: false, error: 'Só administradores podem alterar os tokens da loja.' })
    return
  }
  const empresaId = claims.empresa_id

  if (req.method === 'GET') {
    res.status(200).json({ ok: true, configurado: await statusSegredos(empresaId) })
    return
  }
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Método não permitido.' })
    return
  }

  const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) as Record<string, unknown>
  const patch: Segredos = {}
  for (const c of COLUNAS_SEGREDO) {
    if (!(c in (body ?? {}))) continue
    const v = body[c]
    if (v !== null && typeof v !== 'string') {
      res.status(400).json({ ok: false, error: `Valor inválido para ${c}.` })
      return
    }
    patch[c] = v === null ? null : v.trim() || null
  }
  if (Object.keys(patch).length === 0) {
    res.status(400).json({ ok: false, error: 'Nenhum token informado.' })
    return
  }
  await gravarSegredos(empresaId, patch)
  res.status(200).json({ ok: true, configurado: await statusSegredos(empresaId) })
}
