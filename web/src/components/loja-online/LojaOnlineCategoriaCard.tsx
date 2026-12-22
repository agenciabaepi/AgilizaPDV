import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FolderOpen } from 'lucide-react'
import type { LojaOnlineCategoria } from '../../lib/loja-online-types'
import { useLojaOnlineStore } from '../../hooks/useLojaOnlineStore'

/**
 * Foto (sem transparência) preenche o círculo; PNG/WebP recortado fica inteiro sobre o cinza.
 * Decide pelos quatro cantos da imagem. Se não der para ler, mantém o modo recortado.
 */
function useImagemOpaca(src: string | null | undefined): boolean {
  const jpeg = !!src && /^data:image\/jpe?g|\.jpe?g(\?|#|$)/i.test(src)
  const [opacaSrc, setOpacaSrc] = useState<string | null>(null)

  useEffect(() => {
    if (!src || jpeg) return
    let ativo = true
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 16
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(img, 0, 0, 16, 16)
      try {
        const cantos = [[0, 0], [15, 0], [0, 15], [15, 15]]
        const opaca = cantos.every(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3] > 250)
        if (ativo && opaca) setOpacaSrc(src)
      } catch {
        /* imagem de outro domínio sem CORS */
      }
    }
    img.src = src
    return () => {
      ativo = false
    }
  }, [src, jpeg])

  return jpeg || (!!src && opacaSrc === src)
}

/** Categoria estilo Joog: imagem dentro de um círculo. */
export function LojaOnlineCategoriaCard({ categoria }: { categoria: LojaOnlineCategoria }) {
  const { link } = useLojaOnlineStore()
  const href = `${link()}?categoria=${encodeURIComponent(categoria.id)}`
  const opaca = useImagemOpaca(categoria.imagem)

  return (
    <Link to={href} className="loja-joog-cat-card" aria-label={categoria.nome}>
      <span className="loja-joog-cat-circle" aria-hidden={!categoria.imagem}>
        {categoria.imagem ? (
          <img
            src={categoria.imagem}
            alt=""
            loading="lazy"
            decoding="async"
            className={`loja-joog-cat-img${opaca ? ' loja-joog-cat-img--foto' : ''}`}
          />
        ) : (
          <FolderOpen size={36} strokeWidth={1.25} className="loja-joog-cat-placeholder" />
        )}
      </span>
      <span className="loja-joog-cat-label">{categoria.nome}</span>
    </Link>
  )
}
