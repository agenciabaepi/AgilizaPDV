import React from 'react'
import ReactDOM from 'react-dom/client'
import {
  getLojaSlugFromHostname,
  isLojaOnlineCustomDomainHost,
} from './lib/loja-online'
import { applyLojaOnlineBrandBoot, peekLojaOnlineBrand } from './lib/loja-online-brand-boot'
import { startLojaOnlineStoreBoot } from './lib/loja-online-boot'
import { aplicarEscolhaCookies } from './lib/consentimento-cookies'
import { rastrearLead } from './lib/meta-pixel'
import { empresaEmVisualizacao, prepararVisualizacao } from './lib/visualizacao-loja'
import { isErroDeArquivoAntigo, recarregarAposDeploy } from './lib/reload-apos-deploy'

declare global {
  interface Window {
    /** Definidos pelo script do index.html. */
    __ABRIR_LANDING__?: boolean
    __LEAD_PENDENTE__?: boolean
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    if (recarregarAposDeploy()) event.preventDefault()
  })
}

function getLojaSlugFromLocation(): string | null {
  if (typeof window === 'undefined') return null
  const fromHost = getLojaSlugFromHostname(window.location.hostname)
  if (fromHost) return fromHost
  const hash = window.location.hash || ''
  const hashMatch = hash.match(/^#\/loja\/([^/?#]+)/)
  if (hashMatch?.[1]) {
    try {
      return decodeURIComponent(hashMatch[1])
    } catch {
      return hashMatch[1]
    }
  }
  const path = window.location.pathname || ''
  const pathMatch = path.match(/^\/loja\/([^/?#]+)/)
  if (pathMatch?.[1]) {
    try {
      return decodeURIComponent(pathMatch[1])
    } catch {
      return pathMatch[1]
    }
  }
  return null
}

function paintLojaBootShell(
  el: HTMLElement,
  brand: ReturnType<typeof peekLojaOnlineBrand>,
  fallbackTitle: string
) {
  if (el.querySelector('#loja-boot-shell')) return
  const title = brand?.title || fallbackTitle
  const logo = brand?.icon
    ? `<img class="boot-logo" src="${brand.icon.replace(/"/g, '&quot;')}" alt="" />`
    : `<span class="boot-title">${title.replace(/</g, '&lt;')}</span>`
  el.innerHTML =
    `<div id="loja-boot-shell" aria-busy="true" aria-label="Carregando a loja">` +
    `<div class="boot-header">${logo}</div>` +
    `<div class="boot-banner" aria-hidden="true"></div></div>`
}

const rootEl = document.getElementById('root')
if (!rootEl) {
  document.body.innerHTML =
    '<div style="padding:20px;font-family:sans-serif;">Erro: #root não encontrado.</div>'
} else {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : ''
  const hostSlug = getLojaSlugFromHostname(hostname)
  const pathSlug = getLojaSlugFromLocation()
  const customDomain = isLojaOnlineCustomDomainHost(hostname) ? hostname : null
  const isStorefrontHost = Boolean(hostSlug || customDomain)
  const isLojaRoute = Boolean(isStorefrontHost || pathSlug)
  const brandSlug = hostSlug || pathSlug
  const storeBrand = isLojaRoute
    ? peekLojaOnlineBrand({ slug: brandSlug, hostname: customDomain })
    : null

  if (storeBrand) {
    applyLojaOnlineBrandBoot(storeBrand)
  } else if (isLojaRoute) {
    document.title = brandSlug || hostname || 'Loja online'
  }

  // Fetch da loja em paralelo com o download do React — não espera o chunk.
  if (isLojaRoute) {
    startLojaOnlineStoreBoot({ slug: brandSlug, hostname: customDomain })
    paintLojaBootShell(rootEl, storeBrand, brandSlug || hostname || 'Loja online')
  } else {
    // Na landing, o topo que veio no index.html fica na tela até o React desenhar por cima.
    if (!window.__ABRIR_LANDING__) rootEl.innerHTML = ''
  }

  const root = ReactDOM.createRoot(rootEl)

  const bootStorefrontApp = () =>
    Promise.all([
      import('./index.css'),
      import('./pages/LojaOnlineApp'),
      import('./components/ErrorBoundary'),
    ]).then(([, mod, { ErrorBoundary }]) => {
      const { LojaOnlineApp } = mod
      return {
        ErrorBoundary,
        node: (
          <LojaOnlineApp
            slug={hostSlug ?? undefined}
            hostname={customDomain ?? undefined}
            mode="subdomain"
          />
        ),
      }
    })

  /** `/#/loja/:slug` sem carregar o painel admin inteiro. */
  const bootLojaPathApp = () =>
    Promise.all([
      import('./index.css'),
      import('./pages/LojaOnlineApp'),
      import('react-router-dom'),
      import('./components/ErrorBoundary'),
    ]).then(([, mod, rrd, { ErrorBoundary }]) => {
      const { HashRouter, Routes, Route, Navigate } = rrd
      const { LojaOnlinePathWrapper } = mod
      return {
        ErrorBoundary,
        node: (
          <HashRouter>
            <Routes>
              <Route path="/loja/:slug/*" element={<LojaOnlinePathWrapper />} />
              <Route path="*" element={<Navigate to={`/loja/${pathSlug}`} replace />} />
            </Routes>
          </HashRouter>
        ),
      }
    })

  const bootAdminApp = () =>
    Promise.all([
      import('./lib/web-electron-api'),
      // O tema do painel precisa entrar depois do index.css para sobrescrevê-lo.
      import('./index.css').then(() => import('./styles/neo-theme.css')),
      import('./App'),
      import('./components/ErrorBoundary'),
      import('./components/AvisoCookies'),
    ]).then(([api, , { default: App }, { ErrorBoundary }, { AvisoCookies }]) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(window as any).electronAPI = api.webElectronAPI
      return {
        ErrorBoundary,
        node: (
          <>
            <App />
            <AvisoCookies />
          </>
        ),
      }
    })

  // Pixel do Agiliza só no site e no painel, e só para quem aceitou os cookies; as vitrines usam o de cada loja.
  const verLoja = isLojaRoute ? null : empresaEmVisualizacao()
  if (!isLojaRoute && !verLoja) aplicarEscolhaCookies()
  if (window.__LEAD_PENDENTE__) rastrearLead()

  const boot = isStorefrontHost
    ? bootStorefrontApp()
    : pathSlug
      ? bootLojaPathApp()
      : verLoja
        ? prepararVisualizacao(verLoja).then(bootAdminApp)
        : bootAdminApp()

  boot
    .then(({ ErrorBoundary, node }) => {
      root.render(
        <React.StrictMode>
          <ErrorBoundary>{node}</ErrorBoundary>
        </React.StrictMode>
      )
    })
    .catch((e) => {
      if (isErroDeArquivoAntigo(e) && recarregarAposDeploy()) return
      const msg = e instanceof Error ? e.message : String(e)
      if (verLoja) {
        rootEl.textContent = msg
        rootEl.style.cssText = 'padding:48px 24px;text-align:center;font-family:sans-serif'
        return
      }
      rootEl.innerHTML = `<div style="padding:24px;background:#fff;color:#c00;font-family:monospace;white-space:pre-wrap;">Erro ao carregar o app:\n${msg}</div>`
      console.error(e)
    })
}
