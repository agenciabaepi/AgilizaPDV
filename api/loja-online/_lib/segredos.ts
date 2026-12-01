import { getSupabaseAdmin } from './supabase'

/**
 * Tokens de integração ficam em `empresas_segredos` (RLS sem políticas: só o servidor acessa).
 * Antes ficavam em `empresas_config`, que a chave pública do site consegue ler.
 * Transição: leitura da tabela nova com fallback para a coluna antiga; gravação na nova (e limpa a antiga).
 * Sem a tabela criada ainda (SQL da fase 2 não rodado), tudo segue em `empresas_config` como antes.
 */
export const COLUNAS_SEGREDO = [
  'loja_online_asaas_api_key',
  'loja_online_mercadopago_access_token',
  'loja_online_melhor_envio_token',
  'loja_online_meta_oauth_token',
] as const

export type ColunaSegredo = (typeof COLUNAS_SEGREDO)[number]
export type Segredos = Partial<Record<ColunaSegredo, string | null>>

function tabelaAusente(error: { message?: string; code?: string } | null): boolean {
  const msg = (error?.message ?? '').toLowerCase()
  return error?.code === '42P01' || error?.code === 'PGRST205' || msg.includes('empresas_segredos')
}

async function lerDaTabelaNova(empresaIds: string[]): Promise<Map<string, Segredos>> {
  const mapa = new Map<string, Segredos>()
  if (empresaIds.length === 0) return mapa
  const { data, error } = await getSupabaseAdmin()
    .from('empresas_segredos')
    .select(['empresa_id', ...COLUNAS_SEGREDO].join(', '))
    .in('empresa_id', empresaIds)
  if (error) {
    if (tabelaAusente(error)) return mapa
    throw error
  }
  for (const row of (data ?? []) as unknown as Array<Record<string, string | null>>) {
    mapa.set(String(row.empresa_id), row as Segredos)
  }
  return mapa
}

/** Sobrepõe os tokens da tabela nova às linhas de `empresas_config` (mantém o valor antigo se a nova estiver vazia). */
export async function mesclarSegredos<T extends { empresa_id?: string | null }>(rows: T[]): Promise<T[]> {
  const ids = [...new Set(rows.map((r) => String(r.empresa_id ?? '')).filter(Boolean))]
  const mapa = await lerDaTabelaNova(ids)
  return rows.map((r) => {
    const s = mapa.get(String(r.empresa_id ?? ''))
    if (!s) return r
    const out = { ...r } as Record<string, unknown>
    for (const c of COLUNAS_SEGREDO) {
      if (s[c]?.trim()) out[c] = s[c]
    }
    return out as T
  })
}

export async function mesclarSegredosUm<T extends { empresa_id?: string | null }>(row: T | null): Promise<T | null> {
  if (!row) return row
  return (await mesclarSegredos([row]))[0]
}

/** Lê os tokens de uma empresa (tabela nova, com fallback para `empresas_config`). */
export async function lerSegredos(empresaId: string): Promise<Segredos> {
  const { data: cfg } = await getSupabaseAdmin()
    .from('empresas_config')
    .select(['empresa_id', ...COLUNAS_SEGREDO].join(', '))
    .eq('empresa_id', empresaId)
    .maybeSingle()
  const base = ((cfg as unknown as Segredos & { empresa_id?: string }) ?? { empresa_id: empresaId }) as Segredos & {
    empresa_id?: string
  }
  const [mesclado] = await mesclarSegredos([{ ...base, empresa_id: empresaId }])
  return mesclado
}

/**
 * Grava tokens (null apaga). Vai para a tabela nova e limpa a coluna antiga; sem a tabela, grava em `empresas_config`.
 * Também mantém os marcadores públicos "pronto" que a loja usa para saber se o pagamento está configurado.
 */
export async function gravarSegredos(empresaId: string, patch: Segredos): Promise<void> {
  const supabase = getSupabaseAdmin()
  const colunas = Object.keys(patch).filter((k): k is ColunaSegredo => (COLUNAS_SEGREDO as readonly string[]).includes(k))
  if (colunas.length === 0) return
  const valores: Segredos = {}
  for (const c of colunas) valores[c] = patch[c]?.trim() || null

  const marcadores: Record<string, number> = {}
  if ('loja_online_mercadopago_access_token' in valores) {
    marcadores.loja_online_mp_pronto = valores.loja_online_mercadopago_access_token ? 1 : 0
  }
  if ('loja_online_asaas_api_key' in valores) {
    marcadores.loja_online_asaas_pronto = valores.loja_online_asaas_api_key ? 1 : 0
  }

  const { error } = await supabase
    .from('empresas_segredos')
    .upsert({ empresa_id: empresaId, ...valores, updated_at: new Date().toISOString() }, { onConflict: 'empresa_id' })

  if (error) {
    if (!tabelaAusente(error)) throw error
    // Tabela ainda não criada: comportamento antigo.
    const { error: cfgErr } = await supabase
      .from('empresas_config')
      .update({ ...valores, ...marcadores })
      .eq('empresa_id', empresaId)
    if (cfgErr) throw cfgErr
    return
  }

  const limpar: Record<string, unknown> = { ...marcadores }
  for (const c of colunas) limpar[c] = null
  const { error: cfgErr } = await supabase.from('empresas_config').update(limpar).eq('empresa_id', empresaId)
  if (cfgErr) throw cfgErr
}

/** Só diz o que está configurado, sem revelar valores (para a tela do painel). */
export async function statusSegredos(empresaId: string): Promise<Record<ColunaSegredo, boolean>> {
  const s = await lerSegredos(empresaId)
  return Object.fromEntries(COLUNAS_SEGREDO.map((c) => [c, !!s[c]?.trim()])) as Record<ColunaSegredo, boolean>
}
