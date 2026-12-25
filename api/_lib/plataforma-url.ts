import type { VercelRequest } from '@vercel/node'
import { ehDominioPlataforma, PLATFORM_PRIMARY_DOMAIN } from './plataforma-dominios'

/**
 * URL pública do app sem depender da requisição: callbacks externos (ex.: `notification_url` do Mercado Pago)
 * e links em e-mails.
 * Não use `VERCEL_URL`: é a URL da deployment (*.vercel.app), protegida pela Vercel Authentication,
 * e o Mercado Pago recebe 302/401 — o webhook nunca chega e o pedido fica "aguardando pagamento".
 */
export function getAppBaseUrl(): string {
  const fromEnv = process.env.APP_URL?.trim() || process.env.VITE_APP_URL?.trim() || `https://${PLATFORM_PRIMARY_DOMAIN}`
  return fromEnv.replace(/\/+$/, '')
}

/**
 * Origem do painel de quem fez a requisição. Num domínio da plataforma vale o domínio atual, antes de APP_URL:
 * a sessão fica no localStorage de cada domínio, e voltar para outro deixaria a pessoa deslogada.
 */
export function getPublicAppOrigin(req?: VercelRequest): string {
  const forwardedHost = req?.headers['x-forwarded-host']
  const hostHeader = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost || req?.headers.host
  const host = typeof hostHeader === 'string' ? (hostHeader.split(',')[0]?.trim() ?? '') : ''
  if (ehDominioPlataforma(host)) return `https://${host.toLowerCase()}`

  const fromEnv = process.env.VITE_APP_URL?.trim() || process.env.APP_URL?.trim()
  if (fromEnv) return fromEnv.replace(/\/$/, '')

  if (host) {
    const protoHeader = req?.headers['x-forwarded-proto']
    const protoRaw = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader
    const proto = protoRaw || (host.includes('localhost') ? 'http' : 'https')
    return `${proto}://${host}`
  }

  return `https://${PLATFORM_PRIMARY_DOMAIN}`
}
