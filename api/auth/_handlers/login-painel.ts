import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseAdmin } from '../../assinaturas/_lib/supabase'
import { assinarToken, jwtConfigurado } from '../_lib/jwt'
import { verificarSenha } from '../_lib/senha'

const COLUNAS = 'id, empresa_id, nome, login, email, role, modulos_json, created_at, senha_hash'

/**
 * POST { email, senha } → { usuario, token, expiresAt }.
 * Mesma regra do login que era feito no navegador: e-mail ou login, sem diferenciar maiúsculas,
 * e vale o primeiro cadastro cuja senha confere.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Método não permitido.' })
    return
  }
  if (!jwtConfigurado()) {
    // Fase 1 de transição: o painel cai no login antigo enquanto o segredo não estiver na Vercel.
    res.status(503).json({ ok: false, error: 'Login no servidor ainda não configurado.', codigo: 'sem_segredo' })
    return
  }

  const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) as { email?: string; senha?: string }
  const email = String(body?.email ?? '').trim().toLowerCase()
  const senha = String(body?.senha ?? '')
  if (!email) {
    res.status(400).json({ ok: false, error: 'Informe o e-mail.' })
    return
  }

  const supabase = getSupabaseAdmin()
  let { data: rows, error } = await supabase.from('usuarios').select(COLUNAS).ilike('email', email)
  if (error && !/email/i.test(error.message)) throw error
  if (!rows?.length) {
    ;({ data: rows, error } = await supabase.from('usuarios').select(COLUNAS).ilike('login', email))
    if (error) throw error
  }
  const candidatos = (rows ?? []).filter((r) => {
    const e = String(r.email ?? '').trim().toLowerCase()
    const l = String(r.login ?? '').trim().toLowerCase()
    return e === email || l === email
  })
  if (candidatos.length === 0) {
    res.status(401).json({ ok: false, error: 'E-mail não encontrado.' })
    return
  }
  const row = candidatos.find((r) => verificarSenha(senha, r.senha_hash as string | null))
  if (!row) {
    res.status(401).json({ ok: false, error: 'Senha inválida.' })
    return
  }

  const { senha_hash: _omit, ...usuario } = row
  const { token, expiresAt } = assinarToken({
    sub: String(row.id),
    empresa_id: String(row.empresa_id),
    app_role: String(row.role ?? ''),
    conta: 'painel',
  })
  res.status(200).json({ ok: true, usuario, token, expiresAt })
}
