import type { VercelRequest, VercelResponse } from '@vercel/node'
import { requireSaasAdmin } from '../_lib/auth'
import { carregarPainel } from '../_lib/carregar-painel'
import { formatSupabaseError } from '../../assinaturas/_lib/config'

/** Painel completo: empresas (cadastro mais recente primeiro), totais, financeiro e alertas. Os filtros ficam na tela. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Método não permitido.' })
    return
  }

  if (!requireSaasAdmin(req)) {
    res.status(401).json({ ok: false, error: 'Token de administrador SaaS inválido.' })
    return
  }

  try {
    res.status(200).json({ ok: true, ...(await carregarPainel()) })
  } catch (err) {
    const msg = String((err as { message?: string })?.message ?? err)
    const hint = msg.includes('saas_empresa_resumo') ? ' Execute sql/supabase-saas-resumo.sql no Supabase.' : ''
    res.status(500).json({ ok: false, error: formatSupabaseError(`${msg}${hint}`) })
  }
}
