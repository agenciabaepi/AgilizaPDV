import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { LojaOnlineBanner, LojaOnlineBannerTamanho } from '../../lib/loja-online-types'
import { resolveLojaOnlineBannerForViewport } from '../../lib/loja-online-types'
import {
  celularSegueComputador,
  duracaoDoBannerMs,
  encaixeDoBanner,
  focoCss,
  molduraDosBanners,
  temVersaoCelular,
} from '../../lib/loja-online-banner-exibicao'
import { hasRestorableBannerStudio } from '../../lib/loja-online-banner-studio'
import { useIsMobile } from '../../hooks/useMediaQuery'
import { useLojaOnlineStore } from '../../hooks/useLojaOnlineStore'
import { LojaOnlineBannerAnimado } from './LojaOnlineBannerAnimado'
import { LojaOnlineBannerPlayer } from './LojaOnlineBannerPlayer'

/** Endereço da própria loja vira caminho interno, para abrir na mesma aba. */
function caminhoInterno(href: string): string | null {
  if (!/^https?:/i.test(href)) return /^(mailto:|tel:)/i.test(href) ? null : href.replace(/^\//, '')
  try {
    const url = new URL(href)
    if (url.host !== window.location.host || url.hash) return null
    return `${url.pathname.replace(/^\//, '')}${url.search}`
  } catch {
    return null
  }
}

function BannerClickTarget({ href }: { href: string }) {
  const { link } = useLojaOnlineStore()
  const caminho = caminhoInterno(href)

  if (caminho === null) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="loja-store-carousel-hit"
        aria-label="Abrir link do banner"
      />
    )
  }
  const to = caminho.startsWith('?') ? `${link()}${caminho}` : link(caminho)
  return <Link to={to} className="loja-store-carousel-hit" aria-label="Abrir página do banner" />
}

export type BannerPrevia = {
  isMobile: boolean
  /** Banner em exibição, escolhido no painel. */
  indice: number
  onIndice: (i: number) => void
}

export function LojaOnlineBannerCarousel({
  banners,
  tamanho = 'medio',
  tamanhoMobile = 'medio',
  prioritario = true,
  previa,
}: {
  banners: LojaOnlineBanner[]
  tamanho?: LojaOnlineBannerTamanho
  tamanhoMobile?: LojaOnlineBannerTamanho
  /** false = fora da primeira tela, carrega só ao chegar perto. */
  prioritario?: boolean
  /** No painel: troca manual, sem clique e sem o player do Banner Studio. */
  previa?: BannerPrevia
}) {
  const [indiceProprio, setIndiceProprio] = useState(0)
  const telaMobile = useIsMobile()
  const isMobile = previa ? previa.isMobile : telaMobile
  const pedido = previa ? previa.indice : indiceProprio
  const index = pedido >= 0 && pedido < banners.length ? pedido : 0
  const irPara = previa ? previa.onIndice : setIndiceProprio

  const [animadosVistos, setAnimadosVistos] = useState<string[]>([])
  const source: LojaOnlineBanner | undefined = banners[index]
  const sourceId = source?.id
  const sourceAnimado = Boolean(source?.pagina)
  const duracao = source ? duracaoDoBannerMs(source) : 0
  const automatico = !previa && banners.length > 1

  useEffect(() => {
    if (!automatico) return
    const t = setTimeout(() => setIndiceProprio((index + 1) % banners.length), duracao)
    return () => clearTimeout(t)
  }, [automatico, banners.length, index, duracao])

  // Depois de aberto, o banner animado fica montado (oculto) para não recarregar a cada volta.
  useEffect(() => {
    if (sourceId && sourceAnimado) {
      setAnimadosVistos((ids) => (ids.includes(sourceId) ? ids : [...ids, sourceId]))
    }
  }, [sourceId, sourceAnimado])

  if (!source) return null

  const moldura = molduraDosBanners(banners, isMobile, tamanho, tamanhoMobile)
  const current = resolveLojaOnlineBannerForViewport(source, isMobile)
  const isAnimado = Boolean(current.pagina)
  const comPlayer = !isAnimado && !previa && hasRestorableBannerStudio(current.studio)
  const inteira = encaixeDoBanner(source, isMobile && !celularSegueComputador(banners)) === 'inteira'
  const foco = isMobile ? source.focoMobile ?? (temVersaoCelular(source) ? null : source.foco) : source.foco
  const bannerHref = previa ? '' : current.link?.trim() || ''
  const carregamento = prioritario ? { fetchpriority: 'high' } : { loading: 'lazy' as const }

  return (
    <section
      className={`loja-store-carousel${!isAnimado && !comPlayer ? ' loja-store-carousel--imagem' : ''}${isAnimado ? ' loja-store-carousel--animado' : ''}`}
      style={{ aspectRatio: `${moldura.w} / ${moldura.h}` }}
      aria-label="Banners da loja"
    >
      {comPlayer ? (
        <LojaOnlineBannerPlayer
          banner={current}
          tamanho={current.tamanho ?? tamanho}
          variant={isMobile && temVersaoCelular(source) ? 'mobile' : 'desktop'}
        />
      ) : null}
      {!comPlayer && !isAnimado && current.imagem ? (
        <>
          {inteira ? <img src={current.imagem} alt="" aria-hidden className="loja-store-carousel-fundo" /> : null}
          <img
            key={`${source.id}-${current.imagem.length}`}
            src={current.imagem}
            alt=""
            className={`loja-store-carousel-img${inteira ? ' loja-store-carousel-img--inteira' : ''}`}
            style={inteira ? undefined : { objectPosition: focoCss(foco) }}
            decoding="async"
            // React 18 ainda não tipa fetchPriority; atributo HTML é lowercase
            {...carregamento}
          />
        </>
      ) : null}
      {banners.map((b) =>
        b.pagina && (b.id === source.id || animadosVistos.includes(b.id)) ? (
          <LojaOnlineBannerAnimado key={b.id} pagina={b.pagina} imagem={b.imagem} oculto={b.id !== source.id} />
        ) : null
      )}
      {bannerHref ? <BannerClickTarget href={bannerHref} /> : null}
      {banners.length > 1 && (
        <div className="loja-store-carousel-dots">
          {banners.map((b, i) => (
            <button
              key={b.id}
              type="button"
              className={i === index ? 'is-active' : ''}
              onClick={() => irPara(i)}
              aria-label={`Banner ${i + 1}`}
            />
          ))}
        </div>
      )}
    </section>
  )
}
