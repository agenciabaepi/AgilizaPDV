import type { LojaOnlineBanner, LojaOnlineBannerSlot, LojaOnlineBannerTamanho } from './loja-online-types'
import { getLojaOnlineBannerSpec, resolveLojaOnlineBannerTamanho } from './loja-online-types'
import { hasRestorableBannerStudio } from './loja-online-banner-studio'

export type BannerEncaixe = 'preencher' | 'inteira'
export type BannerFoco = { x: number; y: number }
export type BannerStatus = 'no-ar' | 'desligado' | 'agendado' | 'encerrado'
export type Moldura = { w: number; h: number }

export const BANNER_SEGUNDOS_IMAGEM = 5
/** Banner animado fica mais tempo: precisa de espaço para a animação acontecer. */
export const BANNER_SEGUNDOS_ANIMADO = 11
export const BANNER_SEGUNDOS_MIN = 2
export const BANNER_SEGUNDOS_MAX = 60

export function statusDoBanner(b: LojaOnlineBanner, agora = Date.now()): BannerStatus {
  if (b.ativo === false) return 'desligado'
  const fim = b.fim ? Date.parse(b.fim) : NaN
  if (!Number.isNaN(fim) && agora >= fim) return 'encerrado'
  const inicio = b.inicio ? Date.parse(b.inicio) : NaN
  if (!Number.isNaN(inicio) && agora < inicio) return 'agendado'
  return 'no-ar'
}

export function bannersNoAr(
  banners: LojaOnlineBanner[],
  slot: LojaOnlineBannerSlot,
  agora = Date.now()
): LojaOnlineBanner[] {
  return banners.filter((b) => (b.slot === 'meio' ? 'meio' : 'topo') === slot && statusDoBanner(b, agora) === 'no-ar')
}

/** O meio da home guarda o tamanho nos próprios banners; todos os de lá usam o mesmo. */
export function tamanhosDoMeio(banners: LojaOnlineBanner[]): {
  tamanho: LojaOnlineBannerTamanho
  tamanhoMobile: LojaOnlineBannerTamanho
} {
  const doMeio = banners.filter((b) => b.slot === 'meio')
  return {
    tamanho: resolveLojaOnlineBannerTamanho(doMeio.find((b) => b.tamanhoMeio)?.tamanhoMeio),
    tamanhoMobile: resolveLojaOnlineBannerTamanho(doMeio.find((b) => b.tamanhoMeioMobile)?.tamanhoMeioMobile),
  }
}

/** Tem versão pensada para o celular (o animado se ajusta sozinho). */
export function temVersaoCelular(b: LojaOnlineBanner): boolean {
  return Boolean(b.pagina || b.imagemMobile?.trim() || hasRestorableBannerStudio(b.studioMobile))
}

export function encaixeDoBanner(b: LojaOnlineBanner, isMobile: boolean): BannerEncaixe {
  if (!isMobile) return b.encaixe ?? 'preencher'
  // A arte larga do computador, cortada no formato do celular, perderia o texto: por padrão aparece inteira.
  return b.encaixeMobile ?? (temVersaoCelular(b) ? 'preencher' : 'inteira')
}

/** No celular, sem nenhuma arte própria, a área continua no formato do computador. */
export function celularSegueComputador(banners: LojaOnlineBanner[]): boolean {
  return !banners.some((b) => temVersaoCelular(b) || encaixeDoBanner(b, true) === 'preencher')
}

/**
 * Proporção da área dos banners: uma só para todos, para a página não pular na troca.
 * No celular, se nenhum banner tem versão própria, a área segue a proporção do computador.
 */
export function molduraDosBanners(
  banners: LojaOnlineBanner[],
  isMobile: boolean,
  tamanho: LojaOnlineBannerTamanho,
  tamanhoMobile: LojaOnlineBannerTamanho
): Moldura {
  return isMobile && !celularSegueComputador(banners)
    ? getLojaOnlineBannerSpec(tamanhoMobile, 'mobile').aspect
    : getLojaOnlineBannerSpec(tamanho).aspect
}

export function focoCss(foco: BannerFoco | null | undefined): string {
  return foco ? `${foco.x}% ${foco.y}%` : '50% 50%'
}

export function duracaoDoBannerMs(b: LojaOnlineBanner): number {
  const padrao = b.pagina ? BANNER_SEGUNDOS_ANIMADO : BANNER_SEGUNDOS_IMAGEM
  return (b.segundos ?? padrao) * 1000
}

/** Quanto da arte fica de fora ao preencher a área, e em que direção. */
export function corteDaArte(arte: Moldura, moldura: Moldura): { pct: number; onde: 'lados' | 'altura' } {
  const a = arte.w / arte.h
  const m = moldura.w / moldura.h
  const sobra = a > m ? 1 - m / a : 1 - a / m
  return { pct: Math.round(sobra * 100), onde: a > m ? 'lados' : 'altura' }
}

/** Tamanho de arte sugerido para envio, nítido em telas grandes. */
export function arteRecomendada(moldura: Moldura, isMobile: boolean): Moldura {
  const w = isMobile ? 1080 : 1920
  return { w, h: Math.round((w * moldura.h) / moldura.w) }
}
