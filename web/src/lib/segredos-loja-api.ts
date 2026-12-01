import { tokenSessaoAtual } from './supabase'

/**
 * Tokens de integração da loja (Asaas, Mercado Pago, Melhor Envio, Meta) passam pelo servidor
 * (api/loja-online/segredos) e ficam numa tabela que a chave pública não lê. A tela só sabe se estão configurados.
 */
export type ColunaSegredoLoja =
  | 'loja_online_asaas_api_key'
  | 'loja_online_mercadopago_access_token'
  | 'loja_online_melhor_envio_token'
  | 'loja_online_meta_oauth_token'

export type StatusSegredosLoja = Record<ColunaSegredoLoja, boolean>

function cabecalhos(): Record<string, string> {
  const token = tokenSessaoAtual()
  if (!token) {
    throw new Error('Para salvar ou consultar os tokens da loja, saia e entre novamente no painel.')
  }
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
}

async function erroDaResposta(r: Response): Promise<Error> {
  const j = (await r.json().catch(() => ({}))) as { error?: string }
  return new Error(j.error || `Falha ao acessar os tokens da loja (HTTP ${r.status}).`)
}

/** null quando não há sessão do servidor ou a rota ainda não existe (ex.: localhost). */
export async function statusSegredosLoja(): Promise<StatusSegredosLoja | null> {
  if (!tokenSessaoAtual()) return null
  try {
    const r = await fetch('/api/loja-online/segredos', { headers: cabecalhos() })
    if (!r.ok) return null
    const j = (await r.json()) as { configurado?: StatusSegredosLoja }
    return j.configurado ?? null
  } catch {
    return null
  }
}

export async function gravarSegredosLoja(patch: Partial<Record<ColunaSegredoLoja, string | null>>): Promise<StatusSegredosLoja> {
  const r = await fetch('/api/loja-online/segredos', {
    method: 'POST',
    headers: cabecalhos(),
    body: JSON.stringify(patch),
  })
  if (!r.ok) throw await erroDaResposta(r)
  const j = (await r.json()) as { configurado: StatusSegredosLoja }
  return j.configurado
}
