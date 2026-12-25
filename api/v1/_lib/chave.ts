/** Chaves de API: "agz_" + 32 bytes aleatórios. No banco fica só o SHA-256. */
import { createHash, randomBytes } from 'node:crypto'
import { computePublicStatus } from '../../assinaturas/_lib/subscription'
import { ApiErro, db } from './base'

export const LIMITE_POR_MINUTO = 120

export const hashChave = (chave: string) => createHash('sha256').update(chave).digest('hex')

export function novaChave() {
  const chave = `agz_${randomBytes(32).toString('base64url')}`
  return { chave, hash: hashChave(chave), prefixo: chave.slice(0, 12) }
}

export function tabelaAusente(error: { code?: string; message?: string } | null): boolean {
  return !!error && ['42P01', '42883', 'PGRST202', 'PGRST205'].includes(String(error.code))
}

export const erroSemTabela = () =>
  new ApiErro(503, 'api_nao_instalada', 'A API ainda não foi ativada no banco (rodar web/sql/supabase-api-integracoes.sql).')

export type Contexto = { empresaId: string; chaveId: string; escrita: boolean }

/** Identifica a chave do cabeçalho "Authorization: Bearer agz_…" (ou "X-Api-Key"). */
export async function autenticar(headers: Record<string, unknown>): Promise<Contexto> {
  const chave = String(headers['x-api-key'] ?? headers.authorization ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!chave.startsWith('agz_')) {
    throw new ApiErro(401, 'sem_chave', 'Envie a chave no cabeçalho "Authorization: Bearer agz_…".')
  }
  const { data, error } = await db().rpc('api_usar_chave', { p_hash: hashChave(chave), p_limite: LIMITE_POR_MINUTO })
  if (tabelaAusente(error)) throw erroSemTabela()
  if (error) throw error
  const linha = (data as { chave_id: string; empresa_id: string; excedeu: boolean; escrita?: boolean }[] | null)?.[0]
  if (!linha) throw new ApiErro(401, 'chave_invalida', 'Chave inválida ou revogada.')
  if (linha.excedeu) {
    throw new ApiErro(429, 'limite_excedido', `Limite de ${LIMITE_POR_MINUTO} requisições por minuto excedido.`)
  }

  const { data: assinatura, error: aErr } = await db()
    .from('empresa_assinaturas').select('*').eq('empresa_id', linha.empresa_id).maybeSingle()
  if (aErr) throw aErr
  if (assinatura && computePublicStatus(assinatura).bloqueado) {
    throw new ApiErro(402, 'assinatura_bloqueada', 'A assinatura da empresa está bloqueada.')
  }
  // Plano anual suspenso por falta de pagamento: a API continua lendo, mas não grava.
  const somenteLeitura = !!assinatura && computePublicStatus(assinatura).somenteLeitura === true
  return { empresaId: linha.empresa_id, chaveId: linha.chave_id, escrita: linha.escrita === true && !somenteLeitura }
}
