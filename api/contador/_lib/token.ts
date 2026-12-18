import { createHmac, pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Token do contador: NÃO é o JWT do Supabase. Usa uma chave derivada (outro "domínio" de assinatura),
 * então o PostgREST/Storage recusam este token e ele só abre as rotas /api/contador.
 */
export const TTL_SEGUNDOS = 8 * 60 * 60

export type ClaimsContador = { sub: string; empresa_id: string; exp: number }

const b64url = (b: Buffer | string) =>
  Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')

function chave(): Buffer {
  const s = process.env.SUPABASE_JWT_SECRET?.trim()
  if (!s) throw new Error('SUPABASE_JWT_SECRET não configurado.')
  return createHmac('sha256', s).update('agiliza-contador-v1').digest()
}

export const tokenConfigurado = () => !!process.env.SUPABASE_JWT_SECRET?.trim()

export function assinarContador(sub: string, empresaId: string): { token: string; expiresAt: number } {
  const exp = Math.floor(Date.now() / 1000) + TTL_SEGUNDOS
  const payload = b64url(JSON.stringify({ k: 'contador', sub, empresa_id: empresaId, exp }))
  const sig = b64url(createHmac('sha256', chave()).update(payload).digest())
  return { token: `${payload}.${sig}`, expiresAt: exp * 1000 }
}

export function verificarContador(token: string): ClaimsContador | null {
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return null
  const esperado = b64url(createHmac('sha256', chave()).update(payload).digest())
  if (esperado.length !== sig.length || !timingSafeEqual(Buffer.from(esperado), Buffer.from(sig))) return null
  try {
    const c = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))
    if (c.k !== 'contador' || typeof c.exp !== 'number' || Date.now() / 1000 > c.exp) return null
    return { sub: String(c.sub), empresa_id: String(c.empresa_id), exp: c.exp }
  } catch {
    return null
  }
}

/** Mesmo formato dos usuários do painel: `${salt b64}:${hash b64}` (PBKDF2-SHA256, 100k, 64 bytes). */
export function gerarHashSenha(senha: string): string {
  const salt = randomBytes(16)
  return `${salt.toString('base64')}:${pbkdf2Sync(senha, salt, 100000, 64, 'sha256').toString('base64')}`
}
