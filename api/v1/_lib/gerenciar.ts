/**
 * Gestão das chaves pelo painel (login no servidor, só administradores).
 * GET → lista · POST { nome, escrita } → cria (a chave completa só volta aqui) · DELETE ?id= → revoga.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { verificarToken } from '../../auth/_lib/jwt'
import { ApiErro, db, texto } from './base'
import { erroSemTabela, novaChave, tabelaAusente } from './chave'

const COLUNAS = 'id, nome, prefixo, escrita, criada_em, ultimo_uso_em, revogada_em'
const MAX_ATIVAS = 10

export async function gerenciarChaves(req: VercelRequest, res: VercelResponse) {
  let claims: ReturnType<typeof verificarToken> = null
  try {
    const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
    claims = token ? verificarToken(token) : null
  } catch {
    claims = null
  }
  if (!claims || claims.conta !== 'painel') {
    throw new ApiErro(401, 'sem_sessao', 'Saia e entre novamente no painel para gerenciar as chaves da API.')
  }
  if (claims.app_role !== 'admin') throw new ApiErro(403, 'sem_permissao', 'Só administradores podem gerenciar as chaves.')
  const empresaId = claims.empresa_id
  const falhar = (error: any) => {
    if (error) throw tabelaAusente(error) ? erroSemTabela() : error
  }

  if (req.method === 'GET') {
    const { data, error } = await db().from('api_chaves').select(COLUNAS).eq('empresa_id', empresaId)
      .order('criada_em', { ascending: false })
    falhar(error)
    res.status(200).json({ ok: true, chaves: data })
    return
  }

  if (req.method === 'POST') {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) as { nome?: unknown; escrita?: unknown }
    const nome = String(body?.nome ?? '').trim().slice(0, 60)
    if (!nome) throw new ApiErro(400, 'parametro_invalido', 'Dê um nome para a chave (ex.: "Assistente IA").')
    const { count, error: cErr } = await db().from('api_chaves').select('id', { count: 'exact', head: true })
      .eq('empresa_id', empresaId).is('revogada_em', null)
    falhar(cErr)
    if ((count ?? 0) >= MAX_ATIVAS) {
      throw new ApiErro(400, 'muitas_chaves', `Limite de ${MAX_ATIVAS} chaves ativas. Revogue uma antes de criar outra.`)
    }
    const { chave, hash, prefixo } = novaChave()
    const { data, error } = await db().from('api_chaves')
      .insert({ empresa_id: empresaId, nome, prefixo, hash, criada_por: claims.sub, escrita: body?.escrita === true })
      .select(COLUNAS).single()
    falhar(error)
    res.status(201).json({ ok: true, chave, registro: data })
    return
  }

  if (req.method === 'DELETE') {
    const id = texto(req.query as Record<string, unknown>, 'id')
    if (!id) throw new ApiErro(400, 'parametro_invalido', 'Informe o "id" da chave.')
    const { error } = await db().from('api_chaves').update({ revogada_em: new Date().toISOString() })
      .eq('empresa_id', empresaId).eq('id', id).is('revogada_em', null)
    falhar(error)
    res.status(200).json({ ok: true })
    return
  }

  throw new ApiErro(405, 'metodo', 'Método não permitido.')
}
