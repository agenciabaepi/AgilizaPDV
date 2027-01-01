import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FolderOpen } from 'lucide-react'
import { imagemDaCategoria, lerIcone, type CategoriaIconesConfig } from '../../lib/icones-categoria'
import type { LojaOnlineCategoria } from '../../lib/loja-online-types'
import { useLojaOnlineStore } from '../../hooks/useLojaOnlineStore'

/**
 * Foto (sem transparência) preenche o círculo; PNG/WebP recortado fica inteiro, solto ou sobre o círculo.
 * Decide pelos quatro cantos da imagem. Se não der para ler, mantém o modo recortado.
 */
function useImagemOpaca(src: string | null | undefined): boolean {
  const jpeg = !!src && /^data:image\/jpe?g|\.jpe?g(\?|#|$)/i.test(src)
  const [opacaSrc, setOpacaSrc] = useState<string | null>(null)

  useEffect(() => {
    if (!src || jpeg || lerIcone(src)) return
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

/** Desenho da categoria (imagem + nome), igual na loja e na prévia do painel. */
export function CategoriaVisual({
  categoria,
  config,
  corLoja,
}: {
  categoria: Pick<LojaOnlineCategoria, 'nome' | 'imagem'>
  config: CategoriaIconesConfig
  corLoja: string | null | undefined
}) {
  const imagem = imagemDaCategoria(categoria, config, corLoja)
  const opaca = useImagemOpaca(imagem)
  const solta = config.fundo === 'sem' && !!imagem && !opaca

  return (
    <span className={`loja-joog-cat-card${config.tamanho === 'grande' ? ' loja-joog-cat-card--grande' : ''}`}>
      <span
        className={`loja-joog-cat-circle${solta ? ' loja-joog-cat-circle--sem' : ''}`}
        style={config.fundo === 'circulo' ? { background: config.corFundo } : undefined}
        aria-hidden
      >
        {imagem ? (
          <img
            src={imagem}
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
    </span>
  )
}

/** Categoria da faixa da home e das subcategorias. */
export function LojaOnlineCategoriaCard({ categoria }: { categoria: LojaOnlineCategoria }) {
  const { link, cardsConfig, corPrimaria } = useLojaOnlineStore()
  const href = `${link()}?categoria=${encodeURIComponent(categoria.id)}`

  return (
    <Link to={href} className="loja-joog-cat-link" aria-label={categoria.nome}>
      <CategoriaVisual categoria={categoria} config={cardsConfig.categoriaIcones} corLoja={corPrimaria} />
    </Link>
  )
}
