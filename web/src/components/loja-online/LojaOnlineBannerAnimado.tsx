import { useEffect, useState } from 'react'
import { isArquivoDeBannerAnimado } from '../../lib/loja-online-banner-animado'

const arquivos = new Map<string, Promise<string>>()

function carregarArquivo(url: string): Promise<string> {
  let p = arquivos.get(url)
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Banner animado não carregou (${r.status})`)
      return r.text()
    })
    p.catch(() => arquivos.delete(url))
    arquivos.set(url, p)
  }
  return p
}

/** Página externa roda na própria origem dela; da nossa origem, nunca (teria acesso à sessão da loja). */
function sandboxDaPagina(url: string): string {
  try {
    if (new URL(url, window.location.href).origin !== window.location.origin) {
      return 'allow-scripts allow-same-origin'
    }
  } catch {
    /* endereço inválido: fica no modo restrito */
  }
  return 'allow-scripts'
}

/**
 * Mostra um banner em HTML dentro de um iframe isolado, sem acesso à loja e sem poder navegar.
 * Arquivo enviado: o Storage entrega HTML como texto, então ele é baixado e montado via srcDoc.
 * O clique é do campo "Link ao clicar", que fica por cima.
 */
export function LojaOnlineBannerAnimado({
  pagina,
  imagem,
  className = 'loja-store-banner-player',
  oculto = false,
}: {
  pagina: string
  /** Imagem de reserva, se o arquivo não carregar. */
  imagem?: string | null
  className?: string
  oculto?: boolean
}) {
  const ehArquivo = isArquivoDeBannerAnimado(pagina)
  const [html, setHtml] = useState<string | null>(null)
  const [falhou, setFalhou] = useState(false)

  useEffect(() => {
    setHtml(null)
    setFalhou(false)
    if (!ehArquivo) return
    let cancelado = false
    carregarArquivo(pagina)
      .then((texto) => !cancelado && setHtml(texto))
      .catch(() => !cancelado && setFalhou(true))
    return () => {
      cancelado = true
    }
  }, [pagina, ehArquivo])

  const style = oculto ? { display: 'none' } : undefined
  if (falhou) {
    return imagem ? <img src={imagem} alt="" className="loja-store-carousel-img" style={style} /> : null
  }
  if (ehArquivo && html === null) return null

  return (
    <iframe
      className={`${className} loja-store-banner-animado`}
      title="Banner animado"
      style={style}
      tabIndex={-1}
      sandbox={ehArquivo ? 'allow-scripts' : sandboxDaPagina(pagina)}
      referrerPolicy="no-referrer"
      {...(ehArquivo ? { srcDoc: html ?? '' } : { src: pagina })}
    />
  )
}
