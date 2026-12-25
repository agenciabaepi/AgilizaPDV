import { createClient } from '@supabase/supabase-js'
import { fetchComSomenteLeitura } from './somente-leitura'

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL ||
  'https://xyflyetsvsoanhslaxyd.supabase.co'
export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh5Zmx5ZXRzdnNvYW5oc2xheHlkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI2MzMwODAsImV4cCI6MjA4ODIwOTA4MH0.cjNELwkashKJI52Mt0IZaHkgiP2kcbFo-Rc_tyqY_wo'

/*
 * Token de sessão emitido pelo login no servidor (api/auth). Com ele, as consultas vão ao Supabase como
 * `authenticated`, com empresa e perfil no token — base para o isolamento por empresa (RLS).
 * Sem token válido (sessão antiga, servidor sem o segredo, falha de rede), segue com a chave anon, como antes.
 */
const TOKEN_KEY = 'agiliza:supabase-token'
/** Renova quando faltar menos que isso para vencer. */
const RENOVAR_ANTES_MS = 60 * 60 * 1000

type TokenSessao = { token: string; expiresAt: number }

function lerToken(): TokenSessao | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(TOKEN_KEY)
    if (!raw) return null
    const t = JSON.parse(raw) as TokenSessao
    return t?.token && typeof t.expiresAt === 'number' ? t : null
  } catch {
    return null
  }
}

let tokenAtual: TokenSessao | null = lerToken()
let renovando: Promise<void> | null = null

export function definirTokenSessao(t: TokenSessao | null): void {
  tokenAtual = t
  if (typeof localStorage === 'undefined') return
  if (t) localStorage.setItem(TOKEN_KEY, JSON.stringify(t))
  else localStorage.removeItem(TOKEN_KEY)
}

export function tokenSessaoAtual(): string | null {
  return tokenAtual && tokenAtual.expiresAt > Date.now() ? tokenAtual.token : null
}

function renovarEmSegundoPlano(): void {
  if (renovando || !tokenAtual || typeof fetch === 'undefined') return
  const antigo = tokenAtual.token
  renovando = fetch('/api/auth/renovar', { method: 'POST', headers: { Authorization: `Bearer ${antigo}` } })
    .then(async (r) => {
      if (r.ok) {
        const j = (await r.json()) as { token?: string; expiresAt?: number }
        if (j.token && j.expiresAt) definirTokenSessao({ token: j.token, expiresAt: j.expiresAt })
      } else if (r.status === 401) {
        definirTokenSessao(null) // sessão inválida: volta para a chave anon (fase de transição)
      }
    })
    .catch(() => undefined)
    .finally(() => {
      renovando = null
    })
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: { fetch: fetchComSomenteLeitura },
  accessToken: async () => {
    if (tokenAtual && tokenAtual.expiresAt - Date.now() < RENOVAR_ANTES_MS) renovarEmSegundoPlano()
    return tokenSessaoAtual() ?? SUPABASE_ANON_KEY
  },
})
