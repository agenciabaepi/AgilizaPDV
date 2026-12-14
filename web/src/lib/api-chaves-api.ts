import { tokenSessaoAtual } from './supabase'

/** Chaves da API de integração (api/v1/chaves). A chave completa só é devolvida na criação. */
export type ChaveApi = {
  id: string
  nome: string
  prefixo: string
  escrita: boolean
  criada_em: string
  ultimo_uso_em: string | null
  revogada_em: string | null
}

async function chamar<T>(caminho: string, init?: RequestInit): Promise<T> {
  const token = tokenSessaoAtual()
  if (!token) throw new Error('Saia e entre novamente no painel para gerenciar as chaves da API.')
  const r = await fetch(caminho, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  })
  const j = (await r.json().catch(() => ({}))) as { error?: string }
  if (!r.ok) throw new Error(j.error || `Falha ao acessar as chaves da API (HTTP ${r.status}).`)
  return j as T
}

export async function listarChavesApi(): Promise<ChaveApi[]> {
  return (await chamar<{ chaves: ChaveApi[] }>('/api/v1/chaves')).chaves
}

export async function criarChaveApi(nome: string, escrita: boolean): Promise<string> {
  return (await chamar<{ chave: string }>('/api/v1/chaves', { method: 'POST', body: JSON.stringify({ nome, escrita }) })).chave
}

export async function revogarChaveApi(id: string): Promise<void> {
  await chamar(`/api/v1/chaves/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
