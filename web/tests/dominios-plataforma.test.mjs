// Rodar: npm run test:dominios --prefix web
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, test } from 'node:test'
import vm from 'node:vm'
import { build } from 'esbuild'

const web = resolve(import.meta.dirname, '..')
const api = resolve(web, '../api')
const saida = mkdtempSync(join(tmpdir(), 'dominios-'))
after(() => rmSync(saida, { recursive: true, force: true }))
const require = createRequire(import.meta.url)

/** Empacota um módulo do painel ou da API para rodar no Node. */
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
process.env.SUPABASE_SERVICE_ROLE_KEY = 'chave-de-teste'
process.env.META_APP_ID = 'app'
process.env.META_APP_SECRET = 'segredo'
process.env.VERCEL_TOKEN = 'token'
process.env.VERCEL_PROJECT_ID = 'projeto'
for (const k of ['APP_URL', 'VITE_APP_URL', 'VITE_LOJA_ONLINE_DOMAIN', 'META_REDIRECT_URI']) delete process.env[k]

const loja = await carregar(join(web, 'src/lib/loja-online.ts'), 'loja-online')
const dominios = await carregar(join(api, '_lib/plataforma-dominios.ts'), 'dominios')
const url = await carregar(join(api, '_lib/plataforma-url.ts'), 'url')
const metaAds = await carregar(join(api, 'loja-online/_lib/meta-ads.ts'), 'meta-ads')
const metaCallback = (await carregar(join(api, 'loja-online/_handlers/meta-callback.ts'), 'meta-callback')).default
const ogPreview = (await carregar(join(api, 'loja-online/_handlers/og-preview.ts'), 'og')).default
const vercel = await carregar(join(api, 'loja-online/_lib/dominio.ts'), 'vercel')

const PLATAFORMA = ['agilizapdv.app', 'www.agilizapdv.app', 'agilizaloja.com.br', 'www.agilizaloja.com.br']

/** O que cada endereço abre: 'plataforma', 'slug:<loja>' ou 'dominio:<host>'. */
const CASOS = [
  ...PLATAFORMA.map((h) => [h, 'plataforma']),
  ['neo.agilizapdv.app', 'slug:neo'],
  ['neo.agilizaloja.com.br', 'slug:neo'],
  ['app.agilizapdv.app', 'plataforma'],
  ['app.agilizaloja.com.br', 'plataforma'],
  ['neocases.com.br', 'dominio:neocases.com.br'],
  ['www.neocases.com.br', 'dominio:www.neocases.com.br'],
  ['desconhecido.com.br', 'dominio:desconhecido.com.br'],
  // Parecidos com os da plataforma, mas de outra pessoa.
  ['minhaagilizaloja.com.br', 'dominio:minhaagilizaloja.com.br'],
  ['agilizaloja.com.br.golpe.com', 'dominio:agilizaloja.com.br.golpe.com'],
  // Mesmo tamanho de "agilizapdv.app": o script antigo do index.html tomava por subdomínio.
  ['lojadez.com.br', 'dominio:lojadez.com.br'],
  ['agiliza-pdv-git-x.vercel.app', 'plataforma'],
  ['localhost', 'plataforma'],
]

/** Roda o script de abertura do index.html e devolve a chave de marca que ele procurou. */
function abrirIndex(hostname) {
  const html = readFileSync(join(web, 'index.html'), 'utf8')
    .replace('__PLATFORM_ROOT_DOMAINS__', JSON.stringify(dominios.PLATFORM_ROOT_DOMAINS))
    .replace('__PLATFORM_RESERVED_SUBDOMAINS__', JSON.stringify(dominios.PLATFORM_RESERVED_SUBDOMAINS))
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
  let chave = null
  vm.runInNewContext(script, {
    location: { hostname, hash: '', pathname: '/' },
    document: { documentElement: { classList: { add() {} } } },
    localStorage: { getItem: (k) => ((chave = k), null) },
    window: {},
  })
  return chave?.replace('agiliza:loja-brand:v1:', '').replace('domain:', 'dominio:') ?? 'plataforma'
}

for (const [host, esperado] of CASOS) {
  test(`${host} abre ${esperado}`, () => {
    const slug = loja.getLojaSlugFromHostname(host)
    const obtido = slug ? `slug:${slug}` : loja.isLojaOnlineCustomDomainHost(host) ? `dominio:${host}` : 'plataforma'
    assert.equal(obtido, esperado, 'painel')
    assert.equal(abrirIndex(host), esperado, 'index.html')
  })
}

test('a lista central tem os quatro domínios da plataforma', () => {
  assert.deepEqual([...dominios.PLATFORM_DOMAINS], PLATAFORMA)
})

test('lojista não cadastra domínio da plataforma como próprio', () => {
  for (const h of [...PLATAFORMA, 'neo.agilizaloja.com.br']) assert.match(loja.validateLojaOnlineCustomDomain(h), /plataforma/)
  assert.equal(loja.validateLojaOnlineCustomDomain('neocases.com.br'), null)
})

test('"Voltar ao Agiliza" fica no domínio atual da plataforma', () => {
  assert.equal(loja.getPlatformHost('www.agilizaloja.com.br'), 'www.agilizaloja.com.br')
  assert.equal(loja.getPlatformHost('neo.agilizaloja.com.br'), 'agilizaloja.com.br')
  assert.equal(loja.getPlatformHost('neo.agilizapdv.app'), 'agilizapdv.app')
  assert.equal(loja.getPlatformHost('desconhecido.com.br'), 'agilizapdv.app')
})

test('API: a origem é o domínio da requisição, mesmo com APP_URL definido', () => {
  const req = (host) => ({ headers: { 'x-forwarded-host': host } })
  process.env.APP_URL = 'https://agilizapdv.app/'
  try {
    assert.equal(url.getPublicAppOrigin(req('www.agilizaloja.com.br')), 'https://www.agilizaloja.com.br')
    assert.equal(url.getPublicAppOrigin(req('agilizapdv.app')), 'https://agilizapdv.app')
    assert.equal(url.getPublicAppOrigin(req('localhost:5173')), 'https://agilizapdv.app')
  } finally {
    delete process.env.APP_URL
  }
  assert.equal(url.getPublicAppOrigin(req('localhost:5173')), 'http://localhost:5173')
  assert.equal(url.getAppBaseUrl(), 'https://agilizapdv.app')
})

function resposta() {
  const r = { headers: {}, corpo: '' }
  r.status = (s) => ((r.codigo = s), r)
  r.setHeader = (k, v) => ((r.headers[k] = v), r)
  r.send = (b) => ((r.corpo = b), r)
  r.end = () => r
  r.json = r.send
  return r
}

test('Meta: callback cadastrado no domínio antigo devolve ao domínio em que a conexão começou', async () => {
  assert.equal(metaAds.getMetaRedirectUri(), 'https://agilizapdv.app/api/loja-online/meta-callback')
  const state = metaAds.signMetaState({ empresaId: 'e1', ts: Date.now(), origin: 'https://www.agilizaloja.com.br' })
  const chamar = async (query) => {
    const res = resposta()
    await metaCallback({ method: 'GET', headers: { host: 'agilizapdv.app' }, query: { state, ...query } }, res)
    return new URL(res.headers.Location)
  }
  const ok = await chamar({ code: 'abc' })
  assert.equal(ok.origin + ok.pathname, 'https://www.agilizaloja.com.br/api/loja-online/meta-callback')
  assert.equal(ok.searchParams.get('code'), 'abc')
  assert.equal((await chamar({ error: 'access_denied' })).origin, 'https://www.agilizaloja.com.br')
})

test('Vercel: nunca cadastra nem remove domínio da plataforma', async () => {
  const original = globalThis.fetch
  const chamadas = []
  globalThis.fetch = async (u) => (chamadas.push(String(u)), new Response('{}'))
  try {
    for (const h of PLATAFORMA) {
      await vercel.removeVercelProjectDomain(h)
      assert.equal((await vercel.addVercelProjectDomain(h)).ok, false)
    }
    assert.equal(chamadas.length, 0)
    await vercel.removeVercelProjectDomain('neocases.com.br')
    assert.equal(chamadas.length, 1)
  } finally {
    globalThis.fetch = original
  }
})

test('prévia de link: acha a loja pelo subdomínio nos dois domínios e pelo domínio próprio', async () => {
  const original = globalThis.fetch
  const consultas = []
  const neo = { empresa_id: 'e1', loja_online_slug: 'neo', loja_online_titulo: 'Neo Cases', loja_online_dominio_custom: 'neocases.com.br' }
  globalThis.fetch = async (u) => {
    const q = new URL(typeof u === 'string' ? u : (u.url ?? u.href)).searchParams
    consultas.push(q)
    const achou = q.get('loja_online_slug') === 'eq.neo' || q.get('loja_online_dominio_custom')?.includes('neocases.com.br')
    return new Response(JSON.stringify(achou ? [neo] : []), { headers: { 'content-type': 'application/json' } })
  }
  const abrir = async (host, path = '/') => {
    const res = resposta()
    await ogPreview({ method: 'GET', headers: { host }, query: { path } }, res)
    assert.equal(res.codigo, 200)
    return res.corpo
  }
  try {
    for (const h of ['neo.agilizapdv.app', 'neo.agilizaloja.com.br', 'neocases.com.br']) {
      assert.match(await abrir(h), /<title>Neo Cases<\/title>/, h)
    }
    assert.match(await abrir('desconhecido.com.br'), /<title>Loja online<\/title>/)
    consultas.length = 0
    for (const h of PLATAFORMA) assert.match(await abrir(h), /<title>Agiliza<\/title>/, h)
    assert.match(await abrir(PLATAFORMA[2], '/politica-privacidade'), /<title>Política de Privacidade \| Agiliza<\/title>/)
    assert.equal(consultas.length, 0, 'domínio da plataforma não procura loja')
  } finally {
    globalThis.fetch = original
  }
})
