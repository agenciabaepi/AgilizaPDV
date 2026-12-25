/**
 * Meta Pixel da Agiliza (landing, login, cadastro e área logada).
 *
 * O ID vem de NEXT_PUBLIC_META_PIXEL_ID. Sem ele, nada carrega e todas as funções abaixo não fazem nada.
 * As vitrines dos lojistas não passam por aqui: cada uma usa o pixel da própria loja (LojaOnlineAnalytics).
 */
const PIXEL_ID = String(import.meta.env.NEXT_PUBLIC_META_PIXEL_ID ?? '').trim()

type EventoMeta = 'PageView' | 'Lead' | 'CompleteRegistration' | 'StartTrial' | 'Purchase' | 'Subscribe'

let iniciado = false
let ultimaRota: string | null = null

/** Só há pixel ativo depois de iniciarMetaPixel() com um ID válido. */
export function metaPixelAtivo(): boolean {
  return iniciado
}

/** Código base oficial da Meta. Chamado uma vez, na abertura do site/painel (main.tsx). */
export function iniciarMetaPixel(): void {
  if (iniciado || typeof window === 'undefined' || !/^\d+$/.test(PIXEL_ID)) return
  try {
    if (!window.fbq) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const n: any = function (...args: unknown[]) {
        if (n.callMethod) n.callMethod(...args)
        else n.queue.push(args)
      }
      window.fbq = n
      if (!window._fbq) window._fbq = n
      n.push = n
      n.loaded = true
      n.version = '2.0'
      n.queue = []
      // O script da Meta também contaria a troca de rota sozinho; o PageView sai só de registrarPageView().
      n.disablePushState = true
      const s = document.createElement('script')
      s.async = true
      s.src = 'https://connect.facebook.net/en_US/fbevents.js'
      document.head.appendChild(s)
    }
    // Sem eventos automáticos: textos de botões do painel (que podem ter dados de clientes) não vão para a Meta.
    window.fbq?.('set', 'autoConfig', false, PIXEL_ID)
    window.fbq?.('init', PIXEL_ID)
    iniciado = true
  } catch {
    // O rastreamento nunca pode impedir o sistema de abrir.
  }
}

export function rastrearMeta(evento: EventoMeta, dados?: { value: number; currency: 'BRL' }): void {
  if (!iniciado) return
  try {
    if (dados) window.fbq?.('track', evento, dados)
    else window.fbq?.('track', evento)
  } catch {
    // Idem: falha no pixel não interfere em cadastro, login ou pagamento.
  }
}

/** Um PageView por troca de rota (ignora a repetição da mesma rota em nova renderização). */
export function registrarPageView(rota: string): void {
  if (rota === ultimaRota) return
  ultimaRota = rota
  rastrearMeta('PageView')
}

const CHAVE_LEAD = 'agiliza:meta-pixel:lead'
let leadEnviado = false

/** Clique no teste grátis da landing: um Lead por visita, mesmo que a pessoa volte e clique de novo. */
export function rastrearLead(): void {
  if (!iniciado || leadEnviado) return
  try {
    if (sessionStorage.getItem(CHAVE_LEAD)) return
    sessionStorage.setItem(CHAVE_LEAD, '1')
  } catch {
    // Sem sessionStorage, vale o controle em memória.
  }
  leadEnviado = true
  rastrearMeta('Lead')
}
