import { useEffect, useState } from 'react'
import {
  aoReabrirAvisoCookies,
  aplicarEscolhaCookies,
  CHAVE_COOKIES,
  lerEscolhaCookies,
  salvarEscolhaCookies,
  type EscolhaCookies,
} from '../lib/consentimento-cookies'

/** Aviso de cookies do site e do painel. As vitrines dos lojistas não usam o pixel do Agiliza nem este aviso. */
export function AvisoCookies() {
  const [aberto, setAberto] = useState(() => lerEscolhaCookies() === null)

  useEffect(() => aoReabrirAvisoCookies(() => setAberto(true)), [])

  // Escolha feita em outra aba vale aqui também.
  useEffect(() => {
    const aoMudar = (e: StorageEvent) => {
      if (e.key !== CHAVE_COOKIES) return
      aplicarEscolhaCookies()
      setAberto(lerEscolhaCookies() === null)
    }
    window.addEventListener('storage', aoMudar)
    return () => window.removeEventListener('storage', aoMudar)
  }, [])

  if (!aberto) return null

  const escolher = (escolha: EscolhaCookies) => {
    salvarEscolhaCookies(escolha)
    setAberto(false)
  }

  return (
    <section className="aviso-cookies" aria-label="Aviso de cookies">
      <p>
        Usamos armazenamento essencial para o site funcionar e, se você aceitar, cookies do Meta Pixel para medir
        nossos anúncios. Saiba mais na <a href="/politica-privacidade">Política de Privacidade</a>.
      </p>
      <div className="aviso-cookies__acoes">
        <button type="button" className="btn btn--outline btn--md" onClick={() => escolher('recusado')}>
          Recusar
        </button>
        <button type="button" className="btn btn--primary btn--md" onClick={() => escolher('aceito')}>
          Aceitar
        </button>
      </div>
    </section>
  )
}
