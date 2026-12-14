import type { VercelRequest, VercelResponse } from '@vercel/node'
import { ApiErro } from './_lib/base'
import { autenticar } from './_lib/chave'
import { executar } from './_lib/executar'
import { gerenciarChaves } from './_lib/gerenciar'
import { atenderMcp } from './_lib/mcp'
import { openapi } from './_lib/openapi'
import { RECURSOS } from './_lib/recursos'

const tipoConteudo = (req: VercelRequest) => String(req.headers['content-type'] ?? '')
const ehArquivo = (req: VercelRequest) => /^(multipart\/form-data|image\/|application\/octet-stream)/i.test(tipoConteudo(req))

/** Bytes do pedido. A Vercel só entrega pronto o octet-stream; o resto vem pelo fluxo. */
function bytesDoPedido(req: VercelRequest): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body)
  return new Promise((resolve, reject) => {
    const partes: Buffer[] = []
    req.on('data', (c: Buffer) => partes.push(c))
    req.on('end', () => resolve(Buffer.concat(partes)))
    req.on('error', reject)
  })
}

/** Arquivo enviado direto (multipart ou binário) vira "arquivo_base64"; os demais campos do formulário passam. */
async function corpoArquivo(req: VercelRequest): Promise<Record<string, unknown>> {
  const bytes = await bytesDoPedido(req)
  if (!/^multipart\//i.test(tipoConteudo(req))) return { arquivo_base64: bytes.toString('base64') }
  let form: any
  try {
    form = await new Response(bytes as any, { headers: { 'content-type': tipoConteudo(req) } }).formData()
  } catch {
    throw new ApiErro(400, 'formulario_invalido', 'Não foi possível ler o formulário enviado.')
  }
  const out: Record<string, unknown> = {}
  for (const [nome, valor] of form.entries() as Iterable<[string, any]>) {
    if (typeof valor === 'string') out[nome] = valor
    else if (nome === 'arquivo') out.arquivo_base64 = Buffer.from(await valor.arrayBuffer()).toString('base64')
    else throw new ApiErro(400, 'parametro_desconhecido', 'Envie o arquivo no campo "arquivo".')
  }
  return out
}

function corpo(req: VercelRequest): Record<string, unknown> {
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body
    if (b && typeof b === 'object' && !Array.isArray(b)) return b
  } catch {
    // cai no erro abaixo
  }
  throw new ApiErro(400, 'json_invalido', 'Envie um objeto JSON com "Content-Type: application/json".')
}

/**
 * API de integração do AgilizaPDV (docs/api.md). Uma única função na Vercel:
 * /api/v1/<recurso>[/<id>] (o id chega como query, via rewrite no vercel.json), /api/v1/mcp e /api/v1/openapi.json.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    const { route: rota, ...query } = req.query as Record<string, string | string[]>
    const route = String((Array.isArray(rota) ? rota[0] : rota) ?? '')

    if (route === 'openapi.json') {
      const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost')
      const proto = String(req.headers['x-forwarded-proto'] ?? 'https')
      res.status(200).json(openapi(`${proto}://${host}`))
      return
    }
    if (route === 'chaves') return await gerenciarChaves(req, res)

    const ctx = await autenticar(req.headers)
    if (route === 'mcp') return await atenderMcp(req, res, ctx)

    const caminho = query.id !== undefined ? `/${route}/{id}` : `/${route}`
    const doCaminho = RECURSOS.filter((r) => r.caminho === caminho)
    if (!doCaminho.length) throw new ApiErro(404, 'rota_inexistente', 'Rota não encontrada. Veja /api/v1/openapi.json.')
    const recurso = doCaminho.find((r) => (r.metodo ?? 'GET') === req.method)
    if (!recurso) throw new ApiErro(405, 'metodo', `Use ${doCaminho.map((r) => r.metodo ?? 'GET').join(' ou ')} nesta rota.`)

    const recebido = !recurso.metodo ? {} : ehArquivo(req) && route === 'imagens' ? await corpoArquivo(req) : corpo(req)
    const params = { ...recebido, ...query }
    res.status(recurso.metodo === 'POST' ? 201 : 200).json(await executar(recurso, ctx, params))
  } catch (e) {
    if (e instanceof ApiErro) {
      if (e.status === 429) res.setHeader('Retry-After', '60')
      res.status(e.status).json({ ok: false, codigo: e.codigo, error: e.message })
      return
    }
    console.error('[api-v1]', e)
    res.status(500).json({ ok: false, codigo: 'erro_interno', error: 'Erro interno.' })
  }
}
