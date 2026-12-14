/** Upload de imagem: recebe o arquivo (ou um link https), salva no Storage e, se pedido, liga ao produto. */
import { randomUUID } from 'node:crypto'
import { lookup } from 'node:dns'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { ApiErro, booleano, db, texto, umDaEmpresa, type Params } from './base'
import type { ParamDef } from './recursos'

const BUCKET = 'produto-midias' // o mesmo do painel
export const MAX_IMAGEM_BYTES = 4 * 1024 * 1024 // a Vercel recusa pedidos acima de ~4,5 MB

export const PARAMS_IMAGEM: Record<string, ParamDef> = {
  url: { tipo: 'string', descricao: 'Link https de uma imagem para copiar para o sistema. Envie isto OU o arquivo.' },
  arquivo_base64: { tipo: 'string', descricao: 'Conteúdo do arquivo em base64 (JPG, PNG, WEBP ou GIF).' },
  produto_id: { tipo: 'string', descricao: 'Se informado, a imagem já é ligada a este produto.' },
  galeria: { tipo: 'boolean', descricao: 'true = acrescenta na galeria em vez de trocar a imagem principal.' },
  chave_idempotencia: { tipo: 'string', descricao: 'Valor único do pedido; repetir com o mesmo valor não executa de novo.' },
}

const grandeDemais = () => new ApiErro(413, 'arquivo_grande', `A imagem deve ter no máximo ${MAX_IMAGEM_BYTES / 1024 / 1024} MB.`)

/** O tipo vem do conteúdo do arquivo, não do nome nem do cabeçalho. */
function tipoDaImagem(b: Buffer): { ext: string; mime: string } {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' }
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' }
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' }
  if (/^GIF8[79]a/.test(b.toString('latin1', 0, 6))) return { ext: 'gif', mime: 'image/gif' }
  throw new ApiErro(400, 'formato_invalido', 'O arquivo não é uma imagem JPG, PNG, WEBP ou GIF.')
}

function doBase64(v: string): Buffer {
  const limpo = v.replace(/^data:[^,]*,/, '').replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(limpo)) throw new ApiErro(400, 'parametro_invalido', '"arquivo_base64" não é um base64 válido.')
  if (limpo.length > (MAX_IMAGEM_BYTES * 4) / 3 + 4) throw grandeDemais()
  return Buffer.from(limpo, 'base64')
}

/* Download por link: só endereços públicos, para a API não servir de ponte para a rede interna. */
const INTERNOS = new BlockList()
for (const [rede, prefixo] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) INTERNOS.addSubnet(rede, prefixo, 'ipv4')
/** IPv6: só o espaço global (2000::/3), menos túneis e faixas de documentação. */
const GLOBAL_V6 = new BlockList()
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6')
const ESPECIAIS_V6 = new BlockList()
for (const [rede, prefixo] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]] as const) ESPECIAIS_V6.addSubnet(rede, prefixo, 'ipv6')

export function enderecoPublico(ip: string): boolean {
  const versao = isIP(ip)
  if (versao === 4) return !INTERNOS.check(ip, 'ipv4')
  if (versao === 6) return GLOBAL_V6.check(ip, 'ipv6') && !ESPECIAIS_V6.check(ip, 'ipv6')
  return false
}

const linkRecusado = (motivo: string) => new ApiErro(400, 'link_recusado', `Não foi possível baixar a imagem: ${motivo}.`)

function baixar(endereco: string, saltos = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let url: URL
    try {
      url = new URL(endereco)
    } catch {
      return reject(linkRecusado('o link é inválido'))
    }
    const host = url.hostname.replace(/^\[|\]$/g, '')
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
      return reject(linkRecusado('use um link https comum'))
    }
    if (isIP(host) && !enderecoPublico(host)) return reject(linkRecusado('o endereço não é público'))

    const pedido = request(url, {
      agent: false,
      headers: { 'User-Agent': 'AgilizaPDV-API', Accept: 'image/*' },
      // Confere o IP na hora de conectar (o DNS não consegue trocar depois da checagem).
      lookup: (nome: string, opcoes: any, cb: any) => {
        lookup(nome, { all: true }, (erro, lista) => {
          if (erro) return cb(erro)
          if (!lista.length || lista.some((a) => !enderecoPublico(a.address))) return cb(new Error('endereço não público'))
          if (opcoes?.all) return cb(null, lista)
          cb(null, lista[0].address, lista[0].family)
        })
      },
    }, (res) => {
      const status = res.statusCode ?? 0
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume()
        if (saltos >= 3) return reject(linkRecusado('redirecionamentos demais'))
        return baixar(new URL(res.headers.location, url).toString(), saltos + 1).then(resolve, reject)
      }
      if (status !== 200) {
        res.resume()
        return reject(linkRecusado(`o site respondeu ${status}`))
      }
      const partes: Buffer[] = []
      let total = 0
      res.on('data', (c: Buffer) => {
        total += c.length
        if (total > MAX_IMAGEM_BYTES) {
          reject(grandeDemais())
          return pedido.destroy()
        }
        partes.push(c)
      })
      res.on('end', () => resolve(Buffer.concat(partes)))
      res.on('error', () => reject(linkRecusado('a conexão caiu')))
    })
    const limite = setTimeout(() => pedido.destroy(new Error('tempo esgotado')), 10_000)
    pedido.on('close', () => clearTimeout(limite))
    pedido.on('error', (e) => reject(linkRecusado(e.message)))
    pedido.end()
  })
}

function galeriaAtual(json: unknown): unknown[] {
  try {
    const lista = JSON.parse(String(json ?? ''))
    return Array.isArray(lista) ? lista : []
  } catch {
    return []
  }
}

export async function enviarImagem(empresaId: string, p: Params) {
  const link = texto(p, 'url')
  const base64 = texto(p, 'arquivo_base64')
  if (!link === !base64) throw new ApiErro(400, 'parametro_obrigatorio', 'Envie o arquivo OU "url" (um dos dois).')
  const produtoId = texto(p, 'produto_id')
  const naGaleria = booleano(p, 'galeria') ?? false
  if (naGaleria && !produtoId) throw new ApiErro(400, 'parametro_obrigatorio', '"galeria" exige "produto_id".')
  // Confere o produto antes de gravar o arquivo.
  const produto = produtoId
    ? await umDaEmpresa('produtos', 'id, imagem, loja_online_imagens_json', produtoId, empresaId, 'Produto')
    : null

  const bytes = base64 ? doBase64(base64) : await baixar(link as string)
  if (bytes.length > MAX_IMAGEM_BYTES) throw grandeDemais()
  const { ext, mime } = tipoDaImagem(bytes)

  const caminho = `produtos/${empresaId}/${randomUUID()}.${ext}`
  const storage = db().storage.from(BUCKET)
  const { error } = await storage.upload(caminho, bytes, { contentType: mime, upsert: false })
  if (error) throw error
  const url = storage.getPublicUrl(caminho).data.publicUrl

  let ligada: 'principal' | 'galeria' | null = null
  if (produto) {
    const principal = !naGaleria || !String(produto.imagem ?? '').trim()
    ligada = principal ? 'principal' : 'galeria'
    const mudanca = principal
      ? { imagem: url }
      : { loja_online_imagens_json: JSON.stringify([...galeriaAtual(produto.loja_online_imagens_json), { tipo: 'image', url }]) }
    const { error: up } = await db().from('produtos').update({ ...mudanca, updated_at: new Date().toISOString() })
      .eq('empresa_id', empresaId).eq('id', produto.id)
    if (up) {
      await storage.remove([caminho])
      throw up
    }
  }
  return { ok: true, url, tipo: mime, bytes: bytes.length, produto_id: produtoId ?? null, ligada_como: ligada }
}
