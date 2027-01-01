import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { LojaOnlineBanner, LojaOnlineBannerTamanho } from '../../lib/loja-online-types'
import {
  isLojaOnlineBannerAdaptadoDoDesktop,
  resolveLojaOnlineBannerForViewport,
} from '../../lib/loja-online-types'
import { hasRestorableBannerStudio } from '../../lib/loja-online-banner-studio'
import { useIsMobile } from '../../hooks/useMediaQuery'
import { useLojaOnlineStore } from '../../hooks/useLojaOnlineStore'
import { LojaOnlineBannerAnimado } from './LojaOnlineBannerAnimado'
import { LojaOnlineBannerPlayer } from './LojaOnlineBannerPlayer'

const TEMPO_IMAGEM_MS = 5000
/** Banner animado fica mais tempo: precisa de espaço para a animação acontecer. */
const TEMPO_ANIMADO_MS = 11000

function BannerClickTarget({
  href,
  className,
}: {
  href: string
  className?: string
}) {
  const { link } = useLojaOnlineStore()
  const trimmed = href.trim()
  const isExternal = /^(https?:|mailto:|tel:)/i.test(trimmed)

  if (isExternal) {
    return (
      <a
        href={trimmed}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        aria-label="Abrir link do banner"
      />
    )
  }

  const path = trimmed.replace(/^\//, '')
  return <Link to={link(path)} className={className} aria-label="Abrir página do banner" />
}

export function LojaOnlineBannerCarousel({
  banners,
  tamanho = 'medio',
  tamanhoMobile = 'medio',
}: {
  banners: LojaOnlineBanner[]
  tamanho?: LojaOnlineBannerTamanho
  tamanhoMobile?: LojaOnlineBannerTamanho
}) {
  const [index, setIndex] = useState(0)
  const isMobile = useIsMobile()

  const [animadosVistos, setAnimadosVistos] = useState<string[]>([])
  const source: LojaOnlineBanner | undefined = banners[index] ?? banners[0]
  const sourceId = source?.id
  const sourceAnimado = Boolean(source?.pagina)

  useEffect(() => {
    if (banners.length <= 1) return
    const t = setTimeout(
      () => setIndex((i) => (i + 1) % banners.length),
      sourceAnimado ? TEMPO_ANIMADO_MS : TEMPO_IMAGEM_MS
    )
    return () => clearTimeout(t)
  }, [banners.length, index, sourceAnimado])

  // Depois de aberto, o banner animado fica montado (oculto) para não recarregar a cada volta.
  useEffect(() => {
    if (sourceId && sourceAnimado) {
      setAnimadosVistos((ids) => (ids.includes(sourceId) ? ids : [...ids, sourceId]))
    }
  }, [sourceId, sourceAnimado])

  if (!source) return null

  const adaptadoDoDesktop = isLojaOnlineBannerAdaptadoDoDesktop(source, isMobile)
  const current = resolveLojaOnlineBannerForViewport(source, isMobile)
  const isAnimado = Boolean(current.pagina)
  const isInteractive = isAnimado || hasRestorableBannerStudio(current.studio)
  const bannerHref = current.link?.trim() || ''

  // Sem arte mobile: mantém proporção do computador para não cortar a mesma imagem.
  const viewportTamanho = adaptadoDoDesktop
    ? (current.tamanho ?? tamanho)
    : isMobile
      ? tamanhoMobile
      : tamanho
  const useMobileAspect = isMobile && !adaptadoDoDesktop

  const content = isAnimado ? null : isInteractive ? (
    <LojaOnlineBannerPlayer
      banner={current}
      tamanho={viewportTamanho}
      variant={useMobileAspect ? 'mobile' : 'desktop'}
    />
  ) : (
    <img
      src={current.imagem}
      alt=""
      className="loja-store-carousel-img"
      // React 18 ainda não tipa fetchPriority; atributo HTML é lowercase
      {...{ fetchpriority: 'high' }}
      decoding="async"
    />
  )

  return (
    <section
      className={`loja-store-carousel loja-store-carousel--${viewportTamanho}${useMobileAspect ? ' loja-store-carousel--mobile' : ''}${adaptadoDoDesktop ? ' loja-store-carousel--adaptado' : ''}${!isInteractive ? ' loja-store-carousel--static' : ''}${isAnimado ? ' loja-store-carousel--animado' : ''}${bannerHref ? ' loja-store-carousel--clicavel' : ''}`}
      aria-label="Banners da loja"
    >
      {content}
      {banners.map((b) =>
        b.pagina && (b.id === source.id || animadosVistos.includes(b.id)) ? (
          <LojaOnlineBannerAnimado key={b.id} pagina={b.pagina} imagem={b.imagem} oculto={b.id !== source.id} />
        ) : null
      )}
      {bannerHref ? <BannerClickTarget href={bannerHref} className="loja-store-carousel-hit" /> : null}
      {banners.length > 1 && (
        <div className="loja-store-carousel-dots">
          {banners.map((b, i) => (
            <button
              key={b.id}
              type="button"
              className={i === index ? 'is-active' : ''}
              onClick={() => setIndex(i)}
              aria-label={`Banner ${i + 1}`}
            />
          ))}
        </div>
      )}
    </section>
  )
}
