import type { VercelRequest, VercelResponse } from '@vercel/node'
import { requireSaasAdmin } from '../_lib/auth'
import { getSupabaseAdmin } from '../../assinaturas/_lib/supabase'

/**
 * Dados para o administrador do SaaS abrir o painel como a loja vê (web/src/lib/visualizacao-loja.ts).
 * Não emite token de login: a aba lê com a chave pública e só consegue fazer consultas.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Método não permitido.' })
    return
  }
  if (!requireSaasAdmin(req)) {
    res.status(401).json({ ok: false, error: 'Sua sessão do painel SaaS expirou. Entre novamente.' })
    return
  }
  const { empresaId } = req.body ?? {}
  if (!empresaId) {
    res.status(400).json({ ok: false, error: 'empresaId é obrigatório.' })
    return
  }

  const supabase = getSupabaseAdmin()
  const [{ data: empresa }, { data: usuarios, error }] = await Promise.all([
    supabase.from('empresas').select('nome').eq('id', String(empresaId)).maybeSingle(),
    supabase
      .from('usuarios')
      .select('id, empresa_id, nome, login, email, role, modulos_json, created_at')
      .eq('empresa_id', String(empresaId))
      .eq('role', 'admin')
      .order('created_at', { ascending: true })
      .limit(1),
  ])
  if (error) {
    res.status(500).json({ ok: false, error: error.message })
    return
  }
  if (!empresa || !usuarios?.length) {
    res.status(404).json({ ok: false, error: 'Esta empresa não tem um usuário administrador para visualizar.' })
    return
  }
  res.status(200).json({ ok: true, empresa: empresa.nome, sessao: usuarios[0] })
}
