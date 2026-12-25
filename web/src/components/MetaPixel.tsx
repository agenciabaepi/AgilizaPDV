import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useSubscription } from '../hooks/useSubscription'
import { registrarPageView } from '../lib/meta-pixel'
import { conferirPagamentoAssinatura } from '../lib/meta-pixel-assinatura'

/** PageView de tela sem roteador (portal do contador). */
export function MetaPixelPagina({ rota }: { rota: string }) {
  useEffect(() => registrarPageView(rota), [rota])
  return null
}

/** PageView a cada troca de rota. Fica dentro do roteador, fora das <Routes>. */
export function MetaPixelRotas() {
  const { pathname } = useLocation()
  // Vitrine de lojista aberta por dentro do painel: a visita é da loja, não da Agiliza.
  if (pathname.startsWith('/loja/')) return null
  return <MetaPixelPagina rota={pathname} />
}

/** Purchase / Subscribe quando o pagamento gerado neste navegador é confirmado, em qualquer tela do painel. */
export function MetaPixelAssinatura() {
  const { session } = useAuth()
  const { status } = useSubscription()
  const empresaId = session && !('suporte' in session) ? session.empresa_id : null

  useEffect(() => {
    if (empresaId && status) void conferirPagamentoAssinatura(empresaId, status)
  }, [empresaId, status])

  return null
}
