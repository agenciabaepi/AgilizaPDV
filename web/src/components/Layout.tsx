import { useState, useEffect, useRef, useMemo } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Package,
  Warehouse,
  PackageMinus,
  Users,
  Truck,
  Wallet,
  ShoppingCart,
  LogOut,
  Home,
  HandCoins,
  ChartNoAxesCombined,
  Settings,
  FileCheck,
  FileUp,
  Medal,
  Store,
  Menu,
  X,
  ChevronDown,
  User,
  ClipboardList,
  ArrowRightLeft,
  Receipt,
  Tag,
  Landmark,
  CreditCard,
  Clock,
  FileSpreadsheet,
  Printer,
  Plug,
  ListChecks,
  Wrench,
} from 'lucide-react'
import { IconeWhatsApp, SuporteWhatsApp } from './SuporteWhatsApp'
import { SUPORTE_WHATSAPP_URL } from '../lib/suporte'
import { useAuth } from '../hooks/useAuth'
import { useSubscription } from '../hooks/useSubscription'
import { useOsModulo } from '../hooks/useOsModulo'
import { useIsMobile } from '../hooks/useMediaQuery'
import { useEmpresaTheme } from '../hooks/useEmpresaTheme'
import { useLojaOnlinePedidosPendentes } from '../hooks/useLojaOnlinePedidosPendentes'
import { LojaOnlinePedidosNotificacao } from './LojaOnlinePedidosNotificacao'
import logoAgiliza from '../assets/logo-blue.svg'
import type { ModuloId } from '../lib/modulos'
import { isCapaPersonalizadaAtiva, parseModulos } from '../lib/modulos'
import { prefetchProdutosCatalogo } from '../lib/web-electron-api'
import { getLojaOnlineAdminPageTitle } from '../lib/loja-online-admin-nav'
import { lockDocumentScroll, unlockDocumentScroll } from '../lib/scroll-lock'

type TabId = 'inicio' | 'cadastro' | 'movimentacao' | 'financeiro' | 'pdv' | 'configuracoes' | 'loja-online' | 'ordens-servico'

const PATH_TO_MODULO: Record<string, ModuloId> = {
  '/configuracoes-loja': 'configuracoes',
  '/configuracoes-loja/notas-fiscais': 'configuracoes',
  '/configuracoes-loja/impressoras': 'configuracoes',
  '/configuracoes-loja/api': 'configuracoes',
  '/configuracoes-loja/contador': 'configuracoes',
  '/configuracoes-loja/ordens-servico': 'configuracoes',
  '/assinatura': 'configuracoes',
  '/loja-online': 'loja_online',
  '/loja-online/capas': 'capa_personalizada',
  '/dashboard': 'dashboard',
  '/dashboard/picos': 'dashboard',
  '/produtos': 'produtos',
  '/etiquetas': 'etiquetas',
  '/categorias': 'categorias',
  '/categorias/mapa': 'categorias',
  '/marcas': 'marcas',
  '/marcas/mapa': 'marcas',
  '/clientes': 'clientes',
  '/fornecedores': 'fornecedores',
  '/usuarios': 'usuarios',
  '/estoque': 'estoque',
  '/estoque/baixo': 'estoque',
  '/estoque/importar-nota': 'estoque',
  '/lista-compras': 'estoque',
  '/caixa': 'caixa',
  '/vendas': 'vendas',
  '/nfce': 'nfce',
  '/nfe': 'nfe',
  '/nfe/criar': 'nfe',
  '/financeiro/fluxo-caixa': 'fluxo_caixa',
  '/financeiro/contas-pagar': 'contas_pagar',
  '/financeiro/contas-receber': 'contas_receber',
  '/financeiro/cashback': 'cashback',
  '/financeiro/comissoes': 'comissoes',
  '/financeiro/demonstrativos': 'demonstrativos',
  '/pdv': 'pdv',
}

const MODULO_TO_PATH: Record<ModuloId, string> = {
  dashboard: '/dashboard',
  produtos: '/produtos',
  etiquetas: '/etiquetas',
  categorias: '/categorias',
  marcas: '/marcas',
  clientes: '/clientes',
  fornecedores: '/fornecedores',
  usuarios: '/usuarios',
  estoque: '/estoque',
  caixa: '/caixa',
  vendas: '/vendas',
  nfce: '/nfce',
  nfe: '/nfe',
  fluxo_caixa: '/financeiro/fluxo-caixa',
  contas_pagar: '/financeiro/contas-pagar',
  contas_receber: '/financeiro/contas-receber',
  cashback: '/financeiro/cashback',
  comissoes: '/financeiro/comissoes',
  demonstrativos: '/financeiro/demonstrativos',
  pdv: '/pdv',
  ordens_servico: '/ordens-servico',
  loja_online: '/loja-online',
  configuracoes: '/configuracoes-loja',
  capa_personalizada: '/loja-online/capas',
}

const MODULO_PRIORITY: ModuloId[] = [
  'dashboard',
  'pdv',
  'ordens_servico',
  'caixa',
  'vendas',
  'comissoes',
  'nfce',
  'nfe',
  'fluxo_caixa',
  'contas_pagar',
  'contas_receber',
  'cashback',
  'demonstrativos',
  'produtos',
  'estoque',
  'clientes',
  'fornecedores',
  'categorias',
  'marcas',
  'etiquetas',
  'usuarios',
  'loja_online',
  'configuracoes',
]

const tabs: { id: TabId; label: string; icon: React.ReactNode; path?: string; modulos: ModuloId[]; adminOnly?: boolean; shortcut?: string }[] = [
  { id: 'inicio', label: 'Início', icon: <Home size={20} strokeWidth={1.75} />, modulos: ['dashboard'], shortcut: 'F1' },
  { id: 'pdv', label: 'PDV', icon: <ShoppingCart size={20} strokeWidth={1.75} />, path: '/pdv', modulos: ['pdv'], shortcut: 'F2' },
  { id: 'ordens-servico', label: 'Ordens de serviço', icon: <Wrench size={20} strokeWidth={1.75} />, path: '/ordens-servico', modulos: ['ordens_servico'] },
  { id: 'cadastro', label: 'Cadastro', icon: <ClipboardList size={20} strokeWidth={1.75} />, modulos: ['produtos', 'etiquetas', 'categorias', 'marcas', 'clientes', 'fornecedores', 'usuarios'], shortcut: 'F3' },
  { id: 'movimentacao', label: 'Movimentação', icon: <ArrowRightLeft size={20} strokeWidth={1.75} />, modulos: ['estoque', 'caixa'], shortcut: 'F4' },
  { id: 'financeiro', label: 'Financeiro', icon: <Landmark size={20} strokeWidth={1.75} />, modulos: ['vendas', 'nfce', 'nfe', 'fluxo_caixa', 'contas_pagar', 'contas_receber', 'cashback', 'comissoes', 'demonstrativos'], shortcut: 'F5' },
  { id: 'loja-online', label: 'Loja online', icon: <Store size={20} strokeWidth={1.75} />, path: '/loja-online', modulos: ['loja_online'], adminOnly: true },
  { id: 'configuracoes', label: 'Configurações', icon: <Settings size={20} strokeWidth={1.75} />, path: '/configuracoes-loja', modulos: ['configuracoes'], adminOnly: true, shortcut: 'F6' },
]

const ribbonItems: Record<Exclude<TabId, 'pdv'>, { path: string; label: string; icon: React.ReactNode; modulo: ModuloId; adminOnly?: boolean }[]> = {
  inicio: [
    { path: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={20} strokeWidth={1.75} />, modulo: 'dashboard' },
    { path: '/dashboard/picos', label: 'Horários de pico', icon: <ChartNoAxesCombined size={20} strokeWidth={1.75} />, modulo: 'dashboard' },
  ],
  configuracoes: [
    { path: '/configuracoes-loja', label: 'Dados da loja', icon: <Settings size={20} strokeWidth={1.75} />, modulo: 'configuracoes', adminOnly: true },
    { path: '/configuracoes-loja/notas-fiscais', label: 'Notas fiscais', icon: <FileCheck size={20} strokeWidth={1.75} />, modulo: 'configuracoes', adminOnly: true },
    { path: '/configuracoes-loja/impressoras', label: 'Impressoras', icon: <Printer size={20} strokeWidth={1.75} />, modulo: 'configuracoes', adminOnly: true },
    { path: '/configuracoes-loja/ordens-servico', label: 'Ordens de serviço', icon: <Wrench size={20} strokeWidth={1.75} />, modulo: 'configuracoes', adminOnly: true },
    { path: '/configuracoes-loja/contador', label: 'Contador', icon: <Users size={20} strokeWidth={1.75} />, modulo: 'configuracoes', adminOnly: true },
    { path: '/configuracoes-loja/api', label: 'API', icon: <Plug size={20} strokeWidth={1.75} />, modulo: 'configuracoes', adminOnly: true },
    { path: '/assinatura', label: 'Assinatura', icon: <CreditCard size={20} strokeWidth={1.75} />, modulo: 'configuracoes', adminOnly: true },
  ],
  'ordens-servico': [
    { path: '/ordens-servico', label: 'Ordens de serviço', icon: <Wrench size={20} strokeWidth={1.75} />, modulo: 'ordens_servico' },
  ],
  'loja-online': [
    { path: '/loja-online/dashboard', label: 'Loja online', icon: <Store size={20} strokeWidth={1.75} />, modulo: 'loja_online', adminOnly: true },
  ],
  cadastro: [
    { path: '/produtos', label: 'Produto', icon: <Package size={20} strokeWidth={1.75} />, modulo: 'produtos' },
    { path: '/etiquetas', label: 'Etiquetas', icon: <Tag size={20} strokeWidth={1.75} />, modulo: 'etiquetas' },
    { path: '/categorias', label: 'Categoria', icon: <Tag size={20} strokeWidth={1.75} />, modulo: 'categorias' },
    { path: '/marcas', label: 'Marca', icon: <Medal size={20} strokeWidth={1.75} />, modulo: 'marcas' },
    { path: '/clientes', label: 'Cliente', icon: <Users size={20} strokeWidth={1.75} />, modulo: 'clientes' },
    { path: '/fornecedores', label: 'Fornecedor', icon: <Truck size={20} strokeWidth={1.75} />, modulo: 'fornecedores' },
    { path: '/usuarios', label: 'Usuários', icon: <Users size={20} strokeWidth={1.75} />, modulo: 'usuarios' },
  ],
  movimentacao: [
    { path: '/estoque', label: 'Estoque', icon: <Warehouse size={20} strokeWidth={1.75} />, modulo: 'estoque' },
    { path: '/estoque/baixo', label: 'Estoque baixo', icon: <PackageMinus size={20} strokeWidth={1.75} />, modulo: 'estoque' },
    { path: '/estoque/importar-nota', label: 'Importar nota (XML)', icon: <FileUp size={20} strokeWidth={1.75} />, modulo: 'estoque' },
    { path: '/lista-compras', label: 'Lista de compras', icon: <ListChecks size={20} strokeWidth={1.75} />, modulo: 'estoque' },
    { path: '/caixa', label: 'Caixa', icon: <Wallet size={20} strokeWidth={1.75} />, modulo: 'caixa' },
  ],
  financeiro: [
    { path: '/vendas', label: 'Vendas', icon: <Receipt size={20} strokeWidth={1.75} />, modulo: 'vendas' },
    { path: '/nfce', label: 'NFC-e', icon: <FileCheck size={20} strokeWidth={1.75} />, modulo: 'nfce' },
    { path: '/nfe', label: 'NF-e', icon: <FileCheck size={20} strokeWidth={1.75} />, modulo: 'nfe' },
    { path: '/financeiro/fluxo-caixa', label: 'Fluxo de caixa', icon: <ChartNoAxesCombined size={20} strokeWidth={1.75} />, modulo: 'fluxo_caixa' },
    { path: '/financeiro/contas-pagar', label: 'Contas a pagar', icon: <Wallet size={20} strokeWidth={1.75} />, modulo: 'contas_pagar' },
    { path: '/financeiro/contas-receber', label: 'Contas a receber', icon: <HandCoins size={20} strokeWidth={1.75} />, modulo: 'contas_receber' },
    { path: '/financeiro/cashback', label: 'Cashback', icon: <Wallet size={20} strokeWidth={1.75} />, modulo: 'cashback', adminOnly: true },
    { path: '/financeiro/comissoes', label: 'Comissões', icon: <HandCoins size={20} strokeWidth={1.75} />, modulo: 'comissoes' },
    { path: '/financeiro/demonstrativos', label: 'Demonstrativos', icon: <FileSpreadsheet size={20} strokeWidth={1.75} />, modulo: 'demonstrativos' },
  ],
}

type MarcaLojaCache = { logo: string | null; nome: string | null }

/** Logos maiores que isso (ex.: imagem em base64 muito pesada) não são guardados no navegador. */
const MARCA_LOJA_LOGO_MAX = 400_000

function marcaLojaCacheKey(empresaId: string): string {
  return `agiliza:marca-loja:${empresaId}`
}

function lerMarcaLojaCache(empresaId: string | null): MarcaLojaCache | null {
  if (!empresaId) return null
  try {
    const raw = localStorage.getItem(marcaLojaCacheKey(empresaId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<MarcaLojaCache>
    if (!parsed.logo && !parsed.nome) return null
    return { logo: parsed.logo ?? null, nome: parsed.nome ?? null }
  } catch {
    return null
  }
}

function gravarMarcaLojaCache(empresaId: string, marca: MarcaLojaCache): void {
  try {
    const logo = marca.logo && marca.logo.length <= MARCA_LOJA_LOGO_MAX ? marca.logo : null
    localStorage.setItem(marcaLojaCacheKey(empresaId), JSON.stringify({ logo, nome: marca.nome }))
  } catch {
    // Sem armazenamento disponível: só não guarda; o header continua funcionando.
  }
}

function resolveModuloFromPath(pathname: string): ModuloId | undefined {
  if (PATH_TO_MODULO[pathname]) return PATH_TO_MODULO[pathname]
  if (pathname.startsWith('/produtos/')) return 'produtos'
  if (pathname.startsWith('/loja-online')) return 'loja_online'
  if (pathname.startsWith('/ordens-servico')) return 'ordens_servico'
  if (pathname.startsWith('/configuracoes-loja') || pathname === '/assinatura') return 'configuracoes'
  return undefined
}

function getTabFromPath(pathname: string): TabId {
  if (pathname === '/pdv') return 'pdv'
  if (pathname.startsWith('/ordens-servico')) return 'ordens-servico'
  if (pathname === '/loja-online' || pathname.startsWith('/loja-online/')) return 'loja-online'
  if (pathname === '/configuracoes-loja' || pathname.startsWith('/configuracoes-loja/')) return 'configuracoes'
  if (pathname === '/assinatura') return 'configuracoes'
  if (pathname === '/dashboard' || pathname === '/dashboard/picos') return 'inicio'
  if (pathname.startsWith('/categorias')) return 'cadastro'
  if (pathname.startsWith('/marcas')) return 'cadastro'
  if (pathname.startsWith('/produtos')) return 'cadastro'
  if (['/etiquetas', '/clientes', '/fornecedores', '/usuarios'].includes(pathname)) return 'cadastro'
  if (['/estoque', '/estoque/baixo', '/estoque/importar-nota', '/lista-compras', '/caixa'].includes(pathname)) return 'movimentacao'
  if (['/vendas', '/nfce', '/nfe', '/nfe/criar', '/financeiro/fluxo-caixa', '/financeiro/contas-pagar', '/financeiro/contas-receber', '/financeiro/cashback', '/financeiro/comissoes', '/financeiro/demonstrativos'].includes(pathname))
    return 'financeiro'
  return 'inicio'
}

const TAB_SHORTCUTS: { key: string; tabId: TabId; path: string }[] = [
  { key: 'F1', tabId: 'inicio', path: '/dashboard' },
  { key: 'F2', tabId: 'pdv', path: '/pdv' },
  { key: 'F3', tabId: 'cadastro', path: '/produtos' },
  { key: 'F4', tabId: 'movimentacao', path: '/estoque' },
  { key: 'F5', tabId: 'financeiro', path: '/vendas' },
  { key: 'F6', tabId: 'configuracoes', path: '/configuracoes-loja' },
]

function isSubItemActive(pathname: string, itemPath: string): boolean {
  if (pathname === itemPath) return true
  if (itemPath === '/produtos' && pathname.startsWith('/produtos')) return true
  if (itemPath === '/categorias' && pathname.startsWith('/categorias')) return true
  if (itemPath === '/marcas' && pathname.startsWith('/marcas')) return true
  if (itemPath === '/ordens-servico' && pathname.startsWith('/ordens-servico')) return true
  return false
}

function getPageTitle(pathname: string): string {
  if (pathname === '/conta') return 'Minha conta'
  if (pathname === '/assinatura') return 'Assinatura'
  const lojaTitle = getLojaOnlineAdminPageTitle(pathname)
  if (lojaTitle) return lojaTitle
  for (const items of Object.values(ribbonItems)) {
    const match = items.find((item) => isSubItemActive(pathname, item.path))
    if (match) return match.label
  }
  const directTab = tabs.find((tab) => tab.path === pathname)
  if (directTab) return directTab.label
  const tab = tabs.find((t) => t.id === getTabFromPath(pathname))
  return tab?.label ?? 'Agiliza'
}

const bottomNavDefs: { id: TabId | 'menu'; label: string; icon: React.ReactNode; path?: string; modulo?: ModuloId; action?: 'menu' }[] = [
  { id: 'inicio', label: 'Início', icon: <Home size={22} strokeWidth={1.75} />, path: '/dashboard', modulo: 'dashboard' },
  { id: 'pdv', label: 'PDV', icon: <ShoppingCart size={22} strokeWidth={1.75} />, path: '/pdv', modulo: 'pdv' },
  { id: 'financeiro', label: 'Vendas', icon: <Receipt size={22} strokeWidth={1.75} />, path: '/vendas', modulo: 'vendas' },
  { id: 'menu', label: 'Menu', icon: <Menu size={22} strokeWidth={1.75} />, action: 'menu' },
]

function planAllowsPath(
  path: string,
  features: { notasFiscais: boolean; lojaOnline: boolean }
): boolean {
  if (
    !features.notasFiscais &&
    ['/nfce', '/nfe', '/nfe/criar', '/configuracoes-loja/notas-fiscais'].includes(path)
  ) {
    return false
  }
  if (!features.lojaOnline && (path === '/loja-online' || path.startsWith('/loja-online/'))) {
    return false
  }
  return true
}

function formatTrialHeaderText(diasRestantes: number | null | undefined, trialFim: string | null): string {
  if (diasRestantes != null && diasRestantes >= 0) {
    return `Modo teste — ${diasRestantes} dia${diasRestantes === 1 ? '' : 's'} restante${diasRestantes === 1 ? '' : 's'}`
  }
  if (trialFim) {
    const d = new Date(trialFim)
    if (!Number.isNaN(d.getTime())) {
      return `Modo teste até ${d.toLocaleDateString('pt-BR')}`
    }
  }
  return 'Modo teste'
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { session, logout } = useAuth()
  const { status: subscriptionStatus } = useSubscription()
  const { config: empresaConfig, setEmpresaIdForTheme } = useEmpresaTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const empresaId = session && 'empresa_id' in session ? session.empresa_id : null
  const currentTab = getTabFromPath(location.pathname)
  const isMobile = useIsMobile()
  const [sidebarExpanded, setSidebarExpanded] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [expandedTab, setExpandedTab] = useState<TabId | null>(null)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const pageTitle = getPageTitle(location.pathname)

  const userModulosJson = session && 'modulos_json' in session ? session.modulos_json : null
  const userModulos = userModulosJson != null && userModulosJson !== '' ? parseModulos(userModulosJson) : null
  const empresaModulos = empresaConfig ? parseModulos(empresaConfig.modulos_json) : null
  const modulos = userModulos ?? empresaModulos
  // OS só aparece se o admin ligou o módulo na loja; depois vale a permissão do usuário.
  const { ativo: osAtivo } = useOsModulo(empresaId)
  const usuarioPodeOs =
    (!!session && 'role' in session && session.role?.toLowerCase() === 'admin') || !userModulos || userModulos.ordens_servico
  const moduloEnabled = (id: ModuloId) => {
    if (id === 'dashboard') return true
    if (id === 'ordens_servico') return osAtivo && usuarioPodeOs
    if (!modulos) return true
    if (id === 'capa_personalizada') {
      return isCapaPersonalizadaAtiva(empresaId, empresaConfig?.modulos_json ?? null)
    }
    return modulos[id] !== false
  }
  const firstAllowedPath = (() => {
    for (const modulo of MODULO_PRIORITY) {
      if (moduloEnabled(modulo)) return MODULO_TO_PATH[modulo]
    }
    return '/dashboard'
  })()
  // Logo/nome da loja: usa a última marca salva neste navegador enquanto a configuração
  // não chega do banco, para não piscar "Minha loja" a cada recarregamento.
  const marcaCacheada = useMemo(() => lerMarcaLojaCache(empresaId), [empresaId])
  const [marcaDesistiuEspera, setMarcaDesistiuEspera] = useState(false)
  const configCarregada = empresaConfig != null
  const lojaLogo = (configCarregada ? empresaConfig?.logo?.trim() : marcaCacheada?.logo) || null
  const lojaNome = (configCarregada ? empresaConfig?.nome?.trim() : marcaCacheada?.nome) || 'Minha loja'
  const marcaCarregando = !configCarregada && !marcaCacheada && !marcaDesistiuEspera

  useEffect(() => {
    if (!empresaConfig || !empresaId) return
    gravarMarcaLojaCache(empresaId, { logo: empresaConfig.logo?.trim() || null, nome: empresaConfig.nome?.trim() || null })
  }, [empresaConfig, empresaId])

  useEffect(() => {
    if (configCarregada || marcaCacheada) return
    // Se a configuração não vier (erro/rede), mostra o nome padrão em vez de ficar carregando para sempre.
    const t = window.setTimeout(() => setMarcaDesistiuEspera(true), 4000)
    return () => window.clearTimeout(t)
  }, [configCarregada, marcaCacheada])

  const lojaIniciais = lojaNome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'L'

  useEffect(() => {
    setEmpresaIdForTheme(empresaId)
  }, [empresaId, setEmpresaIdForTheme])

  useEffect(() => {
    if (!empresaId) return
    prefetchProdutosCatalogo(empresaId)
  }, [empresaId])

  useEffect(() => {
    if (typeof window === 'undefined' || !window.electronAPI?.sync?.onSyncDataUpdated) return
    const unsub = window.electronAPI.sync.onSyncDataUpdated(() => {
      window.dispatchEvent(new CustomEvent('agiliza:syncDataUpdated'))
    })
    return () => {
      unsub?.()
    }
  }, [])

  useEffect(() => {
    if (!profileMenuOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (!profileMenuRef.current?.contains(e.target as Node)) setProfileMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [profileMenuOpen])

  const isPdvPage = location.pathname === '/pdv'
  const isDashboardPage = location.pathname === '/dashboard'
  const showBottomNav = isMobile && !isPdvPage
  const isAdmin = session && 'role' in session && session.role?.toLowerCase() === 'admin'
  const isSuporte = session != null && 'suporte' in session && session.suporte
  const planFeatures = {
    notasFiscais: isSuporte || (subscriptionStatus?.notasFiscais ?? false),
    lojaOnline: isSuporte || (subscriptionStatus?.lojaOnline ?? false),
  }
  const showLojaOnlinePedidosAlert = !!isAdmin && planFeatures.lojaOnline
  const { count: pedidosNotificacao, pedidos: pedidosNotificacaoLista, pulse: pedidosPulse, dismiss: dismissPedidoNotificacao } =
    useLojaOnlinePedidosPendentes(empresaId, showLojaOnlinePedidosAlert)
  const canManageAssinatura =
    session &&
    'role' in session &&
    ['admin', 'gerente'].includes((session.role ?? '').toLowerCase())

  const showTrialBanner =
    !isSuporte &&
    subscriptionStatus?.status === 'trial' &&
    !subscriptionStatus.bloqueado
  const trialBannerText = showTrialBanner
    ? formatTrialHeaderText(subscriptionStatus?.diasRestantes, subscriptionStatus?.trialFim ?? null)
    : ''
  const trialBannerShort =
    subscriptionStatus?.diasRestantes != null && subscriptionStatus.diasRestantes >= 0
      ? `Teste · ${subscriptionStatus.diasRestantes}d`
      : 'Modo teste'

  useEffect(() => {
    setMobileNavOpen(false)
    setExpandedTab(null)
    setSidebarExpanded(false)
  }, [location.pathname])

  useEffect(() => {
    if (!isMobile) {
      setMobileNavOpen(false)
    } else {
      setSidebarExpanded(false)
    }
    setExpandedTab(null)
  }, [isMobile])

  useEffect(() => {
    const lockScroll = (isMobile && mobileNavOpen) || (!isMobile && sidebarExpanded)
    if (!lockScroll) return
    lockDocumentScroll()
    return () => {
      unlockDocumentScroll()
    }
  }, [isMobile, mobileNavOpen, sidebarExpanded])

  const getRibbonForTab = (tabId: TabId) => {
    if (tabId === 'pdv') return []
    const base = ribbonItems[tabId] ?? []
    return (modulos ? base.filter((item) => moduloEnabled(item.modulo)) : base)
      .filter((item) => planAllowsPath(item.path, planFeatures))
      .filter((item) => {
        if (item.path === '/assinatura') return canManageAssinatura
        return !item.adminOnly || isAdmin
      })
  }

  const visibleTabs = (modulos
    ? tabs.filter((tab) => tab.modulos.some((m) => moduloEnabled(m)))
    : tabs.filter((tab) => tab.id !== 'ordens-servico' || moduloEnabled('ordens_servico'))
  )
    .filter((tab) => tab.id !== 'loja-online' || planFeatures.lojaOnline)
    .filter((tab) => !tab.adminOnly || isAdmin)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable) {
        return
      }
      // No PDV as teclas F são do próprio PDV (F2 pagamento, F3 finalizar, F4 produtos, F5 busca...).
      if (location.pathname === '/pdv') return
      const shortcut = TAB_SHORTCUTS.find((s) => s.key === e.key)
      if (!shortcut) return
      const tabVisible = visibleTabs.some((t) => t.id === shortcut.tabId)
      if (!tabVisible) return
      e.preventDefault()
      navigate(shortcut.path)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [navigate, visibleTabs, location.pathname])

  // Ao abrir o menu, já mostra os subitens do grupo da página atual.
  const navOpen = isMobile ? mobileNavOpen : sidebarExpanded
  useEffect(() => {
    if (!navOpen) return
    if (getRibbonForTab(currentTab).length > 1) setExpandedTab((prev) => prev ?? currentTab)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navOpen])

  const currentModulo = resolveModuloFromPath(location.pathname)
  useEffect(() => {
    // Módulo de OS desligado: a própria tela explica como ativar; aqui só barra quem não tem permissão.
    const semPermissao = currentModulo === 'ordens_servico' ? !usuarioPodeOs : modulos?.[currentModulo ?? 'dashboard'] === false
    if (currentModulo && currentModulo !== 'dashboard' && semPermissao) {
      if (location.pathname !== firstAllowedPath) {
        navigate(firstAllowedPath, { replace: true })
      }
    }
  }, [currentModulo, modulos, usuarioPodeOs, navigate, location.pathname, firstAllowedPath])

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const closeNav = () => {
    setMobileNavOpen(false)
    setExpandedTab(null)
    setSidebarExpanded(false)
  }

  const toggleDesktopSidebar = () => {
    setSidebarExpanded((open) => {
      if (open) setExpandedTab(null)
      return !open
    })
  }

  const handleTabClick = (tab: (typeof tabs)[number]) => {
    const items = getRibbonForTab(tab.id)
    if (items.length > 1) {
      if (!isMobile && !sidebarExpanded) {
        setSidebarExpanded(true)
        setExpandedTab(tab.id)
        return
      }
      setExpandedTab((prev) => (prev === tab.id ? null : tab.id))
      return
    }
    if (items.length === 1) {
      navigate(items[0].path)
      closeNav()
      return
    }
    if (tab.path) {
      navigate(tab.path)
      closeNav()
    }
  }

  const bottomNavItems = bottomNavDefs.filter((item) => {
    if (item.action === 'menu') return true
    if (item.modulo && !moduloEnabled(item.modulo)) return false
    if (item.id === 'inicio') return visibleTabs.some((t) => t.id === 'inicio')
    if (item.id === 'pdv') return visibleTabs.some((t) => t.id === 'pdv')
    if (item.id === 'financeiro') return visibleTabs.some((t) => t.id === 'financeiro')
    return true
  })

  const layoutClassName = [
    'app-layout',
    'app-layout-sidebar',
    sidebarExpanded && !isMobile ? 'app-layout-sidebar--expanded' : 'app-layout-sidebar--collapsed',
    // Desktop: o menu fica oculto e abre pelo ☰ por cima do conteúdo (como no celular).
    !isMobile ? 'app-layout-sidebar--hidden-rail' : '',
    isMobile ? 'app-layout-sidebar--mobile' : '',
    isMobile && mobileNavOpen ? 'app-layout-sidebar--nav-open' : '',
    showBottomNav ? 'app-layout-sidebar--bottom-nav' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={layoutClassName}>
      {((isMobile && mobileNavOpen) || (!isMobile && sidebarExpanded)) && (
        <button
          type="button"
          className="app-sidebar-backdrop"
          aria-label="Fechar menu"
          onClick={closeNav}
        />
      )}

      <div className="app-sidebar-slot">
        <aside className="app-sidebar">
          {(isMobile || sidebarExpanded) && (
            <div className="app-sidebar-brand">
              <Link to={firstAllowedPath} className="app-sidebar-loja" title={lojaNome} onClick={closeNav}>
                {marcaCarregando ? (
                  <span className="app-header-brand-skeleton" aria-label="Carregando a marca da loja" />
                ) : lojaLogo ? (
                  <img src={lojaLogo} alt={lojaNome} className="app-sidebar-loja-logo" />
                ) : (
                  <>
                    <span className="app-sidebar-loja-iniciais" aria-hidden>{lojaIniciais}</span>
                    <span className="app-sidebar-loja-nome">{lojaNome}</span>
                  </>
                )}
              </Link>
              <button type="button" className="app-sidebar-close" onClick={closeNav} aria-label="Fechar menu">
                <X size={20} strokeWidth={1.75} />
              </button>
            </div>
          )}

          <nav className="app-sidebar-nav" aria-label="Menu principal">
            {visibleTabs.map((tab) => {
              const isActive = currentTab === tab.id
              const hasChildren = getRibbonForTab(tab.id).length > 0
              const title = tab.shortcut ? `${tab.label} (${tab.shortcut})` : tab.label

              const showLabels = isMobile || sidebarExpanded
              const subItems = getRibbonForTab(tab.id)
              const hasSubmenu = subItems.length > 1
              const isSubExpanded = showLabels && hasSubmenu && expandedTab === tab.id
              const shortcutKbd =
                showLabels && !isMobile && tab.shortcut ? (
                  <kbd className="app-sidebar-item-kbd" aria-hidden="true">{tab.shortcut}</kbd>
                ) : null

              if (tab.path && !hasChildren) {
                return (
                  <Link
                    key={tab.id}
                    to={tab.id === 'loja-online' && pedidosNotificacao > 0 ? '/loja-online/pedidos' : tab.path}
                    className={`app-sidebar-item ${isActive ? 'app-sidebar-item--active' : ''} ${tab.id === 'pdv' ? 'app-sidebar-item--pdv' : ''}`}
                    title={title}
                    onClick={closeNav}
                  >
                    <span className="app-sidebar-item-icon">
                      {tab.icon}
                      {tab.id === 'loja-online' && pedidosNotificacao > 0 && (
                        <span className="app-sidebar-item-badge" aria-hidden>
                          {pedidosNotificacao > 99 ? '99+' : pedidosNotificacao}
                        </span>
                      )}
                    </span>
                    {showLabels && (
                      <>
                        <span className="app-sidebar-item-label">{tab.label}</span>
                        {tab.id === 'loja-online' && pedidosNotificacao > 0 && (
                          <span className="app-sidebar-item-count">{pedidosNotificacao}</span>
                        )}
                        {shortcutKbd}
                      </>
                    )}
                  </Link>
                )
              }

              return (
                <div key={tab.id} className="app-sidebar-item-group">
                  <button
                    type="button"
                    className={`app-sidebar-item ${isActive ? 'app-sidebar-item--active' : ''} ${isSubExpanded ? 'app-sidebar-item--expanded' : ''}`}
                    title={title}
                    onClick={() => handleTabClick(tab)}
                    aria-expanded={hasSubmenu ? isSubExpanded : undefined}
                    aria-haspopup={hasSubmenu ? 'menu' : undefined}
                  >
                    <span className="app-sidebar-item-icon">{tab.icon}</span>
                    {showLabels && (
                      <>
                        <span className="app-sidebar-item-label">{tab.label}</span>
                        {shortcutKbd}
                        {hasSubmenu && (
                          <ChevronDown size={16} className={`app-sidebar-item-chevron ${isSubExpanded ? 'app-sidebar-item-chevron--open' : ''}`} />
                        )}
                      </>
                    )}
                  </button>
                  {isSubExpanded && subItems.length > 0 && (
                    <div className="app-sidebar-subnav" role="menu">
                      {subItems.map((item) => (
                        <Link
                          key={item.path}
                          to={item.path}
                          role="menuitem"
                          className={`app-sidebar-subnav-item ${isSubItemActive(location.pathname, item.path) ? 'app-sidebar-subnav-item--active' : ''}`}
                          onClick={closeNav}
                        >
                          <span className="app-sidebar-subnav-item-icon">{item.icon}</span>
                          <span className="app-sidebar-subnav-item-label">{item.label}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </nav>

          <div className="app-sidebar-footer">
            <div className="app-sidebar-system">
              <img src={logoAgiliza} alt="Agiliza" className="app-sidebar-system-logo" />
            </div>
          </div>
        </aside>
      </div>

      <div className="app-shell">
        <header className="app-header">
          <div className="app-header-left">
            {!isMobile ? (
              <button
                type="button"
                className="app-header-menu-btn"
                onClick={toggleDesktopSidebar}
                aria-label={
                  sidebarExpanded
                    ? 'Fechar menu'
                    : pedidosNotificacao > 0
                      ? `Abrir menu (${pedidosNotificacao} pedido${pedidosNotificacao === 1 ? '' : 's'} pendente${pedidosNotificacao === 1 ? '' : 's'} na loja online)`
                      : 'Abrir menu'
                }
                aria-expanded={sidebarExpanded}
              >
                {sidebarExpanded ? <X size={22} strokeWidth={1.75} /> : <Menu size={22} strokeWidth={1.75} />}
                {!sidebarExpanded && pedidosNotificacao > 0 && (
                  <span className="app-header-menu-badge" aria-hidden="true">
                    {pedidosNotificacao > 99 ? '99+' : pedidosNotificacao}
                  </span>
                )}
              </button>
            ) : (
              !showBottomNav && (
                <button
                  type="button"
                  className="app-header-menu-btn"
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="Abrir menu"
                >
                  <Menu size={22} strokeWidth={1.75} />
                </button>
              )
            )}
            {/* O logo da empresa fica só no topo do menu lateral. */}
            {isMobile && <h1 className="app-header-title">{pageTitle}</h1>}
          </div>
          <div className="app-header-center">
            {showTrialBanner && (
              canManageAssinatura ? (
                <Link to="/assinatura" className="app-header-trial" title={trialBannerText}>
                  <Clock size={15} strokeWidth={2} aria-hidden />
                  <span className="app-header-trial__text app-header-trial__text--full">{trialBannerText}</span>
                  <span className="app-header-trial__text app-header-trial__text--short">{trialBannerShort}</span>
                </Link>
              ) : (
                <div className="app-header-trial app-header-trial--static" title={trialBannerText}>
                  <Clock size={15} strokeWidth={2} aria-hidden />
                  <span className="app-header-trial__text app-header-trial__text--full">{trialBannerText}</span>
                  <span className="app-header-trial__text app-header-trial__text--short">{trialBannerShort}</span>
                </div>
              )
            )}
          </div>
          <div className="app-header-right">
            <div className="app-header-profile" ref={profileMenuRef}>
              <button
                type="button"
                className="app-header-profile-btn"
                onClick={() => setProfileMenuOpen((open) => !open)}
                aria-label="Menu do usuário"
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
              >
                <User size={20} strokeWidth={1.75} />
              </button>
              {profileMenuOpen && (
                <div className="app-header-profile-menu" role="menu">
                  <button
                    type="button"
                    className="app-header-profile-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false)
                      navigate('/conta')
                    }}
                  >
                    <Settings size={16} strokeWidth={1.75} />
                    Minha conta
                  </button>
                  {canManageAssinatura && (
                    <button
                      type="button"
                      className="app-header-profile-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false)
                        navigate('/assinatura')
                      }}
                    >
                      <CreditCard size={16} strokeWidth={1.75} />
                      Assinatura
                    </button>
                  )}
                  <a
                    className="app-header-profile-menu-item"
                    role="menuitem"
                    href={SUPORTE_WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setProfileMenuOpen(false)}
                  >
                    <IconeWhatsApp size={16} />
                    Suporte
                  </a>
                  <div className="app-header-profile-menu-divider" aria-hidden="true" />
                  <button
                    type="button"
                    className="app-header-profile-menu-item app-header-profile-menu-item--danger"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false)
                      void handleLogout()
                    }}
                  >
                    <LogOut size={16} strokeWidth={1.75} />
                    Sair
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main
          className={`app-main ${isPdvPage ? 'app-main--pdv' : ''} ${isDashboardPage ? 'app-main--dashboard' : ''} ${showBottomNav ? 'app-main--bottom-nav' : ''}`}
        >
          {!isSuporte && subscriptionStatus?.somenteLeitura && (
            <div className="aviso-somente-leitura" role="status">
              <span>
                <strong>Acesso somente leitura.</strong> Há um pagamento em aberto ou em revisão no seu plano anual.
              </span>
              {canManageAssinatura && location.pathname !== '/assinatura' && <Link to="/assinatura">Regularizar</Link>}
            </div>
          )}
          <div className="page-content">{children}</div>
        </main>

        {/* No PDV o botão cobriria o fechamento da venda; lá o suporte fica no menu do usuário. */}
        {!isPdvPage && <SuporteWhatsApp acimaDoMenu={showBottomNav} />}

        {showBottomNav && (
          <nav className="app-bottom-nav" aria-label="Navegação rápida">
            {bottomNavItems.map((item) => {
              if (item.action === 'menu') {
                const isMenuActive = mobileNavOpen
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`app-bottom-nav-item ${isMenuActive ? 'app-bottom-nav-item--active' : ''}`}
                    onClick={() => setMobileNavOpen(true)}
                    aria-label={item.label}
                  >
                    <span className="app-bottom-nav-item-icon">{item.icon}</span>
                    <span className="app-bottom-nav-item-label">{item.label}</span>
                  </button>
                )
              }
              const isActive = item.path ? isSubItemActive(location.pathname, item.path) || location.pathname === item.path : false
              return (
                <Link
                  key={item.id}
                  to={item.path!}
                  className={`app-bottom-nav-item ${isActive ? 'app-bottom-nav-item--active' : ''}`}
                  aria-label={item.label}
                >
                  <span className="app-bottom-nav-item-icon">{item.icon}</span>
                  <span className="app-bottom-nav-item-label">{item.label}</span>
                </Link>
              )
            })}
          </nav>
        )}

        {showLojaOnlinePedidosAlert && (
          <LojaOnlinePedidosNotificacao
            pedidos={pedidosNotificacaoLista}
            pulse={pedidosPulse}
            onDismiss={dismissPedidoNotificacao}
          />
        )}
      </div>
    </div>
  )
}
