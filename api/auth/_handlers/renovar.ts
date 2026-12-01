import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseAdmin } from '../../assinaturas/_lib/supabase'
import { assinarToken, jwtConfigurado, verificarToken } from '../_lib/jwt'

/** Aceita token vencido há até 30 dias: o painel fica aberto por dias sem pedir login de novo. */
const TOLERANCIA_SEGUNDOS = 30 * 24 * 60 * 60

/** POST com `Authorization: Bearer <token>` → token novo, se o usuário ainda existir. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Método não permitido.' })
    return
  }
  if (!jwtConfigurado()) {
    res.status(503).json({ ok: false, error: 'Login no servidor ainda não configurado.', codigo: 'sem_segredo' })
    return
  }
  const auth = String(req.headers.authorization ?? '')
  const claims = verificarToken(auth.replace(/^Bearer\s+/i, ''), { aceitarExpiradoAte: TOLERANCIA_SEGUNDOS })
  if (!claims || claims.conta !== 'painel') {
    res.status(401).json({ ok: false, error: 'Sessão inválida. Entre novamente.' })
    return
  }

  const { data: usuario, error } = await getSupabaseAdmin()
    .from('usuarios')
    .select('id, empresa_id, role')
    .eq('id', claims.sub)
    .maybeSingle()
  if (error) throw error
  if (!usuario) {
    res.status(401).json({ ok: false, error: 'Usuário não existe mais. Entre novamente.' })
    return
  }

  const novo = assinarToken({
    sub: String(usuario.id),
    empresa_id: String(usuario.empresa_id),
    app_role: String(usuario.role ?? ''),
    conta: 'painel',
  })
  res.status(200).json({ ok: true, ...novo })
}
