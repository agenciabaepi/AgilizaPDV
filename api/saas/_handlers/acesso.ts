import type { VercelRequest, VercelResponse } from '@vercel/node'
import { jwtConfigurado, verificarToken } from '../../auth/_lib/jwt'
import { parseSession } from '../../assinaturas/_lib/auth'
import { getSupabaseAdmin } from '../../assinaturas/_lib/supabase'

/** O painel da loja avisa que está em uso. Só registra o horário: nunca bloqueia nem devolve erro que a loja veja. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Método não permitido.' })
    return
  }

  const bearer = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
  const claims = bearer && jwtConfigurado() ? verificarToken(bearer) : null
  const sessao = parseSession(req)
  const quem =
    claims?.conta === 'painel'
      ? { id: claims.sub, empresa: claims.empresa_id }
      : sessao && !sessao.suporte
        ? { id: sessao.id, empresa: sessao.empresa_id }
        : null
  if (!quem) {
    res.status(401).json({ ok: false })
    return
  }

  const supabase = getSupabaseAdmin()
  const { data: usuario } = await supabase.from('usuarios').select('empresa_id').eq('id', quem.id).maybeSingle()
  if (usuario?.empresa_id !== quem.empresa) {
    res.status(401).json({ ok: false })
    return
  }
  // primeiro_acesso_em fica de fora: o valor padrão só vale na criação da linha.
  const { error } = await supabase
    .from('empresa_acessos')
    .upsert(
      { empresa_id: quem.empresa, usuario_id: quem.id, ultimo_acesso_em: new Date().toISOString() },
      { onConflict: 'empresa_id' }
    )
  res.status(200).json({ ok: !error })
}
