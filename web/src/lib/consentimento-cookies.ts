/** Escolha do visitante no aviso de cookies. O Meta Pixel só carrega com "aceito". */
import { desligarMetaPixel, iniciarMetaPixel } from './meta-pixel'

export type EscolhaCookies = 'aceito' | 'recusado'

export const CHAVE_COOKIES = 'agiliza:cookies'
const EVENTO_REABRIR = 'agiliza:cookies:reabrir'

let emMemoria: EscolhaCookies | null = null

export function lerEscolhaCookies(): EscolhaCookies | null {
  try {
    const v = localStorage.getItem(CHAVE_COOKIES)
    if (v === 'aceito' || v === 'recusado') return v
  } catch {
    // Navegador sem localStorage: a escolha vale até fechar a página.
  }
  return emMemoria
}

/** Liga ou desliga o pixel conforme a escolha guardada. Sem escolha, nada carrega. */
export function aplicarEscolhaCookies(): void {
  if (lerEscolhaCookies() === 'aceito') iniciarMetaPixel()
  else desligarMetaPixel()
}

export function salvarEscolhaCookies(escolha: EscolhaCookies): void {
  emMemoria = escolha
  try {
    localStorage.setItem(CHAVE_COOKIES, escolha)
  } catch {
    // Vale a cópia em memória.
  }
  aplicarEscolhaCookies()
}

/** "Preferências de cookies" no rodapé: mostra o aviso de novo para mudar a escolha. */
export function reabrirAvisoCookies(): void {
  window.dispatchEvent(new Event(EVENTO_REABRIR))
}

export function aoReabrirAvisoCookies(fn: () => void): () => void {
  window.addEventListener(EVENTO_REABRIR, fn)
  return () => window.removeEventListener(EVENTO_REABRIR, fn)
}
