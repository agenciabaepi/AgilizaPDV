import type { LojaOnlineBanner } from '../../lib/loja-online-types'
import { tamanhosDoMeio } from '../../lib/loja-online-banner-exibicao'
import { LojaOnlineBannerCarousel } from './LojaOnlineBannerCarousel'

/** Banners de ponta a ponta, abaixo da prateleira “Conheça nossos produtos”. */
export function LojaOnlineMidBanner({ banners }: { banners: LojaOnlineBanner[] }) {
  return (
    <div className="loja-home-mid-banner">
      <LojaOnlineBannerCarousel banners={banners} {...tamanhosDoMeio(banners)} prioritario={false} />
    </div>
  )
}
