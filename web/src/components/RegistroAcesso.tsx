import { useEffect } from 'react'
import { useAuth } from '../hooks/useAuth'
import { registrarAcessoLoja } from '../lib/registro-acesso'

/** Avisa o servidor que a loja está usando o sistema (coluna "Último acesso" do painel SaaS). Não mostra nada. */
export function RegistroAcesso() {
  const { session } = useAuth()
  const empresaId = session != null && !('suporte' in session) ? session.empresa_id : null

  useEffect(() => {
    if (!empresaId) return
    const usar = () => registrarAcessoLoja(empresaId)
    usar()
    // O PDV fica aberto por dias: conta o uso de verdade, não só a abertura da página.
    window.addEventListener('pointerdown', usar, { passive: true })
    window.addEventListener('keydown', usar, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', usar)
      window.removeEventListener('keydown', usar)
    }
  }, [empresaId])

  return null
}
