import { LOJA_ONLINE_CNAME_TARGET, LOJA_ONLINE_APEX_A_RECORD } from './loja-online'
import { tokenSessaoAtual } from './supabase'

export type LojaOnlineDominioStatus = {
  ok: boolean
  domain: string | null
  ready?: boolean
  provisioned?: string[]
  removed?: string[]
  dns?: { cname: string[]; a: string[]; pointsToPlatform: boolean }
  vercel?: {
    enabled: boolean
    assigned?: boolean
    verified?: boolean
    misconfigured?: boolean | null
  }
  error?: string
  hint?: string
  cnameTarget?: string
  apexARecord?: string
}

/** O servidor exige o token do login: é ele que prova quem é o administrador e de qual empresa. */
function cabecalhos(): Record<string, string> {
  const token = tokenSessaoAtual()
  if (!token) throw new Error('Sua sessão expirou. Saia e entre novamente para configurar o domínio.')
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
}

export async function fetchLojaOnlineDominioStatus(empresaId: string, domain: string): Promise<LojaOnlineDominioStatus> {
  const query = new URLSearchParams({ empresaId, domain })
  const res = await fetch(`/api/loja-online/dominio?${query}`, { headers: cabecalhos() })
  const data = (await res.json()) as LojaOnlineDominioStatus
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || 'Não foi possível verificar o domínio.')
  }
  return data
}

/**
 * Chamar antes de salvar a troca: o servidor atesta qual domínio a empresa usa agora, para poder removê-lo depois.
 * Sem comprovante a troca segue normal; o domínio antigo só continua cadastrado na hospedagem.
 */
export async function comprovarDominioAtual(empresaId: string): Promise<string | null> {
  try {
    const res = await fetch('/api/loja-online/dominio', {
      method: 'POST',
      headers: cabecalhos(),
      body: JSON.stringify({ empresaId, acao: 'comprovar' }),
    })
    if (!res.ok) return null
    return ((await res.json()) as { comprovante?: string | null }).comprovante ?? null
  } catch {
    return null
  }
}

export async function syncLojaOnlineCustomDomain(input: {
  empresaId: string
  comprovante?: string | null
}): Promise<LojaOnlineDominioStatus> {
  const res = await fetch('/api/loja-online/dominio', {
    method: 'POST',
    headers: cabecalhos(),
    body: JSON.stringify(input),
  })
  const data = (await res.json()) as LojaOnlineDominioStatus
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível configurar o HTTPS do domínio.')
  }
  return {
    ...data,
    cnameTarget: data.cnameTarget || LOJA_ONLINE_CNAME_TARGET,
    apexARecord: data.apexARecord || LOJA_ONLINE_APEX_A_RECORD,
  }
}
