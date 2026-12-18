import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseAdmin } from '../assinaturas/_lib/supabase'
import { verificarToken } from '../auth/_lib/jwt'
import { verificarSenha } from '../auth/_lib/senha'
import { assinarContador, gerarHashSenha, tokenConfigurado, verificarContador } from './_lib/token'

/**
 * Acesso do contador aos XMLs fiscais.
 *  POST login                 { email, senha } → { token, contador }
 *  GET  xmls?mes=AAAA-MM      (token do contador) → lista de XMLs do mês com links temporários de download
 *  GET|POST|DELETE gerenciar  (token do painel, só admin) → cadastro dos contadores da loja
 * O contador só vê o mês atual e o anterior, e só XML autorizado da própria empresa.
 */

class Erro extends Error {
  constructor(public status: number, mensagem: string) {
    super(mensagem)
  }
}

const NFCE_BUCKET = 'nfce-xml'
const NFE_BUCKET = 'nfe-xml'
const MAX_FALHAS = 5
const BLOQUEIO_MIN = 15
const MAX_CONTADORES = 10
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const COLUNAS = 'id, nome, email, ativo, criado_em, ultimo_acesso_em'

const db = () => getSupabaseAdmin()

function corpo(req: VercelRequest): Record<string, unknown> {
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body
    return b && typeof b === 'object' ? b : {}
  } catch {
    return {}
  }
}

const bearer = (req: VercelRequest) => String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')

function semTabela(error: any): never {
  if (error && /contadores/i.test(String(error.message)) && /(does not exist|schema cache|find the table)/i.test(String(error.message))) {
    throw new Erro(503, 'Recurso ainda não habilitado: rode web/sql/supabase-contadores.sql no Supabase.')
  }
  throw error
}

// ---------- login ----------
async function login(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') throw new Erro(405, 'Método não permitido.')
  const b = corpo(req)
  const email = String(b.email ?? '').trim().toLowerCase()
  const senha = String(b.senha ?? '')
  if (!email || !senha) throw new Erro(400, 'Informe e-mail e senha.')

  const { data: rows, error } = await db().from('contadores').select('*').ilike('email', email.replace(/[%_\\]/g, '\\$&'))
  if (error) semTabela(error)
  const c = (rows ?? []).find((r) => String(r.email).toLowerCase() === email)
  const generico = new Erro(401, 'E-mail ou senha inválidos.')
  if (!c || !c.ativo) throw generico
  if (c.bloqueado_ate && new Date(c.bloqueado_ate) > new Date()) {
    throw new Erro(429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.')
  }
  if (!verificarSenha(senha, c.senha_hash)) {
    const tentativas = (c.tentativas ?? 0) + 1
    await db().from('contadores').update(
      tentativas >= MAX_FALHAS
        ? { tentativas: 0, bloqueado_ate: new Date(Date.now() + BLOQUEIO_MIN * 60_000).toISOString() }
        : { tentativas }
    ).eq('id', c.id)
    throw generico
  }
  await db().from('contadores').update({ tentativas: 0, bloqueado_ate: null, ultimo_acesso_em: new Date().toISOString() }).eq('id', c.id)
  const { data: emp } = await db().from('empresas').select('nome').eq('id', c.empresa_id).maybeSingle()
  const { token, expiresAt } = assinarContador(c.id, c.empresa_id)
  res.status(200).json({ ok: true, token, expiresAt, contador: { nome: c.nome, email: c.email, empresa: (emp as any)?.nome ?? '' } })
}

// ---------- XMLs ----------
function mesesPermitidos(): string[] {
  const agora = new Date(Date.now() - 3 * 3600_000) // Brasília
  const a = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1))
  const p = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - 1, 1))
  const f = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
  return [f(a), f(p)]
}

function limitesDoMes(mes: string): { ini: string; fim: string } {
  const [ano, m] = mes.split('-').map(Number)
  const prox = new Date(Date.UTC(ano, m, 1))
  const prox_mes = `${prox.getUTCFullYear()}-${String(prox.getUTCMonth() + 1).padStart(2, '0')}`
  return { ini: `${mes}-01T00:00:00-03:00`, fim: `${prox_mes}-01T00:00:00-03:00` }
}

async function xmls(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') throw new Erro(405, 'Método não permitido.')
  const claims = tokenConfigurado() ? verificarContador(bearer(req)) : null
  if (!claims) throw new Erro(401, 'Sessão expirada. Entre novamente.')
  // Conferência a cada chamada: contador desativado perde o acesso na hora.
  const { data: c, error: cErr } = await db().from('contadores').select('id, empresa_id, ativo').eq('id', claims.sub).maybeSingle()
  if (cErr) semTabela(cErr)
  if (!c || !c.ativo || c.empresa_id !== claims.empresa_id) throw new Erro(401, 'Acesso desativado. Fale com a loja.')

  const permitidos = mesesPermitidos()
  const mes = String(req.query.mes || permitidos[0])
  if (!permitidos.includes(mes)) throw new Erro(400, 'Só é possível baixar o mês atual ou o anterior.')
  const { ini, fim } = limitesDoMes(mes)
  const empresaId = claims.empresa_id

  const itens: { vendaId: string; tipo: 'NFC-e' | 'NF-e'; chave: string; numero: number | null; data: string; path: string; bucket: string }[] = []
  for (const [tabela, bucket, tipo, colNumero] of [
    ['venda_nfce', NFCE_BUCKET, 'NFC-e', 'numero_nfce'],
    ['venda_nfe', NFE_BUCKET, 'NF-e', 'numero_nfe'],
  ] as const) {
    for (let de = 0; de < 50_000; de += 1000) {
      const { data, error } = await db().from(tabela)
        .select(`venda_id, chave, ${colNumero}, created_at, xml_supabase_path`)
        .eq('status', 'AUTORIZADA').like('xml_supabase_path', `${empresaId}/%`)
        .gte('created_at', ini).lt('created_at', fim)
        .order('created_at').range(de, de + 999)
      if (error) throw error
      for (const r of (data ?? []) as any[]) {
        itens.push({ vendaId: String(r.venda_id), tipo, chave: r.chave ?? '', numero: r[colNumero] ?? null, data: r.created_at, path: r.xml_supabase_path, bucket })
      }
      if (!data || data.length < 1000) break
    }
  }

  // Valor de cada nota = total da venda.
  const totais = new Map<string, number>()
  const ids = [...new Set(itens.map((i) => i.vendaId))]
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db().from('vendas').select('id, total').eq('empresa_id', empresaId).in('id', ids.slice(i, i + 200))
    if (error) throw error
    for (const v of (data ?? []) as any[]) totais.set(String(v.id), Number(v.total) || 0)
  }

  // Links temporários (10 min) direto do storage: o XML não passa pela função.
  const links = new Map<string, string>()
  for (const bucket of [NFCE_BUCKET, NFE_BUCKET]) {
    const paths = itens.filter((i) => i.bucket === bucket).map((i) => i.path)
    for (let i = 0; i < paths.length; i += 500) {
      const { data, error } = await db().storage.from(bucket).createSignedUrls(paths.slice(i, i + 500), 600)
      if (error) throw error
      for (const s of data ?? []) if (s.path && s.signedUrl) links.set(`${bucket}/${s.path}`, s.signedUrl)
    }
  }
  const arquivos = itens
    .filter((i) => links.has(`${i.bucket}/${i.path}`))
    .map((i) => ({ tipo: i.tipo, chave: i.chave, numero: i.numero, data: i.data, valor: totais.get(i.vendaId) ?? null, url: links.get(`${i.bucket}/${i.path}`)! }))
  res.status(200).json({ ok: true, mes, mesesDisponiveis: permitidos, arquivos })
}

// ---------- gestão (painel) ----------
async function gerenciar(req: VercelRequest, res: VercelResponse) {
  let claims: ReturnType<typeof verificarToken> = null
  try {
    const t = bearer(req)
    claims = t ? verificarToken(t) : null
  } catch {
    claims = null
  }
  if (!claims || claims.conta !== 'painel') throw new Erro(401, 'Saia e entre novamente no painel.')
  if (claims.app_role !== 'admin') throw new Erro(403, 'Só administradores podem gerenciar o acesso do contador.')
  const empresaId = claims.empresa_id

  if (req.method === 'GET') {
    const { data, error } = await db().from('contadores').select(COLUNAS).eq('empresa_id', empresaId).order('criado_em', { ascending: false })
    if (error) semTabela(error)
    res.status(200).json({ ok: true, contadores: data })
    return
  }

  if (req.method === 'POST') {
    const b = corpo(req)
    const id = String(b.id ?? '')
    const senha = b.senha == null ? '' : String(b.senha)
    if (senha && senha.length < 8) throw new Erro(400, 'A senha precisa ter pelo menos 8 caracteres.')

    if (id) {
      // Edição: nome, ativo e/ou nova senha.
      const upd: Record<string, unknown> = {}
      if (typeof b.nome === 'string' && b.nome.trim()) upd.nome = b.nome.trim().slice(0, 80)
      if (typeof b.ativo === 'boolean') upd.ativo = b.ativo
      if (senha) Object.assign(upd, { senha_hash: gerarHashSenha(senha), tentativas: 0, bloqueado_ate: null })
      if (!Object.keys(upd).length) throw new Erro(400, 'Nada para alterar.')
      const { error } = await db().from('contadores').update(upd).eq('empresa_id', empresaId).eq('id', id)
      if (error) semTabela(error)
      res.status(200).json({ ok: true })
      return
    }

    const nome = String(b.nome ?? '').trim().slice(0, 80)
    const email = String(b.email ?? '').trim().toLowerCase()
    if (!nome) throw new Erro(400, 'Informe o nome do contador.')
    if (!EMAIL_RE.test(email)) throw new Erro(400, 'Informe um e-mail válido.')
    if (!senha) throw new Erro(400, 'Defina uma senha de pelo menos 8 caracteres.')
    const { count, error: cErr } = await db().from('contadores').select('id', { count: 'exact', head: true }).eq('empresa_id', empresaId)
    if (cErr) semTabela(cErr)
    if ((count ?? 0) >= MAX_CONTADORES) throw new Erro(400, `Limite de ${MAX_CONTADORES} contadores.`)
    const { error } = await db().from('contadores').insert({
      empresa_id: empresaId, nome, email, senha_hash: gerarHashSenha(senha), criado_por: claims.sub,
    })
    if (error) {
      if ((error as any).code === '23505') throw new Erro(409, 'Este e-mail já está cadastrado como contador.')
      semTabela(error)
    }
    res.status(201).json({ ok: true })
    return
  }

  if (req.method === 'DELETE') {
    const id = String(req.query.id ?? '')
    if (!id) throw new Erro(400, 'Informe o id.')
    const { error } = await db().from('contadores').delete().eq('empresa_id', empresaId).eq('id', id)
    if (error) semTabela(error)
    res.status(200).json({ ok: true })
    return
  }
  throw new Erro(405, 'Método não permitido.')
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    const r = String(Array.isArray(req.query.route) ? req.query.route[0] : req.query.route ?? '')
    if (r === 'login') return await login(req, res)
    if (r === 'xmls') return await xmls(req, res)
    if (r === 'gerenciar') return await gerenciar(req, res)
    throw new Erro(404, 'Rota não encontrada.')
  } catch (e) {
    if (e instanceof Erro) {
      res.status(e.status).json({ ok: false, error: e.message })
      return
    }
    console.error('[contador]', e)
    res.status(500).json({ ok: false, error: 'Erro interno.' })
  }
}
