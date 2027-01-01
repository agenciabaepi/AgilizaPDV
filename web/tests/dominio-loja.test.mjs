// Rodar: npm run test:dominio-loja --prefix web
// Banco, Vercel e DNS são simulados: nenhuma chamada sai daqui.
import assert from 'node:assert/strict'
import dns from 'node:dns'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, beforeEach, test } from 'node:test'
import { build } from 'esbuild'

const web = resolve(import.meta.dirname, '..')
const api = resolve(web, '../api')
const saida = mkdtempSync(join(tmpdir(), 'dominio-loja-'))
after(() => rmSync(saida, { recursive: true, force: true }))
const require = createRequire(import.meta.url)

async function carregar(arquivo, nome) {
  const outfile = join(saida, `${nome}.cjs`)
  await build({
    entryPoints: [arquivo],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    define: { 'import.meta.env': '{}' },
    logLevel: 'error',
  })
  return require(outfile)
}

process.env.SUPABASE_URL = 'https://banco.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'chave-de-servico-de-teste-123'
process.env.SUPABASE_JWT_SECRET = 'segredo-de-teste'
process.env.VERCEL_TOKEN = 'token'
process.env.VERCEL_PROJECT_ID = 'projeto'
for (const k of ['VERCEL_TEAM_ID', 'VERCEL_ORG_ID']) delete process.env[k]
dns.promises.resolveCname = async () => []
dns.promises.resolve4 = async () => []

const armazenamento = new Map()
globalThis.localStorage = {
  getItem: (k) => armazenamento.get(k) ?? null,
  setItem: (k, v) => void armazenamento.set(k, v),
  removeItem: (k) => void armazenamento.delete(k),
}

const { assinarToken } = await carregar(join(api, 'auth/_lib/jwt.ts'), 'jwt')
const handler = (await carregar(join(api, 'loja-online/_handlers/dominio.ts'), 'handler')).default

const USUARIOS = {
  ana: { id: 'ana', nome: 'Ana', empresa_id: 'A', role: 'admin' },
  bia: { id: 'bia', nome: 'Bia', empresa_id: 'B', role: 'admin' },
  caixa: { id: 'caixa', nome: 'Caixa', empresa_id: 'A', role: 'caixa' },
}
let dominios
let vercel
let bancoFalha

const json = (corpo, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

async function fetchServidor(entrada, init = {}) {
  const url = new URL(typeof entrada === 'string' ? entrada : (entrada.url ?? entrada))
  if (url.host === 'api.vercel.com') {
    vercel.push(`${init.method ?? 'GET'} ${init.body ? JSON.parse(init.body).name : url.pathname.split('/domains/')[1]}`)
    return json({ verified: true, misconfigured: false })
  }
  assert.equal(url.host, 'banco.test', `chamada inesperada: ${url}`)
  const filtro = (c) => url.searchParams.get(c)
  if (url.pathname.endsWith('/usuarios')) {
    const u = USUARIOS[filtro('id').replace('eq.', '')]
    return json(u ? [u] : [])
  }
  assert.ok(url.pathname.endsWith('/empresas_config'))
  const empresa = filtro('empresa_id')
  if (empresa.startsWith('eq.')) return json([{ loja_online_dominio_custom: dominios[empresa.slice(3)] ?? null }])
  if (bancoFalha) return json({ message: 'fora do ar' }, 500)
  const trecho = filtro('loja_online_dominio_custom').replace('ilike.', '').replaceAll('%', '').toLowerCase()
  return json(
    Object.entries(dominios)
      .filter(([id, d]) => id !== empresa.slice(4) && d?.toLowerCase().includes(trecho))
      .map(([, d]) => ({ loja_online_dominio_custom: d }))
  )
}

const tokenDe = (id, empresa = USUARIOS[id].empresa_id) =>
  assinarToken({ sub: id, empresa_id: empresa, app_role: USUARIOS[id].role, conta: 'painel' })

async function chamar({ method = 'POST', token, headers = {}, body = {}, query = {} }) {
  const r = { status: 200, corpo: null }
  const res = {
    status: (s) => ((r.status = s), res),
    json: (c) => void (r.corpo = c),
  }
  const auth = token ? { authorization: `Bearer ${token}` } : {}
  await handler({ method, headers: { ...headers, ...auth }, body, query }, res)
  return r
}

const comprovar = async (id) =>
  (await chamar({ token: tokenDe(id).token, body: { empresaId: USUARIOS[id].empresa_id, acao: 'comprovar' } })).corpo
    .comprovante
const removidos = () => vercel.filter((v) => v.startsWith('DELETE')).map((v) => v.slice(7))

beforeEach(() => {
  dominios = { A: 'loja-a.test', B: 'www.loja-b.test' }
  vercel = []
  bancoFalha = false
  globalThis.fetch = fetchServidor
})

test('sem sessão: POST e GET recebem 401 e nada chega à Vercel', async () => {
  const post = await chamar({ body: { empresaId: 'A', previousDomain: 'loja-b.test' } })
  const comprovante = await chamar({ body: { empresaId: 'A', acao: 'comprovar' } })
  const get = await chamar({ method: 'GET', query: { empresaId: 'A', domain: 'loja-b.test' } })
  assert.deepEqual([post.status, comprovante.status, get.status], [401, 401, 401])
  assert.deepEqual(vercel, [])
})

test('sessão forjada, vencida, de outra empresa ou sem perfil de administrador recebe 401', async () => {
  const forjada = Buffer.from(JSON.stringify(USUARIOS.ana)).toString('base64')
  const vencido = assinarToken({ sub: 'ana', empresa_id: 'A', app_role: 'admin', conta: 'painel' }, -10).token
  const [h, , a] = tokenDe('bia').token.split('.')
  const adulterado = [h, tokenDe('ana').token.split('.')[1], a].join('.')
  const casos = [
    { headers: { 'x-agiliza-session': forjada } },
    { token: vencido },
    { token: adulterado },
    { token: tokenDe('bia').token },
    { token: tokenDe('bia', 'A').token },
    { token: tokenDe('caixa').token },
  ]
  for (const caso of casos) assert.equal((await chamar({ ...caso, body: { empresaId: 'A' } })).status, 401)
  assert.deepEqual(vercel, [])
})

test('administrador troca o próprio domínio: ativa o novo e remove o antigo, com e sem www', async () => {
  const comprovante = await comprovar('ana')
  dominios.A = 'nova-a.test'
  const r = await chamar({ token: tokenDe('ana').token, body: { empresaId: 'A', comprovante } })
  assert.equal(r.status, 200)
  assert.equal(r.corpo.ok, true)
  assert.equal(r.corpo.ready, true)
  assert.deepEqual(r.corpo.removed, ['loja-a.test'])
  assert.deepEqual(removidos(), ['loja-a.test', 'www.loja-a.test'])
  assert.ok(vercel.includes('POST nova-a.test'))
})

test('apagar o domínio remove o antigo; passar para o www não remove o que ficou em uso', async () => {
  let comprovante = await comprovar('ana')
  dominios.A = null
  await chamar({ token: tokenDe('ana').token, body: { empresaId: 'A', comprovante } })
  assert.deepEqual(removidos(), ['loja-a.test', 'www.loja-a.test'])

  dominios.A = 'loja-a.test'
  vercel = []
  comprovante = await comprovar('ana')
  dominios.A = 'www.loja-a.test'
  await chamar({ token: tokenDe('ana').token, body: { empresaId: 'A', comprovante } })
  assert.deepEqual(removidos(), ['loja-a.test'])
})

test('salvar sem trocar não remove nada', async () => {
  const comprovante = await comprovar('ana')
  const r = await chamar({ token: tokenDe('ana').token, body: { empresaId: 'A', comprovante } })
  assert.equal(r.corpo.ok, true)
  assert.deepEqual(removidos(), [])
})

test('previousDomain e comprovante alheio, adulterado ou vencido não removem nada', async (t) => {
  const token = tokenDe('ana').token
  const daB = await comprovar('bia')
  const daA = await comprovar('ana')
  dominios.A = 'nova-a.test'
  dominios.B = 'nova-b.test'
  const adulterado = [Buffer.from('loja-b.test').toString('base64url'), ...daA.split('.').slice(1)].join('.')
  for (const extra of [{ previousDomain: 'loja-b.test' }, { comprovante: daB }, { comprovante: adulterado }, { comprovante: {} }]) {
    const r = await chamar({ token, body: { empresaId: 'A', ...extra } })
    assert.equal(r.status, 200)
  }
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 11 * 60 * 1000 })
  await chamar({ token, body: { empresaId: 'A', comprovante: daA } })
  assert.deepEqual(removidos(), [])
})

test('domínio usado por outra empresa não é removido, com ou sem www e em qualquer grafia', async () => {
  const comprovante = await comprovar('ana')
  dominios.A = 'nova-a.test'
  for (const deB of ['loja-a.test', 'www.loja-a.test', ' https://WWW.Loja-A.test/ ']) {
    dominios.B = deB
    await chamar({ token: tokenDe('ana').token, body: { empresaId: 'A', comprovante } })
  }
  assert.deepEqual(removidos(), [])
  // Só parecido não conta como uso.
  dominios.B = 'minha-loja-a.test'
  await chamar({ token: tokenDe('ana').token, body: { empresaId: 'A', comprovante } })
  assert.deepEqual(removidos(), ['loja-a.test', 'www.loja-a.test'])
})

test('se a conferência no banco falha, nada é removido', async () => {
  const comprovante = await comprovar('ana')
  dominios.A = 'nova-a.test'
  bancoFalha = true
  const r = await chamar({ token: tokenDe('ana').token, body: { empresaId: 'A', comprovante } })
  assert.equal(r.status, 500)
  assert.deepEqual(removidos(), [])
})

test('GET com sessão devolve a situação do domínio', async () => {
  const r = await chamar({ method: 'GET', token: tokenDe('ana').token, query: { empresaId: 'A', domain: 'loja-a.test' } })
  assert.equal(r.status, 200)
  assert.equal(r.corpo.ready, true)
})

test('painel envia o token do login e completa a troca; sem token, avisa sem chamar o servidor', async () => {
  const chamadas = []
  // Liga o painel ao handler de verdade.
  globalThis.fetch = async (entrada, init = {}) => {
    if (!String(entrada).startsWith('/api/')) return fetchServidor(entrada, init)
    const url = new URL(entrada, 'http://painel.test')
    chamadas.push(url.pathname)
    const r = await chamar({
      method: init.method ?? 'GET',
      token: init.headers?.Authorization?.replace('Bearer ', ''),
      body: init.body ? JSON.parse(init.body) : {},
      query: Object.fromEntries(url.searchParams),
    })
    return json(r.corpo, r.status)
  }
  const arquivo = join(web, 'src/lib/loja-online-dominio-api.ts')
  armazenamento.clear()
  const semSessao = await carregar(arquivo, 'painel-sem-sessao')
  await assert.rejects(semSessao.syncLojaOnlineCustomDomain({ empresaId: 'A' }), /sessão expirou/)
  assert.equal(await semSessao.comprovarDominioAtual('A'), null)
  assert.deepEqual(chamadas, [])

  armazenamento.set('agiliza:supabase-token', JSON.stringify(tokenDe('ana')))
  const painel = await carregar(arquivo, 'painel')
  const comprovante = await painel.comprovarDominioAtual('A')
  dominios.A = 'nova-a.test'
  const status = await painel.syncLojaOnlineCustomDomain({ empresaId: 'A', comprovante })
  assert.equal(status.domain, 'nova-a.test')
  assert.deepEqual(removidos(), ['loja-a.test', 'www.loja-a.test'])
  assert.equal((await painel.fetchLojaOnlineDominioStatus('A', 'nova-a.test')).ready, true)
})
