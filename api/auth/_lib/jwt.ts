import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Token aceito pelo Supabase (PostgREST, Storage, Realtime): JWT HS256 assinado com o
 * "Legacy JWT Secret" do projeto (Settings → JWT Keys), em SUPABASE_JWT_SECRET.
 * Claims: role `authenticated`, `sub` = usuário, `empresa_id` e `app_role` para as regras de RLS das próximas fases.
 */
export const TOKEN_TTL_SEGUNDOS = 12 * 60 * 60

export type TokenClaims = {
  sub: string
  empresa_id: string
  app_role: string
  /** Tipo de conta: painel (usuário da empresa), loja (cliente), parceiro (UGC). */
  conta: 'painel' | 'loja' | 'parceiro'
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function segredo(): string {
  const s = process.env.SUPABASE_JWT_SECRET?.trim()
  if (!s) throw new Error('SUPABASE_JWT_SECRET não configurado.')
  return s
}

export function jwtConfigurado(): boolean {
  return !!process.env.SUPABASE_JWT_SECRET?.trim()
}

export function assinarToken(claims: TokenClaims, ttlSegundos = TOKEN_TTL_SEGUNDOS): { token: string; expiresAt: number } {
  const agora = Math.floor(Date.now() / 1000)
  const exp = agora + ttlSegundos
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = b64url(
    JSON.stringify({ ...claims, role: 'authenticated', aud: 'authenticated', iss: 'agiliza-pdv', iat: agora, exp })
  )
  const assinatura = b64url(createHmac('sha256', segredo()).update(`${header}.${payload}`).digest())
  return { token: `${header}.${payload}.${assinatura}`, expiresAt: exp * 1000 }
}

/** Valida assinatura e validade; devolve as claims ou null. */
export function verificarToken(token: string, opts?: { aceitarExpiradoAte?: number }): (TokenClaims & { exp: number }) | null {
  const partes = token.split('.')
  if (partes.length !== 3) return null
  const [h, p, a] = partes
  const esperado = b64url(createHmac('sha256', segredo()).update(`${h}.${p}`).digest())
  const ok = esperado.length === a.length && timingSafeEqual(Buffer.from(esperado), Buffer.from(a))
  if (!ok) return null
  try {
    const claims = JSON.parse(Buffer.from(p.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))
    if (claims.iss !== 'agiliza-pdv' || claims.role !== 'authenticated') return null
    const agora = Math.floor(Date.now() / 1000)
    const limite = claims.exp + Math.max(0, opts?.aceitarExpiradoAte ?? 0)
    if (typeof claims.exp !== 'number' || agora > limite) return null
    return claims
  } catch {
    return null
  }
}
