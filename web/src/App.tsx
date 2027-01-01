import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './hooks/useAuth'
import { SubscriptionProvider } from './hooks/useSubscription'
import { OnboardingProvider } from './hooks/useOnboarding'
import { OnboardingGate } from './components/OnboardingGate'
import { EmpresaThemeProvider } from './hooks/useEmpresaTheme'
import { ProtectedRoute } from './components/ProtectedRoute'
import { SubscriptionGate } from './components/SubscriptionGate'
import { PlanFeatureGate } from './components/PlanFeatureGate'
import { ClienteOnly } from './components/ClienteOnly'
import { SuporteOnly } from './components/SuporteOnly'
import { AdminOnly } from './components/AdminOnly'
import { RegistroAcesso } from './components/RegistroAcesso'
import { MetaPixelAssinatura, MetaPixelPagina, MetaPixelRotas } from './components/MetaPixel'
import { ToastProvider } from './components/ui'
import { Login } from './pages/Login'
import { LandingPage } from './pages/LandingPage'
import { SaasAuthProvider } from './hooks/useSaasAuth'
import { SaasProtectedRoute } from './components/SaasProtectedRoute'
import { PlanosProvider } from './hooks/usePlanos'
import { getLojaSlugFromHostname, isLojaOnlineCustomDomainHost } from './lib/loja-online'
import { isPublicLegalPath, normalizePublicPath } from './lib/public-legal'

/*
 * Telas carregadas sob demanda: antes as 51 páginas iam num arquivo só (~1,5 MB de JS),
 * baixado e processado até para abrir só o PDV. Login e página inicial seguem no carregamento principal.
 */
const Cadastro = lazy(() => import('./pages/Cadastro').then((m) => ({ default: m.Cadastro })))
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })))
const PicosMovimento = lazy(() => import('./pages/PicosMovimento').then((m) => ({ default: m.PicosMovimento })))
const Produtos = lazy(() => import('./pages/Produtos').then((m) => ({ default: m.Produtos })))
const ProdutoCadastro = lazy(() => import('./pages/ProdutoCadastro').then((m) => ({ default: m.ProdutoCadastro })))
const CategoriasLayout = lazy(() => import('./pages/categorias/CategoriasLayout').then((m) => ({ default: m.CategoriasLayout })))
const CategoriasArvore = lazy(() => import('./pages/categorias/CategoriasArvore').then((m) => ({ default: m.CategoriasArvore })))
const MapaProdutosCategoria = lazy(() => import('./pages/categorias/MapaProdutosCategoria').then((m) => ({ default: m.MapaProdutosCategoria })))
const MarcasLayout = lazy(() => import('./pages/marcas/MarcasLayout').then((m) => ({ default: m.MarcasLayout })))
const MarcasLista = lazy(() => import('./pages/marcas/MarcasLista').then((m) => ({ default: m.MarcasLista })))
const MapaMarcasProdutos = lazy(() => import('./pages/marcas/MapaMarcasProdutos').then((m) => ({ default: m.MapaMarcasProdutos })))
const ImportarNota = lazy(() => import('./pages/ImportarNota').then((m) => ({ default: m.ImportarNota })))
const EstoqueBaixo = lazy(() => import('./pages/EstoqueBaixo').then((m) => ({ default: m.EstoqueBaixo })))
const Estoque = lazy(() => import('./pages/Estoque').then((m) => ({ default: m.Estoque })))
const ListaCompras = lazy(() => import('./pages/ListaCompras').then((m) => ({ default: m.ListaCompras })))
const Clientes = lazy(() => import('./pages/Clientes').then((m) => ({ default: m.Clientes })))
const Fornecedores = lazy(() => import('./pages/Fornecedores').then((m) => ({ default: m.Fornecedores })))
const Caixa = lazy(() => import('./pages/Caixa').then((m) => ({ default: m.Caixa })))
const Pdv = lazy(() => import('./pages/Pdv').then((m) => ({ default: m.Pdv })))
const Vendas = lazy(() => import('./pages/Vendas').then((m) => ({ default: m.Vendas })))
const Nfce = lazy(() => import('./pages/Nfce').then((m) => ({ default: m.Nfce })))
const Nfe = lazy(() => import('./pages/Nfe').then((m) => ({ default: m.Nfe })))
const NfeCriar = lazy(() => import('./pages/NfeCriar').then((m) => ({ default: m.NfeCriar })))
const FluxoCaixa = lazy(() => import('./pages/FluxoCaixa').then((m) => ({ default: m.FluxoCaixa })))
const ContasPagar = lazy(() => import('./pages/ContasPagar').then((m) => ({ default: m.ContasPagar })))
const ContasReceber = lazy(() => import('./pages/ContasReceber').then((m) => ({ default: m.ContasReceber })))
const ConfiguracoesSistema = lazy(() => import('./pages/ConfiguracoesSistema').then((m) => ({ default: m.ConfiguracoesSistema })))
const ConfigurarLoja = lazy(() => import('./pages/ConfigurarLoja').then((m) => ({ default: m.ConfigurarLoja })))
const CriarEmpresaSuporte = lazy(() => import('./pages/CriarEmpresaSuporte').then((m) => ({ default: m.CriarEmpresaSuporte })))
const EmpresasSuporte = lazy(() => import('./pages/EmpresasSuporte').then((m) => ({ default: m.EmpresasSuporte })))
const ConfiguracoesLoja = lazy(() => import('./pages/ConfiguracoesLoja').then((m) => ({ default: m.ConfiguracoesLoja })))
const ConfiguracoesNotasFiscais = lazy(() => import('./pages/ConfiguracoesNotasFiscais').then((m) => ({ default: m.ConfiguracoesNotasFiscais })))
const ConfiguracoesImpressoras = lazy(() => import('./pages/ConfiguracoesImpressoras').then((m) => ({ default: m.ConfiguracoesImpressoras })))
const ConfiguracoesContador = lazy(() => import('./pages/ConfiguracoesContador').then((m) => ({ default: m.ConfiguracoesContador })))
const ContadorApp = lazy(() => import('./pages/ContadorApp').then((m) => ({ default: m.ContadorApp })))
const ConfiguracoesApi = lazy(() => import('./pages/ConfiguracoesApi').then((m) => ({ default: m.ConfiguracoesApi })))
const DocsApiPage = lazy(() => import('./pages/DocsApiPage').then((m) => ({ default: m.DocsApiPage })))
const ProdutoSaude = lazy(() => import('./pages/ProdutoSaude').then((m) => ({ default: m.ProdutoSaude })))
const OrdensServico = lazy(() => import('./pages/ordens-servico/OrdensServico').then((m) => ({ default: m.OrdensServico })))
const OrdemServicoForm = lazy(() => import('./pages/ordens-servico/OrdemServicoForm').then((m) => ({ default: m.OrdemServicoForm })))
const OrdemServicoDetalhe = lazy(() => import('./pages/ordens-servico/OrdemServicoDetalhe').then((m) => ({ default: m.OrdemServicoDetalhe })))
const OrdemServicoPublica = lazy(() => import('./pages/ordens-servico/OrdemServicoPublica').then((m) => ({ default: m.OrdemServicoPublica })))
const ConfiguracoesOrdensServico = lazy(() => import('./pages/ordens-servico/ConfiguracoesOrdensServico').then((m) => ({ default: m.ConfiguracoesOrdensServico })))
const Etiquetas = lazy(() => import('./pages/Etiquetas').then((m) => ({ default: m.Etiquetas })))
const Usuarios = lazy(() => import('./pages/Usuarios').then((m) => ({ default: m.Usuarios })))
const ConfiguracoesUsuario = lazy(() => import('./pages/ConfiguracoesUsuario').then((m) => ({ default: m.ConfiguracoesUsuario })))
const Cashback = lazy(() => import('./pages/Cashback').then((m) => ({ default: m.Cashback })))
const Comissoes = lazy(() => import('./pages/Comissoes').then((m) => ({ default: m.Comissoes })))
const Demonstrativos = lazy(() => import('./pages/Demonstrativos').then((m) => ({ default: m.Demonstrativos })))
const QuemSomosPage = lazy(() => import('./pages/QuemSomosPage').then((m) => ({ default: m.QuemSomosPage })))
const ContatoPage = lazy(() => import('./pages/ContatoPage').then((m) => ({ default: m.ContatoPage })))
const PlanoDetalhePage = lazy(() => import('./pages/PlanoDetalhePage').then((m) => ({ default: m.PlanoDetalhePage })))
const PoliticaPrivacidadePage = lazy(() => import('./pages/PoliticaPrivacidadePage').then((m) => ({ default: m.PoliticaPrivacidadePage })))
const TermosServicoPage = lazy(() => import('./pages/TermosServicoPage').then((m) => ({ default: m.TermosServicoPage })))
const LojaOnlineConfig = lazy(() => import('./pages/LojaOnlineConfig').then((m) => ({ default: m.LojaOnlineConfig })))
const LojaOnlineAdminLayout = lazy(() => import('./pages/loja-online-admin/LojaOnlineAdminLayout').then((m) => ({ default: m.LojaOnlineAdminLayout })))
const LojaOnlineApp = lazy(() => import('./pages/LojaOnlineApp').then((m) => ({ default: m.LojaOnlineApp })))
const LojaOnlinePathWrapper = lazy(() => import('./pages/LojaOnlineApp').then((m) => ({ default: m.LojaOnlinePathWrapper })))
const Assinatura = lazy(() => import('./pages/Assinatura').then((m) => ({ default: m.Assinatura })))
const Onboarding = lazy(() => import('./pages/Onboarding').then((m) => ({ default: m.Onboarding })))
const SaasLogin = lazy(() => import('./pages/saas/SaasLogin').then((m) => ({ default: m.SaasLogin })))
const SaasDashboard = lazy(() => import('./pages/saas/SaasDashboard').then((m) => ({ default: m.SaasDashboard })))
const SaasEmpresaDetalhe = lazy(() => import('./pages/saas/SaasEmpresaDetalhe').then((m) => ({ default: m.SaasEmpresaDetalhe })))
const SaasAnuais = lazy(() => import('./pages/saas/SaasAnuais').then((m) => ({ default: m.SaasAnuais })))
const SaasPlanos = lazy(() => import('./pages/saas/SaasPlanos').then((m) => ({ default: m.SaasPlanos })))

/** PDV e Dashboard são as telas mais abertas: baixa em segundo plano quando o navegador estiver ocioso. */
if (typeof window !== 'undefined') {
  const prefetch = () => {
    void import('./pages/Pdv')
    void import('./pages/Dashboard')
  }
  const w = window as Window & { requestIdleCallback?: (cb: () => void) => number }
  if (w.requestIdleCallback) w.requestIdleCallback(prefetch)
  else window.setTimeout(prefetch, 2000)
}

function RotaCarregando() {
  return <p className="rota-carregando">Carregando…</p>
}

function TenantRoute({
  children,
  adminOnly,
}: {
  children: React.ReactNode
  adminOnly?: boolean
}) {
  const inner = adminOnly ? <AdminOnly>{children}</AdminOnly> : children
  return (
    <ProtectedRoute>
      <OnboardingGate>
        <SubscriptionGate>
          <PlanFeatureGate>
            <ClienteOnly>{inner}</ClienteOnly>
          </PlanFeatureGate>
        </SubscriptionGate>
      </OnboardingGate>
    </ProtectedRoute>
  )
}

function SaasApp() {
  return (
    <HashRouter>
      <MetaPixelRotas />
      <ToastProvider>
        <PlanosProvider>
          <SaasAuthProvider>
            <Suspense fallback={<RotaCarregando />}>
<Routes>
              <Route path="/saas/login" element={<SaasLogin />} />
              <Route
                path="/saas"
                element={
                  <SaasProtectedRoute>
                    <SaasDashboard />
                  </SaasProtectedRoute>
                }
              />
              <Route
                path="/saas/anuais"
                element={
                  <SaasProtectedRoute>
                    <SaasAnuais />
                  </SaasProtectedRoute>
                }
              />
              <Route
                path="/saas/planos"
                element={
                  <SaasProtectedRoute>
                    <SaasPlanos />
                  </SaasProtectedRoute>
                }
              />
              <Route
                path="/saas/empresa/:id"
                element={
                  <SaasProtectedRoute>
                    <SaasEmpresaDetalhe />
                  </SaasProtectedRoute>
                }
              />
              <Route path="*" element={<Navigate to="/saas" replace />} />
            </Routes>
</Suspense>
          </SaasAuthProvider>
        </PlanosProvider>
      </ToastProvider>
    </HashRouter>
  )
}

/** O painel SaaS é outro app, escolhido ao carregar a página: vindo do site já aberto, recarrega para trocar. */
function AbrirPainelSaas() {
  useEffect(() => window.location.reload(), [])
  return <RotaCarregando />
}

function AdminApp() {
  return (
    <HashRouter>
      <MetaPixelRotas />
      <ToastProvider>
        <PlanosProvider>
          <AuthProvider>
          <OnboardingProvider>
          <SubscriptionProvider>
            <MetaPixelAssinatura />
            <RegistroAcesso />
            <EmpresaThemeProvider>
            <Suspense fallback={<RotaCarregando />}>
<Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/quem-somos" element={<QuemSomosPage />} />
              <Route path="/contato" element={<ContatoPage />} />
              <Route path="/planos/:id" element={<PlanoDetalhePage />} />
              <Route path="/politica-privacidade" element={<PoliticaPrivacidadePage />} />
              <Route path="/termos-servico" element={<TermosServicoPage />} />
              <Route path="/loja/:slug/*" element={<LojaOnlinePathWrapper />} />
              <Route path="/os/:token" element={<OrdemServicoPublica />} />
              <Route path="/login" element={<Login />} />
              <Route path="/cadastro" element={<Cadastro />} />
              <Route
                path="/onboarding"
                element={
                  <ProtectedRoute>
                    <ClienteOnly>
                      <Onboarding />
                    </ClienteOnly>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/assinatura"
                element={
                  <ProtectedRoute>
                    <OnboardingGate>
                      <ClienteOnly>
                        <Assinatura />
                      </ClienteOnly>
                    </OnboardingGate>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/configuracoes"
                element={
                  <ProtectedRoute>
                    <SuporteOnly>
                      <ConfiguracoesSistema />
                    </SuporteOnly>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/configuracoes/empresas"
                element={
                  <ProtectedRoute>
                    <SuporteOnly>
                      <EmpresasSuporte />
                    </SuporteOnly>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/configuracoes/nova-empresa"
                element={
                  <ProtectedRoute>
                    <SuporteOnly>
                      <CriarEmpresaSuporte />
                    </SuporteOnly>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/configuracoes/loja"
                element={
                  <ProtectedRoute>
                    <SuporteOnly>
                      <ConfigurarLoja />
                    </SuporteOnly>
                  </ProtectedRoute>
                }
              />
              <Route path="/loja-online" element={<TenantRoute adminOnly><LojaOnlineAdminLayout /></TenantRoute>}>
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path=":section" element={<LojaOnlineConfig />} />
              </Route>
              <Route path="/configuracoes-loja" element={<TenantRoute adminOnly><ConfiguracoesLoja /></TenantRoute>} />
              <Route
                path="/configuracoes-loja/notas-fiscais"
                element={<TenantRoute adminOnly><ConfiguracoesNotasFiscais /></TenantRoute>}
              />
              <Route
                path="/configuracoes-loja/impressoras"
                element={<TenantRoute adminOnly><ConfiguracoesImpressoras /></TenantRoute>}
              />
              <Route path="/configuracoes-loja/contador" element={<TenantRoute adminOnly><ConfiguracoesContador /></TenantRoute>} />
              <Route path="/configuracoes-loja/ordens-servico" element={<TenantRoute adminOnly><ConfiguracoesOrdensServico /></TenantRoute>} />
              <Route path="/configuracoes-loja/api" element={<TenantRoute adminOnly><ConfiguracoesApi /></TenantRoute>} />
              <Route path="/dashboard" element={<TenantRoute><Dashboard /></TenantRoute>} />
              <Route path="/dashboard/picos" element={<TenantRoute><PicosMovimento /></TenantRoute>} />
              <Route path="/produtos" element={<TenantRoute><Produtos /></TenantRoute>} />
              <Route path="/produtos/novo" element={<TenantRoute><ProdutoCadastro /></TenantRoute>} />
              <Route path="/produtos/:id" element={<TenantRoute><ProdutoCadastro /></TenantRoute>} />
              <Route path="/produtos/:id/visao" element={<TenantRoute><ProdutoSaude /></TenantRoute>} />
              <Route path="/categorias" element={<TenantRoute><CategoriasLayout /></TenantRoute>}>
                <Route index element={<CategoriasArvore />} />
                <Route path="mapa" element={<MapaProdutosCategoria />} />
              </Route>
              <Route path="/marcas" element={<TenantRoute><MarcasLayout /></TenantRoute>}>
                <Route index element={<MarcasLista />} />
                <Route path="mapa" element={<MapaMarcasProdutos />} />
              </Route>
              <Route path="/estoque" element={<TenantRoute><Estoque /></TenantRoute>} />
              <Route path="/estoque/baixo" element={<TenantRoute><EstoqueBaixo /></TenantRoute>} />
              <Route path="/estoque/importar-nota" element={<TenantRoute><ImportarNota /></TenantRoute>} />
              <Route path="/lista-compras" element={<TenantRoute><ListaCompras /></TenantRoute>} />
              <Route path="/clientes" element={<TenantRoute><Clientes /></TenantRoute>} />
              <Route path="/fornecedores" element={<TenantRoute><Fornecedores /></TenantRoute>} />
              <Route path="/usuarios" element={<TenantRoute><Usuarios /></TenantRoute>} />
              <Route path="/conta" element={<TenantRoute><ConfiguracoesUsuario /></TenantRoute>} />
              <Route path="/etiquetas" element={<TenantRoute><Etiquetas /></TenantRoute>} />
              <Route path="/caixa" element={<TenantRoute><Caixa /></TenantRoute>} />
              <Route path="/pdv" element={<TenantRoute><Pdv /></TenantRoute>} />
              <Route path="/ordens-servico" element={<TenantRoute><OrdensServico /></TenantRoute>} />
              <Route path="/ordens-servico/nova" element={<TenantRoute><OrdemServicoForm /></TenantRoute>} />
              <Route path="/ordens-servico/:id" element={<TenantRoute><OrdemServicoDetalhe /></TenantRoute>} />
              <Route path="/ordens-servico/:id/editar" element={<TenantRoute><OrdemServicoForm /></TenantRoute>} />
              <Route path="/vendas" element={<TenantRoute><Vendas /></TenantRoute>} />
              <Route path="/nfe" element={<TenantRoute><Nfe /></TenantRoute>} />
              <Route path="/nfe/criar" element={<TenantRoute><NfeCriar /></TenantRoute>} />
              <Route path="/nfce" element={<TenantRoute><Nfce /></TenantRoute>} />
              <Route path="/financeiro/fluxo-caixa" element={<TenantRoute><FluxoCaixa /></TenantRoute>} />
              <Route path="/financeiro/contas-pagar" element={<TenantRoute><ContasPagar /></TenantRoute>} />
              <Route path="/financeiro/contas-receber" element={<TenantRoute><ContasReceber /></TenantRoute>} />
              <Route path="/financeiro/cashback" element={<TenantRoute adminOnly><Cashback /></TenantRoute>} />
              <Route path="/financeiro/comissoes" element={<TenantRoute><Comissoes /></TenantRoute>} />
              <Route path="/financeiro/demonstrativos" element={<TenantRoute><Demonstrativos /></TenantRoute>} />
              <Route path="/saas/*" element={<AbrirPainelSaas />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
</Suspense>
            </EmpresaThemeProvider>
          </SubscriptionProvider>
          </OnboardingProvider>
        </AuthProvider>
        </PlanosProvider>
      </ToastProvider>
    </HashRouter>
  )
}

export default function App() {
  // Trocar só o #/contador na barra de endereço não recarrega a página: recarrega para abrir o portal.
  useEffect(() => {
    const noContador = window.location.hash.startsWith('#/contador')
    const aoMudar = () => {
      if (window.location.hash.startsWith('#/contador') !== noContador) window.location.reload()
    }
    window.addEventListener('hashchange', aoMudar)
    return () => window.removeEventListener('hashchange', aoMudar)
  }, [])
  const lojaSlug = getLojaSlugFromHostname()
  const customDomainHost =
    typeof window !== 'undefined' && isLojaOnlineCustomDomainHost(window.location.hostname)
      ? window.location.hostname
      : null
  const isSaasRoute =
    typeof window !== 'undefined' &&
    (window.location.hash.startsWith('#/saas') || window.location.pathname.startsWith('/saas'))

  if (lojaSlug) {
    return (
      <Suspense fallback={<RotaCarregando />}>
        <LojaOnlineApp slug={lojaSlug} mode="subdomain" />
      </Suspense>
    )
  }

  if (customDomainHost) {
    return (
      <Suspense fallback={<RotaCarregando />}>
        <LojaOnlineApp hostname={customDomainHost} mode="subdomain" />
      </Suspense>
    )
  }

  if (
    typeof window !== 'undefined' &&
    isPublicLegalPath(normalizePublicPath(window.location.pathname)) &&
    !window.location.hash.startsWith('#/')
  ) {
    return <LegalPublicApp />
  }

  if (isSaasRoute) {
    return <SaasApp />
  }

  if (typeof window !== 'undefined' && (window.location.pathname.startsWith('/contador') || window.location.hash.startsWith('#/contador'))) {
    return (
      <Suspense fallback={<RotaCarregando />}>
        <MetaPixelPagina rota="/contador" />
        <ContadorApp />
      </Suspense>
    )
  }

  return <AdminApp />
}

function LegalPublicApp() {
  return (
    <BrowserRouter>
      <MetaPixelRotas />
      <Suspense fallback={<RotaCarregando />}>
<Routes>
        <Route path="/politica-privacidade" element={<PoliticaPrivacidadePage />} />
        <Route path="/termos-servico" element={<TermosServicoPage />} />
        <Route path="/docs/api" element={<DocsApiPage />} />
        <Route path="*" element={<Navigate to="/politica-privacidade" replace />} />
      </Routes>
</Suspense>
    </BrowserRouter>
  )
}
