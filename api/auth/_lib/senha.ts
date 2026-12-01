import { pbkdf2Sync, timingSafeEqual } from 'node:crypto'

/** Mesmo formato de `backend/lib/senha.ts` e `web/src/lib/web-crypto.ts`: `${salt b64}:${hash b64}` (PBKDF2-SHA256, 100k, 64 bytes). */
export function verificarSenha(senha: string, armazenado: string | null | undefined): boolean {
  const [saltB64, hashB64] = String(armazenado ?? '').split(':')
  if (!saltB64 || !hashB64) return false
  const esperado = Buffer.from(hashB64, 'base64')
  const calculado = pbkdf2Sync(senha, Buffer.from(saltB64, 'base64'), 100000, 64, 'sha256')
  return esperado.length === calculado.length && timingSafeEqual(esperado, calculado)
}
