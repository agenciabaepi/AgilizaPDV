import type { VercelRequest } from '@vercel/node'
import { jwtConfigurado, verificarToken } from '../../auth/_lib/jwt'
import { getSupabaseAdmin } from './supabase'

export type SessionPayload = {
  id: string
  empresa_id: string
  role?: string
  suporte?: boolean
}

export function parseSession(req: VercelRequest): SessionPayload | null {
  const raw = req.headers['x-agiliza-session']
  if (!raw || typeof raw !== 'string') return null
  try {
    const json = Buffer.from(raw, 'base64').toString('utf8')
    const s = JSON.parse(json) as SessionPayload
    if (!s?.id || !s?.empresa_id) return null
    return s
  } catch {
    return null
  }
}

export function requireTenantSession(req: VercelRequest, empresaId: string): SessionPayload | string {
  const session = parseSession(req)
  if (!session) return 'Sessão inválida. Faça login novamente.'
  if (session.suporte) return 'Acesso de suporte não permitido neste endpoint.'
  if (session.empresa_id !== empresaId) return 'Empresa não autorizada para esta sessão.'
  return session
}

export function requireAdminSession(req: VercelRequest, empresaId: string): SessionPayload | string {
  const session = requireTenantSession(req, empresaId)
  if (typeof session === 'string') return session
  const role = (session.role ?? '').toLowerCase()
  if (role !== 'admin' && role !== 'gerente') {
    return 'Apenas administradores ou gerentes podem gerenciar a assinatura.'
  }
  return session
}

export type AdminVerificado = { id: string; nome: string; empresaId: string }

/**
 * Exige o token assinado do login (não o cabeçalho X-Agiliza-Session, que o navegador pode montar) e
 * confere usuário e perfil no banco. Usado onde há contrato e cobrança: aceite e cancelamento do anual.
 */
export async function requireAdminVerificado(req: VercelRequest, empresaId: string): Promise<AdminVerificado | string> {
  if (!jwtConfigurado()) return 'Login no servidor não configurado (SUPABASE_JWT_SECRET).'
  const claims = verificarToken(String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''))
  if (!claims || claims.conta !== 'painel') return 'Sua sessão expirou. Saia e entre novamente para continuar.'
  if (claims.empresa_id !== empresaId) return 'Empresa não autorizada para esta sessão.'
  const { data: usuario, error } = await getSupabaseAdmin()
    .from('usuarios')
    .select('id, nome, empresa_id, role')
    .eq('id', claims.sub)
    .maybeSingle()
  if (error) throw new Error(`Falha ao conferir o usuário: ${error.message}`)
  if (!usuario || usuario.empresa_id !== empresaId) return 'Usuário não encontrado nesta empresa.'
  if (!['admin', 'gerente'].includes(String(usuario.role ?? '').toLowerCase())) {
    return 'Apenas administradores ou gerentes podem gerenciar a assinatura.'
  }
  return { id: String(usuario.id), nome: String(usuario.nome ?? ''), empresaId }
}
