import type { IncomingMessage, ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'

const ROUTES = {
  assinaturas: ['status', 'checkout', 'webhook', 'planos', 'anual-resumo', 'anual-termos', 'anual-checkout', 'anual-cancelar'] as const,
  saas: ['login', 'empresas', 'empresa', 'assinatura-update', 'recursos-update', 'planos', 'planos-update', 'empresa-excluir', 'anuais', 'anual-acao'] as const,
  produtos: ['gtin'] as const,
  lojaOnline: ['pagamentos-disponiveis', 'criar-pagamento', 'status-pagamento', 'webhook-asaas', 'webhook-mercadopago', 'calcular-frete', 'melhor-envio-auth', 'melhor-envio-callback', 'gerar-etiqueta', 'validar-cupom', 'processar-pagamento-mp', 'sincronizar-pagamentos', 'dominio', 'track', 'meta-auth', 'meta-callback', 'meta-status', 'meta-select-account', 'meta-insights', 'meta-disconnect', 'comportamento', 'ia-metricas', 'ia-heatmap'] as const,
}

const LOJA_ONLINE_GET = new Set(['pagamentos-disponiveis', 'status-pagamento', 'webhook-mercadopago', 'sincronizar-pagamentos', 'dominio', 'melhor-envio-callback', 'meta-callback', 'meta-status', 'meta-insights'])

/** Rotas que validam o método no próprio handler (GET/POST/DELETE). */
const LOJA_ONLINE_ANY_METHOD = new Set(['ia-metricas', 'ia-heatmap'])

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((ok, falha) => {
    const partes: Buffer[] = []
    req.on('data', (c: Buffer) => partes.push(c))
    req.on('end', () => ok(Buffer.concat(partes)))
    req.on('error', falha)
  })
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolvePromise, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) {
        resolvePromise({})
        return
      }
      try {
        resolvePromise(JSON.parse(raw))
      } catch {
        reject(new Error('JSON inválido'))
      }
    })
    req.on('error', reject)
  })
}

function applyAssinaturasEnv(env: Record<string, string>): void {
  const keys = [
    'ASAAS_API_KEY',
    'ASAAS_API_BASE',
    'ASAAS_WEBHOOK_TOKEN',
    'AGILIZA_CNPJ',
    'AGILIZA_RAZAO_SOCIAL',
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_ANON_KEY',
    'SUPABASE_JWT_SECRET',
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_ANON_KEY',
    'ASSINATURA_VALOR_MENSAL',
    'ASSINATURA_TRIAL_DIAS',
    'SAAS_ADMIN_EMAIL',
    'SAAS_ADMIN_PASSWORD',
    'SAAS_ADMIN_TOKEN',
    'MELHOR_ENVIO_TOKEN',
    'MELHOR_ENVIO_REFRESH_TOKEN',
    'MELHOR_ENVIO_SANDBOX',
    'MELHOR_ENVIO_CLIENT_ID',
    'MELHOR_ENVIO_CLIENT_SECRET',
    'MELHOR_ENVIO_REDIRECT_URI',
    'MELHOR_ENVIO_USER_AGENT',
    'COSMOS_TOKEN',
    'META_APP_ID',
    'META_APP_SECRET',
    'META_REDIRECT_URI',
    'FACEBOOK_APP_ID',
    'FACEBOOK_APP_SECRET',
    'APP_URL',
    'VITE_APP_URL',
    'VERCEL_TOKEN',
    'VERCEL_API_TOKEN',
    'VERCEL_PROJECT_ID',
    'VERCEL_TEAM_ID',
    'VERCEL_ORG_ID',
  ] as const

  for (const key of keys) {
    const value = env[key]
    if (!value) continue
    if (key === 'SUPABASE_SERVICE_ROLE_KEY' && isPlaceholderEnv(value)) continue
    process.env[key] = value
  }

  function isPlaceholderEnv(value: string): boolean {
    const v = value.trim().toLowerCase()
    return (
      v.includes('sua-service-role-key') ||
      v.includes('token-longo-aleatorio') ||
      v.includes('sua-chave-anon') ||
      v.includes('seu-projeto') ||
      v.length < 20
    )
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_SERVICE_ROLE_KEY =
      env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || ''
  }
  if (!process.env.SUPABASE_URL) {
    process.env.SUPABASE_URL = env.VITE_SUPABASE_URL || ''
  }
}

async function handleApiRequest(
  server: ViteDevServer,
  req: IncomingMessage,
  res: ServerResponse,
  apiGroup: 'assinaturas' | 'saas' | 'loja-online' | 'produtos',
  route: string,
  env: Record<string, string>
): Promise<void> {
  const method = req.method ?? 'GET'
  const isGetOk =
    (apiGroup === 'loja-online' && LOJA_ONLINE_GET.has(route) && method === 'GET') ||
    (apiGroup === 'produtos' && method === 'GET')
  const anyMethod = apiGroup === 'loja-online' && LOJA_ONLINE_ANY_METHOD.has(route)
  if (method !== 'POST' && !isGetOk && !anyMethod) {
    res.statusCode = 405
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ ok: false, error: 'Método não permitido.' }))
    return
  }

  applyAssinaturasEnv(env)

  try {
    const body = method === 'GET' || method === 'DELETE' ? {} : await readJsonBody(req)
    const apiRoot = resolve(server.config.root, `../api/${apiGroup}`)
    const mod = await server.ssrLoadModule(resolve(apiRoot, `_handlers/${route}.ts`))

    let statusCode = 200
    const vercelRes = {
      status(code: number) {
        statusCode = code
        res.statusCode = code
        return vercelRes
      },
      setHeader(name: string, value: string | number | readonly string[]) {
        res.setHeader(name, value)
        return vercelRes
      },
      redirect(codeOrUrl: number | string, maybeUrl?: string) {
        const code = typeof codeOrUrl === 'number' ? codeOrUrl : 302
        const location = typeof codeOrUrl === 'string' ? codeOrUrl : maybeUrl ?? '/'
        statusCode = code
        res.statusCode = code
        res.setHeader('Location', location)
        res.end()
      },
      json(payload: unknown) {
        if (res.writableEnded) return
        res.statusCode = statusCode
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(payload))
      },
      end(payload?: string) {
        if (res.writableEnded) return
        res.statusCode = statusCode
        res.end(payload)
      },
    }

    const vercelReq = {
      method: req.method,
      headers: req.headers,
      body,
      query: Object.fromEntries(new URL(req.url ?? '', 'http://localhost').searchParams),
    }

    await mod.default(vercelReq, vercelRes)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`[${apiGroup}-dev]`, route, msg)
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ ok: false, error: msg }))
  }
}

/** API de integração (/api/v1) e login no servidor (/api/auth): usam o mesmo roteador da Vercel. */
async function handleRouterRequest(
  server: ViteDevServer,
  req: IncomingMessage,
  res: ServerResponse,
  grupo: 'v1' | 'auth' | 'contador'
): Promise<void> {
  const url = new URL(req.url ?? '', 'http://localhost')
  const [route, id] = url.pathname.replace(`/api/${grupo}/`, '').split('/')
  const vercelRes = {
    status(code: number) {
      res.statusCode = code
      return vercelRes
    },
    setHeader(name: string, value: string | number) {
      res.setHeader(name, value)
      return vercelRes
    },
    json(payload: unknown) {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(payload))
    },
    end(payload?: string) {
      res.end(payload)
    },
  }
  try {
    const binario = /^(multipart|image\/|application\/octet-stream)/i.test(String(req.headers['content-type'] ?? ''))
    const body = req.method !== 'POST' && req.method !== 'PATCH' ? {} : binario ? await readRawBody(req) : await readJsonBody(req)
    const query = { ...Object.fromEntries(url.searchParams), route, ...(id ? { id: decodeURIComponent(id) } : {}) }
    const mod = await server.ssrLoadModule(resolve(server.config.root, `../api/${grupo}/[route].ts`))
    await mod.default(
      { method: req.method, headers: { 'x-forwarded-proto': 'http', ...req.headers }, body, query },
      vercelRes
    )
  } catch (err) {
    console.error(`[api-${grupo}-dev]`, err)
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ ok: false, error: 'Erro interno.' }))
  }
}

export function assinaturasDevApiPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'agiliza-assinaturas-dev-api',
    configureServer(server) {
      applyAssinaturasEnv(env)

      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? ''

        if (url.startsWith('/api/v1/')) return handleRouterRequest(server, req, res, 'v1')
        if (url.startsWith('/api/auth/')) return handleRouterRequest(server, req, res, 'auth')
        if (url.startsWith('/api/contador/')) return handleRouterRequest(server, req, res, 'contador')

        if (url.startsWith('/api/assinaturas/')) {
          const route = url.replace('/api/assinaturas/', '').replace(/\?.*$/, '')
          if (!ROUTES.assinaturas.includes(route as (typeof ROUTES.assinaturas)[number])) return next()
          await handleApiRequest(server, req, res, 'assinaturas', route, env)
          return
        }

        if (url.startsWith('/api/saas/')) {
          const route = url.replace('/api/saas/', '').replace(/\?.*$/, '')
          if (!ROUTES.saas.includes(route as (typeof ROUTES.saas)[number])) return next()
          await handleApiRequest(server, req, res, 'saas', route, env)
          return
        }

        if (url.startsWith('/api/produtos/')) {
          const route = url.replace('/api/produtos/', '').replace(/\?.*$/, '')
          if (!ROUTES.produtos.includes(route as (typeof ROUTES.produtos)[number])) return next()
          await handleApiRequest(server, req, res, 'produtos', route, env)
          return
        }

        if (url.startsWith('/api/loja-online/')) {
          const route = url.replace('/api/loja-online/', '').replace(/\?.*$/, '')
          if (!ROUTES.lojaOnline.includes(route as (typeof ROUTES.lojaOnline)[number])) return next()
          await handleApiRequest(server, req, res, 'loja-online', route, env)
          return
        }

        return next()
      })
    },
  }
}
