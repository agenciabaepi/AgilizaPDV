import { PRODUTO_MIDIAS_BUCKET } from './produto-midias-storage'

export const BANNER_ANIMADO_MAX_MB = 3

/** Arquivo .html enviado pelo painel (fica no Storage), e não o endereço de uma página. */
export function isArquivoDeBannerAnimado(url: string): boolean {
  return url.includes(`/storage/v1/object/public/${PRODUTO_MIDIAS_BUCKET}/`) && /\.html?$/i.test(url.split('?')[0])
}

/** Devolve o endereço pronto para uso, ou null se não for uma página https. */
export function normalizarPaginaDeBanner(valor: string): string | null {
  const texto = valor.trim()
  if (!texto) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(texto) ? texto : `https://${texto}`)
    return url.protocol === 'https:' && url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}

/** Confere o arquivo antes do envio; devolve a mensagem de erro, ou null se estiver tudo certo. */
export function validarHtmlDeBanner(nome: string, tamanho: number, html: string): string | null {
  if (!/\.html?$/i.test(nome)) return 'Envie um arquivo .html.'
  if (tamanho > BANNER_ANIMADO_MAX_MB * 1024 * 1024) {
    return `O arquivo tem ${(tamanho / 1024 / 1024).toFixed(1)} MB. O limite é ${BANNER_ANIMADO_MAX_MB} MB, para não pesar na loja.`
  }
  if (!/<(html|body|div|section|canvas|svg|style|script|img|video)[\s>]/i.test(html)) {
    return 'Este arquivo não parece ser uma página HTML.'
  }
  const semScripts = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1')
  for (const [tag] of semScripts.matchAll(/<(?:img|script|link|source|video|audio)\b[^>]*>/gi)) {
    const alvo = tag.match(/\s(?:src|href)\s*=\s*["']?([^"'\s>]+)/i)?.[1]
    if (alvo && !/^(data:|https:|\/\/|#)/i.test(alvo)) {
      return `O arquivo usa "${alvo.slice(0, 60)}", que está fora dele. Imagens, fontes e códigos precisam estar dentro do próprio HTML.`
    }
  }
  return null
}
