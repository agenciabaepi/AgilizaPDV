import { createHmac, timingSafeEqual } from 'node:crypto'
import { promises as dns } from 'node:dns'
import { raizDaPlataforma } from '../../_lib/plataforma-dominios'
import { getSupabaseAdmin } from './supabase'

export const LOJA_ONLINE_CNAME_TARGET = 'cname.vercel-dns.com'
export const LOJA_ONLINE_APEX_A_RECORD = '76.76.21.21'

export function normalizeLojaOnlineCustomDomain(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null
  let value = raw.trim().toLowerCase()
  value = value.replace(/^\s*https?:\/\//, '')
  value = value.replace(/\/.*$/, '')
  value = value.replace(/:\d+$/, '')
  value = value.replace(/\.$/, '')
  if (!value || value.includes(' ') || value.includes('@')) return null
  return value
}

export function lojaOnlineCustomDomainVariants(host: string): string[] {
  const normalized = normalizeLojaOnlineCustomDomain(host)
  if (!normalized) return []
  const variants = new Set([normalized])
  if (normalized.startsWith('www.')) variants.add(normalized.slice(4))
  else variants.add(`www.${normalized}`)
  return [...variants]
}

function vercelConfig() {
  const token = process.env.VERCEL_TOKEN?.trim() || process.env.VERCEL_API_TOKEN?.trim() || ''
  const projectId = process.env.VERCEL_PROJECT_ID?.trim() || ''
  const teamId = process.env.VERCEL_TEAM_ID?.trim() || process.env.VERCEL_ORG_ID?.trim() || ''
  return { token, projectId, teamId, enabled: Boolean(token && projectId) }
}

function vercelUrl(path: string, teamId: string): string {
  const qs = teamId ? `${path.includes('?') ? '&' : '?'}teamId=${encodeURIComponent(teamId)}` : ''
  return `https://api.vercel.com${path}${qs}`
}

async function vercelFetch(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const { token, teamId } = vercelConfig()
  const res = await fetch(vercelUrl(path, teamId), {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
  let data: Record<string, unknown> = {}
  try {
    data = (await res.json()) as Record<string, unknown>
  } catch {
    data = {}
  }
  return { ok: res.ok, status: res.status, data }
}

export async function addVercelProjectDomain(domain: string): Promise<{ ok: boolean; error?: string }> {
  if (raizDaPlataforma(domain)) return { ok: false, error: 'Este já é o domínio da plataforma.' }
  const { enabled, projectId } = vercelConfig()
  if (!enabled) return { ok: false, error: 'vercel_not_configured' }
  const result = await vercelFetch(`/v10/projects/${encodeURIComponent(projectId)}/domains`, {
    method: 'POST',
    body: JSON.stringify({ name: domain }),
  })
  if (result.ok || result.status === 409) return { ok: true }
  const error =
    typeof result.data.error === 'object' && result.data.error && 'message' in result.data.error
      ? String((result.data.error as { message?: string }).message ?? '')
      : typeof result.data.error === 'string'
        ? result.data.error
        : `Falha ao cadastrar o domínio (${result.status}).`
  return { ok: false, error }
}

export async function removeVercelProjectDomain(domain: string): Promise<void> {
  // Nunca remover do projeto um domínio da própria plataforma: derrubaria o sistema.
  if (raizDaPlataforma(domain)) return
  const { enabled, projectId } = vercelConfig()
  if (!enabled) return
  await vercelFetch(`/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(domain)}`, {
    method: 'DELETE',
  })
}

export async function getVercelDomainStatus(domain: string): Promise<{
  assigned: boolean
  verified: boolean
  misconfigured: boolean | null
}> {
  const { enabled, projectId } = vercelConfig()
  if (!enabled) return { assigned: false, verified: false, misconfigured: null }
  const project = await vercelFetch(
    `/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(domain)}`
  )
  const config = await vercelFetch(`/v6/domains/${encodeURIComponent(domain)}/config`)
  const verified = Boolean((project.data as { verified?: boolean }).verified)
  const misconfigured =
    typeof (config.data as { misconfigured?: boolean }).misconfigured === 'boolean'
      ? Boolean((config.data as { misconfigured?: boolean }).misconfigured)
      : null
  return {
    assigned: project.ok,
    verified,
    misconfigured,
  }
}

export async function inspectCustomDomainDns(domain: string): Promise<{
  cname: string[]
  a: string[]
  pointsToPlatform: boolean
}> {
  const host = normalizeLojaOnlineCustomDomain(domain)
  if (!host) return { cname: [], a: [], pointsToPlatform: false }
  const [cnameResult, aResult] = await Promise.allSettled([
    dns.resolveCname(host),
    dns.resolve4(host),
  ])
  const cname = cnameResult.status === 'fulfilled' ? cnameResult.value.map((v) => v.toLowerCase()) : []
  const a = aResult.status === 'fulfilled' ? aResult.value : []
  const pointsToPlatform =
    cname.some(
      (value) =>
        value === LOJA_ONLINE_CNAME_TARGET ||
        value.endsWith(`.${LOJA_ONLINE_CNAME_TARGET}`) ||
        raizDaPlataforma(value) !== null
    ) || a.includes(LOJA_ONLINE_APEX_A_RECORD)
  return { cname, a, pointsToPlatform }
}

export async function getEmpresaCustomDomain(empresaId: string): Promise<string | null> {
  const supabase = getSupabaseAdmin()
  const { data, error } = await supabase
    .from('empresas_config')
    .select('loja_online_dominio_custom')
    .eq('empresa_id', empresaId)
    .maybeSingle()
  if (error) throw error
  return normalizeLojaOnlineCustomDomain(
    (data as { loja_online_dominio_custom?: string | null } | null)?.loja_online_dominio_custom
  )
}

/** Outra empresa usa o domínio, com ou sem www? Em erro de consulta, lança: na dúvida, não se remove nada. */
export async function dominioUsadoPorOutraEmpresa(domain: string, empresaId: string): Promise<boolean> {
  const variantes = lojaOnlineCustomDomainVariants(domain)
  if (variantes.length === 0) return false
  const raiz = variantes.find((v) => !v.startsWith('www.')) ?? variantes[0]
  // Busca ampla e comparação normalizada: há cadastro antigo com maiúsculas, espaços ou https://.
  const { data, error } = await getSupabaseAdmin()
    .from('empresas_config')
    .select('loja_online_dominio_custom')
    .neq('empresa_id', empresaId)
    .ilike('loja_online_dominio_custom', `%${raiz}%`)
  if (error) throw new Error(`Falha ao conferir o domínio: ${error.message}`)
  return ((data ?? []) as { loja_online_dominio_custom: string | null }[]).some((linha) => {
    const usado = normalizeLojaOnlineCustomDomain(linha.loja_online_dominio_custom)
    return usado !== null && variantes.includes(usado)
  })
}

/*
 * Comprovante do domínio anterior: o painel grava o domínio novo direto no banco, então, na hora de remover o
 * antigo da Vercel, o banco já não diz de quem ele era. Antes de salvar, o servidor lê o domínio gravado e o
 * assina para a empresa; só esse comprovante autoriza a remoção.
 */
const COMPROVANTE_TTL_MS = 10 * 60 * 1000

function assinarComprovante(empresaId: string, domain: string, expiraEm: number): string {
  const segredo = process.env.SUPABASE_JWT_SECRET?.trim()
  if (!segredo) throw new Error('SUPABASE_JWT_SECRET não configurado.')
  return createHmac('sha256', segredo)
    .update(JSON.stringify(['loja-online-dominio-anterior', empresaId, domain, expiraEm]))
    .digest('base64url')
}

export function emitirComprovanteDominio(empresaId: string, domain: string): string {
  const expiraEm = Date.now() + COMPROVANTE_TTL_MS
  return `${Buffer.from(domain).toString('base64url')}.${expiraEm}.${assinarComprovante(empresaId, domain, expiraEm)}`
}

/** Domínio comprovado, ou null se o comprovante é inválido, venceu ou é de outra empresa. */
export function lerComprovanteDominio(empresaId: string, comprovante: unknown): string | null {
  if (typeof comprovante !== 'string') return null
  const [dominioB64, expira, assinatura, ...resto] = comprovante.split('.')
  if (!dominioB64 || !expira || !assinatura || resto.length > 0) return null
  const domain = Buffer.from(dominioB64, 'base64url').toString('utf8')
  const expiraEm = Number(expira)
  const recebida = Buffer.from(assinatura)
  const esperada = Buffer.from(assinarComprovante(empresaId, domain, expiraEm))
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return null
  return expiraEm > Date.now() ? domain : null
}

export function vercelProvisioningEnabled(): boolean {
  return vercelConfig().enabled
}
