import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { useAuth } from '../hooks/useAuth'
import { useEmpresaTheme } from '../hooks/useEmpresaTheme'
import { useSyncDataRefresh } from '../hooks/useSyncDataRefresh'
import {
  filtrarUsuariosVendedores,
  usuarioLogadoPodeVender,
  usuarioPodeSerVendedor,
} from '../lib/usuario-vendedor'
import { cupomFiscalAutoAtivo, deveEmitirCupomFiscalAutomatico } from '../lib/cupom-fiscal-auto'
import { aquecerEmissaoNfce, peekProdutosCatalogo } from '../lib/web-electron-api'
import { ProdutoMiniatura } from '../components/ProdutoMiniatura'
import { impressaoDiretaAtiva } from '../lib/impressao-agente'
import { fetchProdutoVariacoesFilhos } from '../lib/produto-variacoes-api'
import { labelCombinacao, parseVariacaoEixos, parseVariacaoValores } from '../lib/produto-variacoes'
import { acharClientePorDocumento, filtrarClientes } from '../lib/busca-cliente'
import type { Produto, Caixa, Cliente, Usuario, CaixaResumoFechamento, VendaComNfce, VendaDetalhes, EmpresaConfig } from '../vite-env'
import { PageTitle, Button, Alert, Select, Dialog, ConfirmDialog, useOperationToast, Input, CampoNumero } from '../components/ui'
import {
  Printer, Search, Package, User, CreditCard, Banknote, QrCode, CircleDollarSign,
  FileCheck, Gift, Calendar, MoreVertical, Plus, X, ShoppingCart, ArrowDownCircle, Receipt,
  Trash2, Pencil, Percent, Lock, Unlock, Eye, Wallet, Check, ChevronLeft, Minus, LayoutGrid,
  RotateCcw,
} from 'lucide-react'
import { lerNumero, limparNumero, selecionarAoFocar, textoNumero } from '../lib/numero-br'
import { PdvClienteRapido } from '../components/PdvClienteRapido'
import { PdvParcelasDialog, type Parcelamento } from '../components/PdvParcelasDialog'
import { gerarParcelas, VENDA_PRAZO_PADRAO, type VendaPrazoConfig } from '../lib/parcelas'
import { PdvDevolucaoDialog } from '../components/PdvDevolucaoDialog'
import { PdvResumoDia } from '../components/PdvResumoDia'

type ItemEditTipo = 'preco' | 'desconto_pct' | 'desconto_val'

type CartItem = {
  /** Cada lançamento é uma linha própria, mesmo que o produto se repita. */
  linha_id: string
  produto_id: string
  codigo_barras: string | null
  descricao: string
  preco_unitario: number
  quantidade: number
  desconto: number
  imagem: string | null
}

type PaymentRow = {
  forma: 'DINHEIRO' | 'PIX' | 'DEBITO' | 'CREDITO' | 'OUTROS' | 'CASHBACK' | 'A_PRAZO'
  valor: number
}

function getHojeRange(): { dataInicio: string; dataFim: string } {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
  return { dataInicio: start.toISOString(), dataFim: end.toISOString() }
}

function formatMoney(value: number): string {
  return `R$ ${(Number(value) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function labelHoje(): string {
  return new Date().toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
}

const FORMAS: {
  value: PaymentRow['forma']
  label: string
  icon: React.ReactNode
  shortcut?: string
  tone: 'dinheiro' | 'pix' | 'credito' | 'debito' | 'outros' | 'prazo' | 'cashback'
}[] = [
  { value: 'DINHEIRO', label: 'Dinheiro', icon: <Banknote size={22} strokeWidth={1.75} />, shortcut: '1', tone: 'dinheiro' },
  { value: 'PIX', label: 'Pix', icon: <QrCode size={22} strokeWidth={1.75} />, shortcut: '2', tone: 'pix' },
  { value: 'CREDITO', label: 'Crédito', icon: <CreditCard size={22} strokeWidth={1.75} />, shortcut: '3', tone: 'credito' },
  { value: 'DEBITO', label: 'Débito', icon: <Wallet size={22} strokeWidth={1.75} />, shortcut: '4', tone: 'debito' },
  { value: 'OUTROS', label: 'Outros', icon: <CircleDollarSign size={22} strokeWidth={1.75} />, shortcut: '5', tone: 'outros' },
  { value: 'A_PRAZO', label: 'A prazo', icon: <Calendar size={22} strokeWidth={1.75} />, shortcut: 'Alt+6', tone: 'prazo' },
  { value: 'CASHBACK', label: 'Cashback', icon: <Gift size={22} strokeWidth={1.75} />, shortcut: 'Alt+7', tone: 'cashback' },
]

const FORMAS_PRINCIPAIS = FORMAS.filter((f) =>
  ['DINHEIRO', 'PIX', 'CREDITO', 'DEBITO'].includes(f.value)
)

function formatCpfCnpj(v: string | null | undefined): string {
  const d = (v ?? '').replace(/\D/g, '')
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
  return v ?? ''
}

function formatEnderecoCliente(c: Cliente): string {
  const parts = [
    c.endereco_logradouro,
    c.endereco_numero,
    c.endereco_bairro,
    c.endereco_municipio,
  ].filter(Boolean)
  if (parts.length > 0) return parts.join(', ')
  return c.endereco ?? ''
}

function ProdutoPlaceholder({ loading = false }: { loading?: boolean }) {
  return (
    <div className={`pdv-produto-placeholder${loading ? ' pdv-produto-placeholder--loading' : ''}`}>
      <Package size={32} strokeWidth={1.5} />
    </div>
  )
}

type ProdutoPdv = Produto & {
  produto_pai_id?: string | null
  variacao_eixos_json?: string | null
  variacao_valores_json?: string | null
}

function isProdutoRaiz(p: Produto): boolean {
  return !(p as ProdutoPdv).produto_pai_id
}

/** Minúsculas e sem acento: "agua" encontra "Água", "cafe" encontra "Café". */
function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function produtoMatchTermo(p: Produto, t: string): boolean {
  return (
    semAcento(p.nome).includes(t) ||
    (p.sku ? semAcento(p.sku).includes(t) : false) ||
    (p.codigo_barras?.toLowerCase().includes(t) ?? false) ||
    (p.codigo != null && String(p.codigo).includes(t))
  )
}

function filhosDoPai(list: Produto[], paiId: string): Produto[] {
  return list.filter((p) => (p as ProdutoPdv).produto_pai_id === paiId && Number(p.ativo) === 1)
}

function filtrarProdutosCatalogo(list: Produto[], term: string): Produto[] {
  const pais = list.filter(isProdutoRaiz)
  const t = semAcento(term.trim())
  if (!t) return pais
  return pais.filter(
    (pai) => produtoMatchTermo(pai, t) || filhosDoPai(list, pai.id).some((f) => produtoMatchTermo(f, t))
  )
}

/**
 * UPC-A (12 dígitos) é um EAN-13 com 0 na frente: alguns leitores mandam "0619659185510"
 * para um produto cadastrado como "619659185510" (e vice-versa). Os dois contam como o mesmo código.
 */
function mesmoCodigoBarras(cadastrado: string, lido: string): boolean {
  const a = cadastrado.trim().toLowerCase()
  const b = lido.trim().toLowerCase()
  if (a === b) return true
  if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) return false
  return (a.length === 12 && b === `0${a}`) || (b.length === 12 && a === `0${b}`)
}

function matchCodigoExato(list: Produto[], term: string): Produto | null {
  const raw = term.trim()
  if (!raw) return null
  const t = raw.toLowerCase()
  return (
    list.find(
      (p) =>
        (p.codigo_barras && mesmoCodigoBarras(p.codigo_barras, raw)) ||
        (p.sku && p.sku.toLowerCase() === t) ||
        (p.codigo != null && String(p.codigo) === raw)
    ) ?? null
  )
}

function labelVariacaoPdv(pai: Produto, filho: Produto): string {
  const eixos = parseVariacaoEixos((pai as ProdutoPdv).variacao_eixos_json)
  const valores = parseVariacaoValores((filho as ProdutoPdv).variacao_valores_json)
  const label = eixos.length > 0 ? labelCombinacao(eixos, valores) : ''
  if (label) return label
  const nomePai = pai.nome.trim()
  const nomeFilho = filho.nome.trim()
  if (nomePai && nomeFilho.startsWith(nomePai)) {
    const rest = nomeFilho.slice(nomePai.length).replace(/^[\s—\-–:]+/, '').trim()
    if (rest) return rest
  }
  return nomeFilho || 'Variação'
}

function precoPaiExibicao(pai: Produto, filhos: Produto[]): number {
  if (filhos.length === 0) return Number(pai.preco) || 0
  return Math.min(...filhos.map((f) => Number(f.preco) || 0))
}

/** Celular ou tablet: focar o campo de busca abriria o teclado por cima da venda. */
function telaDeToque(): boolean {
  return window.matchMedia('(hover: none) and (pointer: coarse)').matches
}

function elementoMantemFocoLeitor(el: Element | null): boolean {
  if (!el || el === document.body || el === document.documentElement) return false
  const node = el as HTMLElement
  if (node.getAttribute('data-pdv-search') === 'true') return true
  if (node.closest('[role="dialog"]')) return true
  if (node.closest('.pdv-vendedor-tela-cheia')) return true
  if (node.closest('.pdv-drawer-root')) return true
  if (node.closest('.pdv-pagto')) return true
  const tag = node.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (node.isContentEditable) return true
  return false
}

const PDV_PANEL_PRODUTOS_LIMITE = 80
/** O lote traz só os links das fotos: o painel inteiro cabe numa consulta. */
const PDV_IMAGEM_LOTE = 80
const PDV_IMAGEM_PREFETCH = 48

export function Pdv() {
  const { session } = useAuth()
  const { config: empresaConfig } = useEmpresaTheme()
  const navigate = useNavigate()
  const empresaId = session?.empresa_id ?? ''
  const userId = session?.id ?? ''
  const sessionRole = session && 'role' in session ? String(session.role) : ''
  const podeOperarVendas = usuarioLogadoPodeVender(sessionRole)
  const isAdmin = sessionRole.trim().toLowerCase() === 'admin'
  const searchInputRef = useRef<HTMLInputElement>(null)
  const lancarPorBuscaRef = useRef<() => void>(() => {})
  const overlayBloqueiaLeitorRef = useRef(false)
  const syncRefreshKey = useSyncDataRefresh()
  const op = useOperationToast()

  const [caixaAberto, setCaixaAberto] = useState<Caixa | null>(null)
  const [catalogo, setCatalogo] = useState<Produto[]>([])
  const [catalogoLoading, setCatalogoLoading] = useState(false)
  const [produtoImagens, setProdutoImagens] = useState<Record<string, string | null>>({})
  const [clientes, setClientes] = useState<Cliente[]>([])
  const [vendedores, setVendedores] = useState<Usuario[]>([])
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<CartItem[]>([])
  const [descontoTotal, setDescontoTotal] = useState(0)
  const [acrescimoTotal, setAcrescimoTotal] = useState(0)
  const [payments, setPayments] = useState<PaymentRow[]>([])
  const [trocoVenda, setTrocoVenda] = useState(0)
  const [clienteId, setClienteId] = useState<string>('')
  const [vendedorId, setVendedorId] = useState<string>('')
  const [vendedorModalAberto, setVendedorModalAberto] = useState(true)
  const [formaPag, setFormaPag] = useState<PaymentRow['forma']>('PIX')
  const [valorPag, setValorPag] = useState('')
  const [clienteSearch, setClienteSearch] = useState('')
  const [cpfBusca, setCpfBusca] = useState('')
  const [cpfNaoEncontrado, setCpfNaoEncontrado] = useState(false)
  const [observacaoVenda, setObservacaoVenda] = useState('')
  const [mostrarEndereco, setMostrarEndereco] = useState(true)
  const [mostrarObservacao, setMostrarObservacao] = useState(true)
  const [tipoDescAcres, setTipoDescAcres] = useState('desconto_pct')
  const [valorDescAcres, setValorDescAcres] = useState('')
  const [formasExtrasAberto, setFormasExtrasAberto] = useState(false)
  const [pagamentoDrawerAberto, setPagamentoDrawerAberto] = useState(false)
  const clienteSearchRef = useRef<HTMLInputElement>(null)
  const valorPagRef = useRef<HTMLInputElement>(null)
  const vendedorSelectRef = useRef<HTMLSelectElement>(null)
  const [qtyLancar, setQtyLancar] = useState(1)
  const [produtoFoco, setProdutoFoco] = useState<Produto | null>(null)
  const [painelProdutosAberto, setPainelProdutosAberto] = useState(false)
  const [sangriaModalAberto, setSangriaModalAberto] = useState(false)
  const [sangriaValor, setSangriaValor] = useState('')
  const [sangriaMotivo, setSangriaMotivo] = useState('')
  const [sangriaLoading, setSangriaLoading] = useState(false)
  const [sangriaErro, setSangriaErro] = useState('')
  const [vendasDiaModalAberto, setVendasDiaModalAberto] = useState(false)
  const [vendasDia, setVendasDia] = useState<VendaComNfce[]>([])
  const [vendasDiaLoading, setVendasDiaLoading] = useState(false)
  const [devolucaoModalAberto, setDevolucaoModalAberto] = useState(false)
  const [devolucaoVendaId, setDevolucaoVendaId] = useState<string | null>(null)
  /** Valor já devolvido de cada venda de hoje (desconta das somas). */
  const [devolvidosDia, setDevolvidosDia] = useState<Record<string, number>>({})
  const [vendasDiaRecarga, setVendasDiaRecarga] = useState(0)
  const [searchVendasDia, setSearchVendasDia] = useState('')
  const [vendaDetalheId, setVendaDetalheId] = useState<string | null>(null)
  const [vendaDetalhe, setVendaDetalhe] = useState<VendaDetalhes | null>(null)
  const [vendaDetalheLoading, setVendaDetalheLoading] = useState(false)
  const [vendaDetalheRecarga, setVendaDetalheRecarga] = useState(0)
  const [novoVendedorId, setNovoVendedorId] = useState('')
  const [salvandoVendedor, setSalvandoVendedor] = useState(false)
  const [itemMenuAbertoId, setItemMenuAbertoId] = useState<string | null>(null)
  const [itemEdit, setItemEdit] = useState<{ linhaId: string; tipo: ItemEditTipo; descricao: string } | null>(null)
  const [itemEditValor, setItemEditValor] = useState('')
  const [searchProdutosPanel, setSearchProdutosPanel] = useState('')
  const [rankingMaisVendidos, setRankingMaisVendidos] = useState<{ produto_id: string; quantidade: number }[]>([])
  const [variacaoPai, setVariacaoPai] = useState<Produto | null>(null)
  const [variacaoFilhos, setVariacaoFilhos] = useState<Produto[]>([])
  const [variacaoLoading, setVariacaoLoading] = useState(false)

  const produtos = useMemo(
    () => filtrarProdutosCatalogo(catalogo, search),
    [catalogo, search]
  )

  const produtosPanel = useMemo(() => {
    const filtrados = filtrarProdutosCatalogo(catalogo, searchProdutosPanel)
    if (searchProdutosPanel.trim()) return filtrados
    return filtrados.slice(0, PDV_PANEL_PRODUTOS_LIMITE)
  }, [catalogo, searchProdutosPanel])

  const [finalizando, setFinalizando] = useState(false)
  const [erro, setErro] = useState('')
  const [imprimindoId, setImprimindoId] = useState<string | null>(null)
  const [ultimaVendaId, setUltimaVendaId] = useState<string | null>(null)
  const [cupomPreviewModalAberto, setCupomPreviewModalAberto] = useState(false)
  /** Botão "Imprimir" da pré-visualização: recebe o foco para confirmar com Enter. */
  const imprimirPreviewBtnRef = useRef<HTMLButtonElement>(null)
  const [ultimaVendaNfceEmitida, setUltimaVendaNfceEmitida] = useState(false)
  const [cupomPreviewHtml, setCupomPreviewHtml] = useState<string | null>(null)
  const [cupomPreviewLoading, setCupomPreviewLoading] = useState(false)
  const [emitindoNfceId, setEmitindoNfceId] = useState<string | null>(null)
  const [nfceModalMessage, setNfceModalMessage] = useState<{
    type: 'success' | 'error' | 'info'
    text: string
  } | null>(null)
  const [fecharCaixaModalAberto, setFecharCaixaModalAberto] = useState(false)
  const [fecharCaixaLoading, setFecharCaixaLoading] = useState(false)
  const [resumoFechamento, setResumoFechamento] = useState<CaixaResumoFechamento | null>(null)
  const [valorCaixaContado, setValorCaixaContado] = useState<string>('')
  const [valorManterProximoCaixa, setValorManterProximoCaixa] = useState<string>('')
  const [usuarioCaixaNome, setUsuarioCaixaNome] = useState<string>('')
  const [confirmarFechamentoCaixa, setConfirmarFechamentoCaixa] = useState(false)
  const [htmlFechamentoCaixa, setHtmlFechamentoCaixa] = useState<string | null>(null)
  const [previewFechamentoAberto, setPreviewFechamentoAberto] = useState(false)
  const [imprimindoFechamento, setImprimindoFechamento] = useState(false)
  const [ultimoCaixaFechadoId, setUltimoCaixaFechadoId] = useState<string | null>(null)
  const [abrirCaixaModalAberto, setAbrirCaixaModalAberto] = useState(false)
  const [valorAberturaPdv, setValorAberturaPdv] = useState<string>('')
  const [abrindoCaixaPdv, setAbrindoCaixaPdv] = useState(false)
  const [confirmarAberturaCaixa, setConfirmarAberturaCaixa] = useState(false)
  const [prazoConfig, setPrazoConfig] = useState<VendaPrazoConfig>({ ...VENDA_PRAZO_PADRAO, max_parcelas: 1 })
  const [parcelamento, setParcelamento] = useState<Parcelamento | null>(null)
  const [parcelasAberto, setParcelasAberto] = useState(false)
  const [clienteRapidoAberto, setClienteRapidoAberto] = useState(false)
  const [cashbackSaldo, setCashbackSaldo] = useState<{
    saldo_disponivel: number
    prestes_expirar: number
    bloqueado: boolean
  } | null>(null)
  const [cashbackSaldoLoading, setCashbackSaldoLoading] = useState(false)
  const produtoImagensCarregadasRef = useRef<Set<string>>(new Set())
  const produtoImagensCarregandoRef = useRef<Set<string>>(new Set())

  const overlayBloqueiaLeitor =
    vendedorModalAberto ||
    pagamentoDrawerAberto ||
    painelProdutosAberto ||
    sangriaModalAberto ||
    vendasDiaModalAberto ||
    devolucaoModalAberto ||
    cupomPreviewModalAberto ||
    fecharCaixaModalAberto ||
    abrirCaixaModalAberto ||
    confirmarFechamentoCaixa ||
    confirmarAberturaCaixa ||
    previewFechamentoAberto ||
    !!itemEdit ||
    parcelasAberto ||
    clienteRapidoAberto ||
    vendaDetalheId !== null
  overlayBloqueiaLeitorRef.current = overlayBloqueiaLeitor

  const focarCampoLeitor = useCallback(() => {
    if (overlayBloqueiaLeitorRef.current) return
    const el = searchInputRef.current
    if (!el || el.disabled) return
    // No toque não puxa o foco. O leitor de código Bluetooth segue funcionando: onKeyDownCapture leva
    // para a busca o que ele digita.
    if (telaDeToque()) return
    if (document.activeElement === el) return
    el.focus({ preventScroll: true })
  }, [])

  /** Produto lançado: no computador, volta para a busca; no toque, fecha o teclado e mostra a venda. */
  const prepararProximoItem = useCallback(() => {
    if (telaDeToque()) searchInputRef.current?.blur()
    else focarCampoLeitor()
  }, [focarCampoLeitor])

  const carregarImagensProdutos = useCallback((ids: string[]) => {
    const api = window.electronAPI?.produtos?.getImagens
    if (!api) return

    const pendentes = ids.filter(
      (id) =>
        !produtoImagensCarregadasRef.current.has(id) && !produtoImagensCarregandoRef.current.has(id)
    )
    if (pendentes.length === 0) return

    const lotes: string[][] = []
    for (let i = 0; i < pendentes.length; i += PDV_IMAGEM_LOTE) {
      lotes.push(pendentes.slice(i, i + PDV_IMAGEM_LOTE))
    }

    const fetchLote = async (lote: string[]) => {
      lote.forEach((id) => produtoImagensCarregandoRef.current.add(id))
      try {
        const map = await api(lote)
        lote.forEach((id) => {
          produtoImagensCarregadasRef.current.add(id)
          produtoImagensCarregandoRef.current.delete(id)
        })
        setProdutoImagens((prev) => {
          const next = { ...prev }
          for (const id of lote) {
            next[id] = map[id] ?? null
          }
          return next
        })
      } catch {
        lote.forEach((id) => produtoImagensCarregandoRef.current.delete(id))
      }
    }

    void (async () => {
      await fetchLote(lotes[0])
      for (let i = 1; i < lotes.length; i += 2) {
        await Promise.all(lotes.slice(i, i + 2).map((lote) => fetchLote(lote)))
      }
    })()
  }, [])

  const abrirPainelProdutos = useCallback(() => {
    if (!vendedorId) {
      setErro('Selecione o vendedor antes de usar o PDV.')
      setVendedorModalAberto(true)
      return
    }
    setSearchProdutosPanel(search.trim())
    setVariacaoPai(null)
    setVariacaoFilhos([])
    overlayBloqueiaLeitorRef.current = true
    setPainelProdutosAberto(true)
  }, [vendedorId, search])

  useEffect(() => {
    if (!empresaId || !window.electronAPI?.caixa) return
    window.electronAPI.caixa.getAberto(empresaId).then(setCaixaAberto).catch(() => setCaixaAberto(null))
  }, [empresaId, syncRefreshKey])

  useEffect(() => {
    const loadUsuarioCaixa = async () => {
      if (!caixaAberto || !window.electronAPI?.usuarios) {
        setUsuarioCaixaNome('')
        return
      }
      try {
        const u = await window.electronAPI.usuarios.get(caixaAberto.usuario_id)
        setUsuarioCaixaNome(u?.nome ?? '')
      } catch {
        setUsuarioCaixaNome('')
      }
    }
    loadUsuarioCaixa()
  }, [caixaAberto])

  // Sugere valor de abertura usando o mesmo valor salvo no fechamento anterior
  useEffect(() => {
    if (!empresaId) return
    try {
      const saved = window.localStorage?.getItem(
        `agiliza:caixa:proximoValorAbertura:${empresaId}`
      )
      const num = saved != null ? Number(saved) : NaN
      if (!Number.isNaN(num) && num > 0) {
        setValorAberturaPdv(textoNumero(num))
      } else {
        setValorAberturaPdv('')
      }
    } catch {
      setValorAberturaPdv('')
    }
  }, [empresaId])

  useEffect(() => {
    if (!empresaId || !window.electronAPI?.produtos) return
    let cancelled = false
    const cached = peekProdutosCatalogo(empresaId)
    if (cached && cached.length > 0) {
      setCatalogo(cached)
      setCatalogoLoading(false)
      carregarImagensProdutos(cached.slice(0, PDV_IMAGEM_PREFETCH).map((p) => p.id))
    } else {
      setCatalogoLoading(true)
    }
    window.electronAPI.produtos
      .list(empresaId, { apenasAtivos: true })
      .then((items) => {
        if (!cancelled) {
          setCatalogo(items)
          carregarImagensProdutos(items.slice(0, PDV_IMAGEM_PREFETCH).map((p) => p.id))
        }
      })
      .catch(() => {
        if (!cancelled && !cached) setCatalogo([])
      })
      .finally(() => {
        if (!cancelled) setCatalogoLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [empresaId, syncRefreshKey, carregarImagensProdutos])

  useEffect(() => {
    if (!painelProdutosAberto) return
    carregarImagensProdutos(produtosPanel.map((p) => p.id))
  }, [painelProdutosAberto, produtosPanel, carregarImagensProdutos])

  // Ranking de mais vendidos (últimos 90 dias) para a fileira do topo da busca de produtos.
  useEffect(() => {
    const maisVendidos = window.electronAPI?.produtos?.maisVendidos
    if (!painelProdutosAberto || !empresaId || !maisVendidos) return
    let cancelled = false
    maisVendidos(empresaId, { dias: 90, limite: 40 })
      .then((itens) => {
        if (!cancelled) setRankingMaisVendidos(itens)
      })
      .catch(() => {
        // Sem ranking a busca continua funcionando normalmente; só não mostra a fileira.
      })
    return () => {
      cancelled = true
    }
  }, [painelProdutosAberto, empresaId])

  useEffect(() => {
    if ((!vendasDiaModalAberto && !devolucaoModalAberto) || !empresaId || !window.electronAPI?.vendas) return
    setVendasDiaLoading(true)
    const { dataInicio, dataFim } = getHojeRange()
    const api = window.electronAPI.vendas
    api
      .list(empresaId, { dataInicio, dataFim, limit: 500 })
      .then(async (lista) => {
        const devolvidos = api.valoresDevolvidos
          ? await api.valoresDevolvidos(lista.map((v) => v.id)).catch(() => ({}))
          : {}
        setDevolvidosDia(devolvidos)
        setVendasDia(lista)
      })
      .catch(() => {
        setDevolvidosDia({})
        setVendasDia([])
      })
      .finally(() => setVendasDiaLoading(false))
  }, [vendasDiaModalAberto, devolucaoModalAberto, empresaId, syncRefreshKey, vendasDiaRecarga])

  /** Valor da venda descontando o que já foi devolvido. */
  const liquidoVenda = useCallback(
    (v: { id: string; total: number }) => Math.max(0, (Number(v.total) || 0) - (devolvidosDia[v.id] ?? 0)),
    [devolvidosDia]
  )

  const abrirDevolucao = useCallback((vendaId?: string | null) => {
    setDevolucaoVendaId(vendaId ?? null)
    setDevolucaoModalAberto(true)
  }, [])

  useEffect(() => {
    if (!vendaDetalheId || !window.electronAPI?.cupom?.getDetalhes) {
      setVendaDetalhe(null)
      setVendaDetalheLoading(false)
      return
    }
    setVendaDetalhe(null)
    setVendaDetalheLoading(true)
    window.electronAPI.cupom
      .getDetalhes(vendaDetalheId)
      .then((det) => setVendaDetalhe(det ?? null))
      .catch(() => setVendaDetalhe(null))
      .finally(() => setVendaDetalheLoading(false))
  }, [vendaDetalheId, vendaDetalheRecarga])

  useEffect(() => {
    if (!empresaId) return
    const api = window.electronAPI?.clientes
    if (api) api.list(empresaId).then(setClientes).catch(() => setClientes([]))
    else setClientes([])
  }, [empresaId, syncRefreshKey])

  useEffect(() => {
    if (!empresaId) return
    const api = window.electronAPI?.usuarios
    if (!api?.list) {
      setVendedores([])
      return
    }
    api
      .list(empresaId)
      .then((arr: unknown) => {
        const raw = Array.isArray(arr) ? arr : []
        const items = filtrarUsuariosVendedores(
          raw.filter((u): u is Usuario => u != null && typeof u === 'object') as Usuario[]
        )
        setVendedores(items)
      })
      .catch(() => setVendedores([]))
  }, [empresaId, syncRefreshKey])

  const exigirVendedor = useCallback(() => {
    setErro('Selecione o vendedor antes de usar o PDV.')
    setVendedorModalAberto(true)
  }, [])

  const filhosByPai = useMemo(() => {
    const map = new Map<string, Produto[]>()
    for (const p of catalogo) {
      const paiId = (p as ProdutoPdv).produto_pai_id
      if (!paiId || Number(p.ativo) !== 1) continue
      const arr = map.get(paiId) ?? []
      arr.push(p)
      map.set(paiId, arr)
    }
    return map
  }, [catalogo])

  /** Até 8 produtos mais vendidos; vendas de variações contam para o produto pai. */
  const produtosMaisVendidos = useMemo(() => {
    if (rankingMaisVendidos.length === 0 || catalogo.length === 0) return []
    const porId = new Map(catalogo.map((p) => [p.id, p]))
    const somaPorPai = new Map<string, number>()
    for (const { produto_id, quantidade } of rankingMaisVendidos) {
      const prod = porId.get(produto_id)
      if (!prod) continue
      const raizId = (prod as ProdutoPdv).produto_pai_id || prod.id
      somaPorPai.set(raizId, (somaPorPai.get(raizId) ?? 0) + quantidade)
    }
    const pais = filtrarProdutosCatalogo(catalogo, '')
    const paisPorId = new Map(pais.map((p) => [p.id, p]))
    return [...somaPorPai.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => paisPorId.get(id))
      .filter((p): p is Produto => !!p && Number(p.ativo) === 1)
      .slice(0, 8)
  }, [rankingMaisVendidos, catalogo])

  useEffect(() => {
    if (painelProdutosAberto && produtosMaisVendidos.length > 0) {
      carregarImagensProdutos(produtosMaisVendidos.map((p) => p.id))
    }
  }, [painelProdutosAberto, produtosMaisVendidos, carregarImagensProdutos])

  const addToCart = useCallback((p: Produto, qty = 1) => {
    if (!vendedorId) {
      exigirVendedor()
      return
    }
    const qtyInt = Math.max(1, Math.floor(qty))
    setProdutoFoco(p)
    setCart((prev) => {
      // Mesmo produto lançado de novo entra em outra linha (não soma na quantidade).
      return [
        ...prev,
        {
          linha_id: crypto.randomUUID(),
          produto_id: p.id,
          codigo_barras: p.codigo_barras,
          descricao: p.nome,
          preco_unitario: Number(p.preco) || 0,
          quantidade: qtyInt,
          desconto: 0,
          imagem: p.imagem,
        },
      ]
    })
    setQtyLancar(1)
  }, [vendedorId, exigirVendedor])

  const fecharPainelProdutos = useCallback(() => {
    setPainelProdutosAberto(false)
    setVariacaoPai(null)
    setVariacaoFilhos([])
    setVariacaoLoading(false)
  }, [])

  const produtoTemVariacoes = useCallback(
    (p: Produto) => {
      const filhos = filhosByPai.get(p.id) ?? []
      if (filhos.length > 0) return true
      return parseVariacaoEixos((p as ProdutoPdv).variacao_eixos_json).length > 0
    },
    [filhosByPai]
  )

  const abrirVariacoes = useCallback(
    async (pai: Produto) => {
      const doCatalogo = filhosByPai.get(pai.id) ?? []
      setVariacaoPai(pai)
      setPainelProdutosAberto(true)
      if (doCatalogo.length > 0) {
        setVariacaoFilhos(doCatalogo)
        setVariacaoLoading(false)
        carregarImagensProdutos(doCatalogo.map((f) => f.id))
        return
      }
      setVariacaoFilhos([])
      setVariacaoLoading(true)
      try {
        const rows = await fetchProdutoVariacoesFilhos(pai.id)
        const filhos: Produto[] = rows
          .filter((f) => Number(f.ativo) === 1)
          .map((f) => ({
            ...pai,
            id: f.id,
            nome: f.nome,
            sku: f.sku,
            codigo_barras: f.codigo_barras ?? null,
            preco: Number(f.preco) || 0,
            imagem: f.imagem ?? pai.imagem,
            controla_estoque: f.controla_estoque,
            unidade: f.unidade,
            ativo: f.ativo,
            produto_pai_id: pai.id,
            variacao_valores_json: f.variacao_valores_json,
          } as ProdutoPdv))
        setVariacaoFilhos(filhos)
        carregarImagensProdutos(filhos.map((f) => f.id))
      } catch {
        setVariacaoFilhos([])
      } finally {
        setVariacaoLoading(false)
      }
    },
    [filhosByPai, carregarImagensProdutos]
  )

  const escolherProduto = useCallback(
    (p: Produto) => {
      if (produtoTemVariacoes(p)) {
        void abrirVariacoes(p)
        return
      }
      addToCart(p, qtyLancar)
      fecharPainelProdutos()
    },
    [produtoTemVariacoes, abrirVariacoes, addToCart, qtyLancar, fecharPainelProdutos]
  )

  const lancarPorBusca = useCallback(() => {
    const termo = search.trim()
    if (!termo || !caixaAberto) return
    if (!vendedorId) {
      exigirVendedor()
      return
    }
    const exact = matchCodigoExato(catalogo, termo)
    if (exact) {
      if ((exact as ProdutoPdv).produto_pai_id || !produtoTemVariacoes(exact)) {
        addToCart(exact, qtyLancar)
        setSearch('')
        prepararProximoItem()
        return
      }
      void abrirVariacoes(exact)
      setSearch('')
      return
    }
    const p = produtos[0]
    if (p) {
      escolherProduto(p)
      setSearch('')
      prepararProximoItem()
    }
  }, [
    search,
    produtos,
    catalogo,
    qtyLancar,
    caixaAberto,
    vendedorId,
    addToCart,
    exigirVendedor,
    produtoTemVariacoes,
    abrirVariacoes,
    escolherProduto,
    prepararProximoItem,
  ])
  lancarPorBuscaRef.current = lancarPorBusca

  useEffect(() => {
    if (!caixaAberto || !vendedorId || overlayBloqueiaLeitor) return
    const t = window.setTimeout(() => focarCampoLeitor(), 80)
    return () => window.clearTimeout(t)
  }, [caixaAberto, vendedorId, overlayBloqueiaLeitor, focarCampoLeitor, cart.length])

  useEffect(() => {
    const devolverFoco = () => {
      if (overlayBloqueiaLeitorRef.current) return
      if (!caixaAberto || !vendedorId) return
      window.setTimeout(() => {
        if (overlayBloqueiaLeitorRef.current) return
        if (elementoMantemFocoLeitor(document.activeElement)) return
        focarCampoLeitor()
      }, 0)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') devolverFoco()
    }
    document.addEventListener('pointerup', devolverFoco)
    window.addEventListener('focus', devolverFoco)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('pointerup', devolverFoco)
      window.removeEventListener('focus', devolverFoco)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [caixaAberto, vendedorId, focarCampoLeitor])

  useEffect(() => {
    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (overlayBloqueiaLeitorRef.current) return
      const input = searchInputRef.current
      if (!input || input.disabled) return
      const target = e.target as HTMLElement | null
      if (target?.getAttribute('data-pdv-search') === 'true') return
      if (elementoMantemFocoLeitor(target)) return
      const isChar = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey
      if (isChar) {
        e.preventDefault()
        e.stopPropagation()
        input.focus({ preventScroll: true })
        setSearch((prev) => prev + e.key)
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        input.focus({ preventScroll: true })
        lancarPorBuscaRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDownCapture, true)
    return () => window.removeEventListener('keydown', onKeyDownCapture, true)
  }, [])

  const subtotal = cart.reduce(
    (acc, i) => acc + (Number(i.preco_unitario) || 0) * i.quantidade - (Number(i.desconto) || 0),
    0
  )
  const total = subtotal - descontoTotal + acrescimoTotal
  const totalPagamentos = payments.reduce((acc, p) => acc + p.valor, 0)
  const valorRestante = total - totalPagamentos
  const vendaQuitada = valorRestante <= 0.009
  const vendaTemPrazo = payments.some((p) => p.forma === 'A_PRAZO')
  const placeholderValorCampo =
    formaPag === 'DINHEIRO'
      ? 'Quanto o cliente entregou? Ex: 150,00'
      : formatMoney(Math.max(0, valorRestante))

  const valorDigitado = lerNumero(valorPag) ?? 0
  const formaPagAtual = FORMAS.find((f) => f.value === formaPag)
  const podeLancarPagamento =
    !vendaQuitada &&
    !vendaTemPrazo &&
    (formaPag === 'A_PRAZO'
      ? !!clienteId && payments.length === 0
      : formaPag === 'DINHEIRO'
        ? valorDigitado > 0
        : valorDigitado > 0)
  const labelLancarPagamento = (() => {
    if (formaPag === 'A_PRAZO') {
      return clienteId
        ? `Registrar venda a prazo — ${formatMoney(total)}`
        : 'Selecione o cliente para venda a prazo'
    }
    if (formaPag === 'DINHEIRO') {
      return valorDigitado > 0
        ? `Confirmar recebimento de ${formatMoney(valorDigitado)}`
        : 'Informe o valor recebido em dinheiro'
    }
    const valorExibir = valorDigitado > 0 ? valorDigitado : Math.max(0, valorRestante)
    return valorDigitado > 0
      ? `Lançar ${formatMoney(valorExibir)} em ${formaPagAtual?.label ?? 'pagamento'}`
      : `Informe o valor para lançar em ${formaPagAtual?.label ?? 'pagamento'}`
  })()

  const descAcresEhPercentual = tipoDescAcres.includes('pct')

  const diferencaCaixa = (() => {
    const esperado = resumoFechamento?.saldo_atual ?? 0
    const contado = lerNumero(valorCaixaContado) ?? 0
    return contado - esperado
  })()

  useEffect(() => {
    if (valorRestante > 0) setValorPag(textoNumero(valorRestante))
    else setValorPag('')
  }, [total, totalPagamentos])

  useEffect(() => {
    if (!empresaId || !clienteId || !window.electronAPI?.cashback?.getSaldoCliente) {
      setCashbackSaldo(null)
      return
    }
    setCashbackSaldoLoading(true)
    window.electronAPI.cashback
      .getSaldoCliente(empresaId, clienteId)
      .then((r) => {
        const row = r as {
          saldo_disponivel?: number
          prestes_expirar?: number
          bloqueado?: boolean
        } | null
        if (!row) {
          setCashbackSaldo(null)
          return
        }
        setCashbackSaldo({
          saldo_disponivel: Number(row.saldo_disponivel) || 0,
          prestes_expirar: Number(row.prestes_expirar) || 0,
          bloqueado: Boolean(row.bloqueado),
        })
      })
      .catch(() => setCashbackSaldo(null))
      .finally(() => setCashbackSaldoLoading(false))
  }, [empresaId, clienteId])

  // Com NFC-e automática, "acorda" a função de emissão enquanto o operador ainda escolhe o pagamento.
  useEffect(() => {
    if (pagamentoDrawerAberto && cupomFiscalAutoAtivo(empresaConfig)) aquecerEmissaoNfce()
  }, [pagamentoDrawerAberto, empresaConfig])

  // Descobre a impressora enquanto a pré-visualização carrega, para o "Imprimir" não esperar por isso.
  useEffect(() => {
    if (cupomPreviewModalAberto && empresaId) void impressaoDiretaAtiva(empresaId)
  }, [cupomPreviewModalAberto, empresaId])

  useEffect(() => {
    if (!cupomPreviewModalAberto || !ultimaVendaId) return
    let cancelled = false
    setCupomPreviewLoading(true)
    setCupomPreviewHtml(null)
    const load = async () => {
      try {
        let html: string | null | undefined = null
        let nfce = false
        if (window.electronAPI?.cupom?.getHtmlNfce) {
          html = await window.electronAPI.cupom.getHtmlNfce(ultimaVendaId)
          nfce = Boolean(html)
        }
        if (!html && window.electronAPI?.cupom?.getHtml) {
          html = await window.electronAPI.cupom.getHtml(ultimaVendaId)
        }
        if (!cancelled) {
          setCupomPreviewHtml(html ?? '')
          setUltimaVendaNfceEmitida(nfce)
        }
      } finally {
        if (!cancelled) setCupomPreviewLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [cupomPreviewModalAberto, ultimaVendaId, ultimaVendaNfceEmitida])

  // Foco no "Imprimir" assim que ele for liberado (durante a emissão da NFC-e fica desabilitado).
  useEffect(() => {
    if (!cupomPreviewModalAberto || cupomPreviewLoading || emitindoNfceId === ultimaVendaId) return
    const t = window.setTimeout(() => imprimirPreviewBtnRef.current?.focus(), 50)
    return () => window.clearTimeout(t)
  }, [cupomPreviewModalAberto, cupomPreviewLoading, emitindoNfceId, ultimaVendaId])

  const updateCartItem = (linhaId: string, upd: Partial<CartItem>) => {
    setCart((prev) =>
      prev
        .map((i) => (i.linha_id === linhaId ? { ...i, ...upd } : i))
        .filter((i) => i.quantidade > 0)
    )
  }

  const removeFromCart = (linhaId: string) => {
    setCart((prev) => prev.filter((i) => i.linha_id !== linhaId))
    if (itemMenuAbertoId === linhaId) setItemMenuAbertoId(null)
  }

  const alterarQuantidade = (linhaId: string, delta: number) => {
    setCart((prev) =>
      prev.map((i) => {
        if (i.linha_id !== linhaId) return i
        return { ...i, quantidade: Math.max(1, i.quantidade + delta) }
      })
    )
  }

  const abrirEditItem = (item: CartItem, tipo: ItemEditTipo) => {
    setItemMenuAbertoId(null)
    setItemEdit({ linhaId: item.linha_id, tipo, descricao: item.descricao })
    if (tipo === 'preco') {
      setItemEditValor(textoNumero(item.preco_unitario))
    } else if (tipo === 'desconto_val') {
      setItemEditValor(item.desconto > 0 ? textoNumero(item.desconto) : '')
    } else {
      setItemEditValor('')
    }
  }

  const confirmarEditItem = () => {
    if (!itemEdit) return
    const item = cart.find((c) => c.linha_id === itemEdit.linhaId)
    if (!item) return
    const v = lerNumero(itemEditValor) ?? 0
    const linhaTotal = item.preco_unitario * item.quantidade

    if (itemEdit.tipo === 'preco') {
      if (v <= 0) return
      updateCartItem(itemEdit.linhaId, { preco_unitario: v })
    } else if (itemEdit.tipo === 'desconto_pct') {
      if (v <= 0) return
      const desconto = Math.round(linhaTotal * v) / 100
      updateCartItem(itemEdit.linhaId, { desconto: Math.min(desconto, linhaTotal) })
    } else if (itemEdit.tipo === 'desconto_val') {
      if (v <= 0) return
      updateCartItem(itemEdit.linhaId, { desconto: Math.min(v, linhaTotal) })
    }

    setItemEdit(null)
    setItemEditValor('')
  }

  useEffect(() => {
    if (!itemMenuAbertoId) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement
      if (!target.closest('.pdv-item-menu-wrap')) setItemMenuAbertoId(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [itemMenuAbertoId])

  const cancelarVenda = useCallback(() => {
    setCart([])
    setPayments([])
    setDescontoTotal(0)
    setAcrescimoTotal(0)
    setTrocoVenda(0)
    setValorPag('')
    setObservacaoVenda('')
    setParcelamento(null)
    setClienteId('')
    setClienteSearch('')
    setCpfBusca('')
    setCpfNaoEncontrado(false)
    setErro('')
    setPagamentoDrawerAberto(false)
  }, [])

  const fecharPagamentoDrawer = useCallback(() => {
    setPagamentoDrawerAberto(false)
    setFormasExtrasAberto(false)
    setErro('')
  }, [])

  const focarVendedor = useCallback(() => {
    setVendedorModalAberto(true)
    window.setTimeout(() => {
      vendedorSelectRef.current?.focus()
    }, 50)
  }, [])

  const confirmarVendedorEContinuar = useCallback(() => {
    if (!vendedorId) {
      setErro('Selecione o vendedor para continuar.')
      return
    }
    setErro('')
    setVendedorModalAberto(false)
    window.setTimeout(() => focarCampoLeitor(), 80)
  }, [vendedorId, focarCampoLeitor])

  const abrirPagamentoDrawer = useCallback(() => {
    if (cart.length === 0) return
    if (!vendedorId) {
      setErro('Selecione o vendedor antes de finalizar a compra.')
      focarVendedor()
      return
    }
    setErro('')
    setValorPag(valorRestante > 0 ? textoNumero(valorRestante) : total > 0 ? textoNumero(total) : '')
    setPagamentoDrawerAberto(true)
  }, [cart.length, vendedorId, valorRestante, total, focarVendedor])

  const insertDescontoAcrescimo = useCallback(() => {
    const v = lerNumero(valorDescAcres) ?? 0
    if (v <= 0) return
    if (tipoDescAcres.startsWith('desconto')) {
      setDescontoTotal(tipoDescAcres.includes('pct') ? Math.round(subtotal * v) / 100 : v)
    } else {
      setAcrescimoTotal(tipoDescAcres.includes('pct') ? Math.round(subtotal * v) / 100 : v)
    }
    setValorDescAcres('')
  }, [valorDescAcres, tipoDescAcres, subtotal])

  const limparDescontoAcrescimo = useCallback(() => {
    setDescontoTotal(0)
    setAcrescimoTotal(0)
    setValorDescAcres('')
  }, [])

  const closeCupomPreviewModal = useCallback(() => {
    setCupomPreviewModalAberto(false)
    setNfceModalMessage(null)
    // Garante seleção de vendedor se a venda já limpou o campo.
    if (!vendedorId && caixaAberto) {
      setVendedorModalAberto(true)
    }
  }, [caixaAberto, vendedorId])

  // Desconto dado depois de lançar "A prazo": o lançamento acompanha o total novo.
  useEffect(() => {
    if (!vendaTemPrazo) return
    setPayments((prev) =>
      prev.length === 1 && Math.abs(prev[0].valor - total) > 0.004 ? [{ ...prev[0], valor: total }] : prev
    )
  }, [vendaTemPrazo, total])

  /** Refeitas a cada mudança no total: um desconto dado depois já entra nas parcelas. */
  const parcelasVenda = parcelamento ? gerarParcelas(total, parcelamento.quantidade, parcelamento.primeira) : []

  /** "A prazo" abre as parcelas antes de lançar. */
  const abrirParcelas = () => {
    setErro('')
    if (!clienteId) {
      setErro('Escolha ou cadastre o cliente para vender a prazo.')
      clienteSearchRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      clienteSearchRef.current?.focus({ preventScroll: true })
      return
    }
    if (payments.some((p) => p.forma !== 'A_PRAZO')) {
      setErro('Remova os lançamentos ativos para usar apenas «A prazo» pelo valor total.')
      return
    }
    if (total <= 0) return
    // Relê as regras: podem ter mudado em Contas a receber com o PDV aberto.
    void window.electronAPI?.contasReceber
      ?.getVendaPrazoConfig(empresaId)
      .then((c) => setPrazoConfig(c as VendaPrazoConfig))
      .catch(() => {})
      .finally(() => setParcelasAberto(true))
  }

  const addPayment = (forma?: PaymentRow['forma'], valorOverride?: number) => {
    const v = valorOverride ?? (lerNumero(valorPag) ?? 0)
    const formaToUse = forma ?? formaPag
    let valorAdicionar = v

    if (formaToUse === 'A_PRAZO') {
      if (!clienteId) {
        setErro('Selecione o cliente no cupom para venda a prazo.')
        return
      }
      if (payments.length > 0) {
        setErro('Remova os lançamentos ativos para usar apenas «A prazo» pelo valor total.')
        return
      }
      valorAdicionar = total
      if (valorAdicionar <= 0) return
    } else if (vendaTemPrazo) {
      setErro('Remova o pagamento «A prazo» para usar outras formas.')
      return
    }

    if (formaToUse === 'DINHEIRO') {
      const recebido = v
      if (recebido <= 0) {
        setErro('Informe o valor recebido em dinheiro.')
        return
      }
      const restante = Math.max(0, total - totalPagamentos)
      if (restante <= 0.009) {
        setErro('Não há valor restante para receber em dinheiro.')
        return
      }
      valorAdicionar = Math.min(recebido, restante)
      setTrocoVenda(recebido > restante ? Math.round((recebido - restante) * 100) / 100 : 0)
    } else if (formaToUse === 'CASHBACK') {
      if (!clienteId) {
        setErro('Selecione o cliente na venda para usar cashback.')
        return
      }
      const c = clientes.find((x) => x.id === clienteId)
      const doc = (c?.cpf_cnpj ?? '').replace(/\D/g, '')
      if (doc.length !== 11 && doc.length !== 14) {
        setErro('Cliente precisa ter CPF/CNPJ válido cadastrado para usar cashback.')
        return
      }
      if (cashbackSaldo?.bloqueado) {
        setErro('Cliente bloqueado no programa de cashback.')
        return
      }
      const disp = cashbackSaldo?.saldo_disponivel ?? 0
      const restanteApos = total - totalPagamentos
      const maxCashbackAplicavel = Math.max(0, Math.min(disp, restanteApos))
      if (maxCashbackAplicavel <= 0.009) {
        setErro('Sem valor disponível para abater com cashback nesta venda.')
        return
      }
      if (valorAdicionar > maxCashbackAplicavel + 0.01) {
        // Ajusta automaticamente para o máximo possível (saldo disponível x restante da venda).
        valorAdicionar = Math.round(maxCashbackAplicavel * 100) / 100
        setValorPag(textoNumero(valorAdicionar))
      }
    }
    setErro('')
    setPayments((prev) => [...prev, { forma: formaToUse, valor: valorAdicionar }])
    setValorPag('')
    setFormaPag(formaToUse)
  }

  const removePayment = (index: number) => {
    const removed = payments[index]
    setPayments((prev) => prev.filter((_, i) => i !== index))
    if (removed?.forma === 'DINHEIRO') setTrocoVenda(0)
  }

  const selecionarFormaPag = (forma: PaymentRow['forma']) => {
    setFormaPag(forma)
    const restante = Math.max(0, total - payments.reduce((acc, p) => acc + p.valor, 0))
    if (
      forma !== 'DINHEIRO' &&
      forma !== 'A_PRAZO' &&
      !String(valorPag).trim() &&
      restante > 0
    ) {
      setValorPag(textoNumero(restante))
    }
  }

  /**
   * Tela de pagamento: um clique na forma já lança o valor.
   * Usa o valor digitado; com o campo vazio, lança o que falta pagar
   * (no dinheiro, isso equivale a "valor exato", sem troco).
   */
  const lancarNaForma = (forma: PaymentRow['forma'] | undefined) => {
    if (!forma) return
    setFormaPag(forma)
    if (vendaQuitada) return
    if (forma === 'A_PRAZO') {
      abrirParcelas()
      return
    }
    const restante = Math.max(0, valorRestante)
    const valor = valorDigitado > 0 ? valorDigitado : restante
    if (valor <= 0) return
    addPayment(forma, valor)
  }

  const emitirNfceAutomaticoSeAplicavel = async (
    vendaId: string,
    pagamentos: { forma: string; valor: number }[]
  ): Promise<'nao_aplica' | 'emitida' | 'falhou'> => {
    // A configuração já está carregada na tela; só busca de novo se ainda não houver (economiza ~1 s por venda).
    let config: EmpresaConfig | null | undefined = empresaConfig
    if (!config && empresaId && window.electronAPI?.empresas?.getConfig) {
      try {
        config = (await window.electronAPI.empresas.getConfig(empresaId)) ?? config
      } catch {
        // segue sem config
      }
    }
    if (!deveEmitirCupomFiscalAutomatico(config, pagamentos)) return 'nao_aplica'

    setEmitindoNfceId(vendaId)
    setNfceModalMessage({ type: 'info', text: 'Emitindo NFC-e. Aguarde...' })
    try {
      const result = await window.electronAPI.vendas.emitirNfce(vendaId)
      if (!result.ok) {
        const em = result.error ?? 'Erro ao emitir NFC-e.'
        op.error(em)
        setNfceModalMessage({ type: 'error', text: em })
        return 'falhou'
      }
      op.saved('NFC-e emitida automaticamente.')
      setNfceModalMessage({ type: 'success', text: 'NFC-e emitida automaticamente.' })
      setUltimaVendaNfceEmitida(true)
      // Não imprime sozinho: a pré-visualização mostra o cupom fiscal e imprime só ao confirmar (economiza papel).
      if (empresaId && window.electronAPI?.vendas) {
        const { dataInicio, dataFim } = getHojeRange()
        window.electronAPI.vendas
          .list(empresaId, { dataInicio, dataFim, limit: 500 })
          .then(setVendasDia)
          .catch(() => {})
      }
      return 'emitida'
    } catch (err) {
      op.failed(err, 'Erro ao emitir NFC-e.')
      setNfceModalMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao emitir NFC-e.',
      })
      return 'falhou'
    } finally {
      setEmitindoNfceId(null)
    }
  }

  const finalizar = async () => {
    setErro('')
    if (!caixaAberto) {
      setErro('Abra o caixa antes de vender.')
      return
    }
    if (cart.length === 0) {
      setErro('Adicione itens ao carrinho.')
      return
    }
    if (!vendedorId) {
      setErro('Selecione o vendedor antes de finalizar.')
      setPagamentoDrawerAberto(false)
      setVendedorModalAberto(true)
      return
    }
    const vendedorSelecionado = vendedores.find((v) => v.id === vendedorId)
    if (!vendedorSelecionado || !usuarioPodeSerVendedor(vendedorSelecionado.role)) {
      setErro('Somente vendedores (caixa) ou administradores podem ser vinculados à venda.')
      setPagamentoDrawerAberto(false)
      setVendedorModalAberto(true)
      return
    }
    const totalPag = payments.reduce((a, p) => a + p.valor, 0)
    if (Math.abs(totalPag - total) > 0.01) {
      setErro(
        `Total dos pagamentos (${formatMoney(totalPag)}) deve ser igual ao total (${formatMoney(total)}).`
      )
      return
    }
    setFinalizando(true)
    const pagamentosFinalizados = payments.map((p) => ({ forma: p.forma, valor: p.valor }))
    try {
      const temPrazo = pagamentosFinalizados.some((p) => p.forma === 'A_PRAZO')
      const venda = await window.electronAPI.vendas.finalizar({
        empresa_id: empresaId,
        usuario_id: vendedorId,
        cliente_id: clienteId || undefined,
        itens: cart.map((i) => ({
          produto_id: i.produto_id,
          descricao: i.descricao,
          preco_unitario: i.preco_unitario,
          quantidade: i.quantidade,
          desconto: i.desconto,
        })),
        pagamentos: pagamentosFinalizados.map((p) => ({ forma: p.forma, valor: p.valor })),
        desconto_total: descontoTotal - acrescimoTotal,
        troco: temPrazo ? 0 : trocoVenda,
        data_vencimento: temPrazo ? parcelasVenda[0]?.vencimento : undefined,
        parcelas: temPrazo ? parcelasVenda : undefined,
      })
      op.saved(`Venda #${venda.numero} registrada com sucesso.`)
      setUltimaVendaId(venda.id)
      setUltimaVendaNfceEmitida(false)
      setCart([])
      setDescontoTotal(0)
      setAcrescimoTotal(0)
      setPayments([])
      setTrocoVenda(0)
      setObservacaoVenda('')
      setParcelamento(null)
      // Sem isto, a próxima venda saía no nome do cliente anterior com a busca vazia.
      setClienteId('')
      setClienteSearch('')
      setCpfBusca('')
      setCpfNaoEncontrado(false)
      fecharPagamentoDrawer()
      setVendedorId('')
      setVendedorModalAberto(true)
      // Com o Agiliza Impressão ligado neste computador, o cupom sai direto, sem pré-visualização.
      // Sempre abre a pré-visualização: o cupom só é impresso quando o operador confirma (Enter ou botão),
      // para não gastar papel em toda venda. Com o Agiliza Impressão ligado, a confirmação manda direto para ele.
      setCupomPreviewModalAberto(true)
      void emitirNfceAutomaticoSeAplicavel(venda.id, pagamentosFinalizados)
    } catch (err) {
      op.failed(err, 'Erro ao finalizar venda.')
      setErro(err instanceof Error ? err.message : 'Erro ao finalizar venda.')
    } finally {
      setFinalizando(false)
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Com uma janela por cima, os atalhos do pagamento (1 a 5, F2, F3, Esc) ficam com ela.
      if (parcelasAberto || clienteRapidoAberto) {
        if (/^F\d+$/.test(e.key)) e.preventDefault()
        return
      }
      const el = document.activeElement
      const isInput = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).getAttribute('contenteditable') === 'true')
      if (vendedorModalAberto && /^[1-9]$/.test(e.key) && !isInput) {
        e.preventDefault()
        const idx = Number(e.key) - 1
        const vendedor = vendedores[idx]
        if (vendedor) {
          setVendedorId(vendedor.id)
          setErro('')
          setVendedorModalAberto(false)
          window.setTimeout(() => focarCampoLeitor(), 80)
        }
        return
      }
      if (vendedorModalAberto) {
        if (e.key === 'Enter' && vendedorId && !isInput) {
          e.preventDefault()
          confirmarVendedorEContinuar()
        }
        return
      }
      if (e.key === 'Escape' && !isInput) {
        if (formasExtrasAberto) {
          e.preventDefault()
          setFormasExtrasAberto(false)
        } else if (pagamentoDrawerAberto) {
          e.preventDefault()
          fecharPagamentoDrawer()
        } else if (itemMenuAbertoId) {
          e.preventDefault()
          setItemMenuAbertoId(null)
        } else if (itemEdit) {
          e.preventDefault()
          setItemEdit(null)
          setItemEditValor('')
        }
        return
      }
      const isLeitor = (el as HTMLElement)?.getAttribute?.('data-pdv-search') === 'true'
      if (e.key === 'F2' && (!isInput || isLeitor)) {
        e.preventDefault()
        abrirPagamentoDrawer()
        return
      }
      // F3 (ou Ctrl+Enter): finaliza a venda quando o pagamento já fecha o total.
      if (pagamentoDrawerAberto && (e.key === 'F3' || (e.ctrlKey && e.key === 'Enter'))) {
        e.preventDefault()
        if (Math.abs(valorRestante) <= 0.015 && total > 0 && cart.length > 0) {
          finalizar()
        }
        return
      }
      if (e.key === 'F3') {
        // Fora do pagamento, só impede a busca do navegador (F3) de abrir por cima do PDV.
        e.preventDefault()
        return
      }
      if (e.key === 'F9' && (!isInput || isLeitor)) {
        e.preventDefault()
        cancelarVenda()
        return
      }
      if (e.key === 'F11') {
        e.preventDefault()
        document.documentElement.requestFullscreen?.().catch(() => {})
        return
      }
      // 1 a 5 lançam em Dinheiro, Pix, Crédito, Débito e Outros. Nos campos do pagamento (valor, cliente,
      // desconto) os números continuam sendo digitados; o campo de busca de produto atrás não conta.
      if (
        pagamentoDrawerAberto &&
        /^[1-5]$/.test(e.key) &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (!isInput || isLeitor)
      ) {
        e.preventDefault()
        lancarNaForma(FORMAS[Number(e.key) - 1]?.value)
        return
      }
      if (e.altKey && /^[1-7]$/.test(e.key) && pagamentoDrawerAberto) {
        e.preventDefault()
        lancarNaForma(FORMAS[Number(e.key) - 1]?.value)
        return
      }
      if (e.ctrlKey && e.key === '1' && !isInput && pagamentoDrawerAberto) {
        e.preventDefault()
        clienteSearchRef.current?.focus()
        return
      }
      if (e.ctrlKey && e.key === '2' && !isInput && pagamentoDrawerAberto) {
        e.preventDefault()
        document.getElementById('pdv-cpf-busca')?.focus()
        return
      }
      if (e.ctrlKey && e.key === '3' && !isInput && pagamentoDrawerAberto) {
        e.preventDefault()
        valorPagRef.current?.focus()
        return
      }
      if (e.ctrlKey && e.key === '4' && !isInput && pagamentoDrawerAberto) {
        e.preventDefault()
        document.getElementById('pdv-tipo-desc-acres')?.focus()
        return
      }
      if (e.key === 'F4') {
        e.preventDefault()
        if (painelProdutosAberto) fecharPainelProdutos()
        else abrirPainelProdutos()
        return
      }
      if (e.key === ' ' && (!isInput || (isLeitor && !search.trim()))) {
        e.preventDefault()
        if (painelProdutosAberto) fecharPainelProdutos()
        else abrirPainelProdutos()
        return
      }
      if (e.ctrlKey && e.key === 'v' && !isInput) {
        e.preventDefault()
        focarVendedor()
        return
      }
      if (e.key === 'F5') {
        e.preventDefault()
        focarCampoLeitor()
      }
      if (e.key === 'Enter' && (e.target as HTMLElement).getAttribute('data-pdv-search') === 'true') {
        e.preventDefault()
        lancarPorBusca()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    lancarPorBusca,
    vendedores,
    vendedorId,
    vendedorModalAberto,
    confirmarVendedorEContinuar,
    navigate,
    cancelarVenda,
    pagamentoDrawerAberto,
    fecharPagamentoDrawer,
    abrirPagamentoDrawer,
    valorRestante,
    total,
    cart.length,
    finalizar,
    addPayment,
    focarVendedor,
    painelProdutosAberto,
    abrirPainelProdutos,
    fecharPainelProdutos,
    formasExtrasAberto,
    itemMenuAbertoId,
    itemEdit,
    search,
    parcelasAberto,
    clienteRapidoAberto,
  ])

  const handleSangria = async () => {
    setSangriaErro('')
    if (!caixaAberto) {
      setSangriaErro('Abra o caixa antes de registrar sangria.')
      return
    }
    const valor = lerNumero(sangriaValor) ?? 0
    if (valor <= 0) {
      setSangriaErro('Informe um valor maior que zero.')
      return
    }
    setSangriaLoading(true)
    try {
      await window.electronAPI.caixa.registrarMovimento({
        caixa_id: caixaAberto.id,
        empresa_id: empresaId,
        tipo: 'SANGRIA',
        valor,
        motivo: sangriaMotivo.trim() || undefined,
        usuario_id: userId,
      })
      op.saved('Sangria registrada.')
      setSangriaValor('')
      setSangriaMotivo('')
      setSangriaModalAberto(false)
    } catch (err) {
      setSangriaErro(err instanceof Error ? err.message : 'Erro ao registrar sangria.')
    } finally {
      setSangriaLoading(false)
    }
  }

  const abrirFecharCaixaModal = useCallback(async () => {
    if (!caixaAberto || !window.electronAPI?.caixa?.getResumoFechamento) return
    if (cart.length > 0) {
      op.error('Finalize ou cancele a venda em andamento antes de fechar o caixa.')
      return
    }
    if (pagamentoDrawerAberto) {
      op.error('Feche a finalização da venda antes de fechar o caixa.')
      return
    }
    setFecharCaixaLoading(true)
    try {
      const resumo = await window.electronAPI.caixa.getResumoFechamento(caixaAberto.id)
      setResumoFechamento(resumo)
      setValorCaixaContado(textoNumero(Number(resumo.saldo_atual)))
      try {
        const saved = window.localStorage?.getItem(`agiliza:caixa:proximoValorAbertura:${empresaId}`)
        const num = saved != null ? Number(saved) : NaN
        setValorManterProximoCaixa(!Number.isNaN(num) && num > 0 ? textoNumero(num) : '')
      } catch {
        setValorManterProximoCaixa('')
      }
      setFecharCaixaModalAberto(true)
    } catch (err) {
      op.failed(err, 'Erro ao carregar resumo para fechamento de caixa.')
    } finally {
      setFecharCaixaLoading(false)
    }
  }, [caixaAberto, cart.length, pagamentoDrawerAberto, empresaId, op])

  const abrirAberturaCaixaModal = useCallback(() => {
    if (caixaAberto) return
    setErro('')
    try {
      const saved = window.localStorage?.getItem(`agiliza:caixa:proximoValorAbertura:${empresaId}`)
      const num = saved != null ? Number(saved) : NaN
      setValorAberturaPdv(!Number.isNaN(num) && num > 0 ? textoNumero(num) : '')
    } catch {
      setValorAberturaPdv('')
    }
    setAbrirCaixaModalAberto(true)
  }, [caixaAberto, empresaId])

  const handleImprimir = async (vendaId: string) => {
    setImprimindoId(vendaId)
    setErro('')
    try {
      const result = await window.electronAPI.cupom.imprimir(vendaId)
      if (!result.ok) {
        const em = result.error ?? 'Erro ao imprimir cupom.'
        op.error(em)
        setErro(em)
      } else {
        op.saved('Cupom enviado para impressão.')
      }
    } finally {
      setImprimindoId(null)
    }
  }

  /** Imprime o cupom fiscal completo (com chave, QR code, tributos) — usado após emitir NFC-e. */
  const handleImprimirCupomFiscal = async (vendaId: string) => {
    setImprimindoId(vendaId)
    setNfceModalMessage(null)
    try {
      const result = await window.electronAPI.cupom.imprimirNfce(vendaId)
      if (result.ok) {
        setNfceModalMessage({ type: 'success', text: 'Cupom fiscal enviado para impressão.' })
      } else {
        setNfceModalMessage({ type: 'error', text: result.error ?? 'Erro ao imprimir cupom fiscal.' })
      }
    } finally {
      setImprimindoId(null)
    }
  }

  const imprimirNfceRecemEmitida = async (vendaId: string) => {
    setImprimindoId(vendaId)
    let erroImpressao: string | null = null
    try {
      const result = await window.electronAPI.cupom.imprimirNfce(vendaId)
      if (!result.ok) erroImpressao = result.error ?? 'Erro ao imprimir cupom fiscal.'
    } catch (err) {
      erroImpressao = err instanceof Error ? err.message : 'Erro ao imprimir cupom fiscal.'
    } finally {
      setImprimindoId(null)
    }
    if (erroImpressao) {
      const texto = `NFC-e emitida, mas não foi impressa: ${erroImpressao}`
      op.error(texto)
      setNfceModalMessage({ type: 'error', text: texto })
    } else {
      setNfceModalMessage({ type: 'success', text: 'NFC-e emitida e enviada para impressão.' })
    }
  }

  /** Emissão pedida no botão "Emitir NFC-e": ao ser autorizada, já manda o cupom fiscal para a impressora. */
  const handleEmitirNfce = async (vendaId: string) => {
    setEmitindoNfceId(vendaId)
    setNfceModalMessage(null)
    let emitida = false
    try {
      const result = await window.electronAPI.vendas.emitirNfce(vendaId)
      if (result.ok) {
        emitida = true
        op.saved('NFC-e emitida com sucesso.')
        setNfceModalMessage({ type: 'success', text: 'NFC-e emitida com sucesso.' })
        setUltimaVendaNfceEmitida(true)
        if (empresaId && window.electronAPI?.vendas) {
          const { dataInicio, dataFim } = getHojeRange()
          window.electronAPI.vendas
            .list(empresaId, { dataInicio, dataFim, limit: 500 })
            .then(setVendasDia)
            .catch(() => {})
        }
      } else {
        const em = result.error ?? 'Erro ao emitir NFC-e.'
        op.error(em)
        setNfceModalMessage({ type: 'error', text: em })
      }
    } catch (err) {
      op.failed(err, 'Erro ao emitir NFC-e.')
      setNfceModalMessage({ type: 'error', text: err instanceof Error ? err.message : 'Erro ao emitir NFC-e.' })
    } finally {
      setEmitindoNfceId(null)
    }
    // Fora do try: falha na impressora não pode aparecer como falha na emissão.
    if (emitida) await imprimirNfceRecemEmitida(vendaId)
  }

  const abrirDetalhesVenda = useCallback((vendaId: string) => {
    setVendaDetalheId(vendaId)
  }, [])

  const abrirCupomVenda = useCallback((vendaId: string) => {
    setUltimaVendaId(vendaId)
    setCupomPreviewHtml(null)
    setNfceModalMessage(null)
    setCupomPreviewModalAberto(true)
  }, [])

  const handleReimprimirVenda = async (v: VendaComNfce) => {
    if (v.status !== 'CONCLUIDA') return
    if (v.nfce_emitida) await handleImprimirCupomFiscal(v.id)
    else await handleImprimir(v.id)
  }

  const valorUnitarioFoco = Number(produtoFoco?.preco) || 0
  const valorTotalFoco = valorUnitarioFoco * qtyLancar
  const totalItens = cart.reduce((acc, i) => acc + i.quantidade, 0)

  const clienteSelecionado = useMemo(
    () => clientes.find((c) => c.id === clienteId) ?? null,
    [clientes, clienteId]
  )

  const clientesFiltrados = useMemo(
    () => filtrarClientes(clientes, clienteSearch).slice(0, 8),
    [clientes, clienteSearch]
  )

  const enderecoCliente = clienteSelecionado ? formatEnderecoCliente(clienteSelecionado) : ''

  const selecionarCliente = (c: Cliente) => {
    setClienteId(c.id)
    setClienteSearch(c.nome)
    setCpfBusca(formatCpfCnpj(c.cpf_cnpj))
    setCpfNaoEncontrado(false)
    setMostrarEndereco(true)
    setMostrarObservacao(true)
  }

  const buscarClientePorCpf = () => {
    if (!cpfBusca.trim()) return
    const found = acharClientePorDocumento(clientes, cpfBusca)
    if (found) selecionarCliente(found)
    else setCpfNaoEncontrado(true)
  }

  const clienteOptions = [
    { value: '', label: 'Consumidor final' },
    ...clientes.map((c) => ({ value: c.id, label: c.nome })),
  ]
  const vendedorOptions = [
    { value: '', label: 'Selecione o vendedor (1, 2, 3...)' },
    ...vendedores.map((v, idx) => ({
      value: v.id,
      label: `${idx + 1} — ${v.nome}`,
    })),
  ]

  const vendasDiaFiltradas = useMemo(() => {
    const term = searchVendasDia.trim()
    const base = term
      ? vendasDia.filter((v) => {
          const digits = term.replace(/\D/g, '')
          if (String(v.numero).includes(term)) return true
          if (digits && String(v.numero).includes(digits)) return true
          return false
        })
      : vendasDia
    return [...base].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )
  }, [vendasDia, searchVendasDia])

  const vendasDiaResumo = useMemo(() => {
    const concluidas = vendasDiaFiltradas.filter((v) => v.status === 'CONCLUIDA')
    return {
      total: vendasDiaFiltradas.length,
      concluidas: concluidas.length,
      soma: concluidas.reduce((acc, v) => acc + liquidoVenda(v), 0),
    }
  }, [vendasDiaFiltradas, liquidoVenda])

  /** Total do dia para a meta — sem o filtro de busca da janela. */
  const vendidoHojeTotal = useMemo(
    () => vendasDia.filter((v) => v.status === 'CONCLUIDA').reduce((acc, v) => acc + liquidoVenda(v), 0),
    [vendasDia, liquidoVenda]
  )

  /** Nome no ranking "Mais vendidos hoje": variações entram com o nome do produto pai. */
  const descreverProdutoResumo = useCallback(
    (produtoId: string): string | null => {
      const prod = catalogo.find((p) => p.id === produtoId)
      if (!prod) return null
      const paiId = (prod as ProdutoPdv).produto_pai_id
      if (!paiId) return prod.nome
      return catalogo.find((p) => p.id === paiId)?.nome ?? prod.nome
    },
    [catalogo]
  )

  const nomeVendedorPorId = useMemo(() => new Map(vendedores.map((u) => [u.id, u.nome])), [vendedores])

  useEffect(() => {
    setNovoVendedorId(vendaDetalhe?.venda.usuario_id ?? '')
  }, [vendaDetalhe])

  /** Admin corrige a venda lançada no nome do vendedor errado. */
  const salvarVendedorDaVenda = useCallback(async () => {
    const api = window.electronAPI?.vendas
    if (!vendaDetalheId || !novoVendedorId || !api?.updateVendedor) return
    setSalvandoVendedor(true)
    try {
      await api.updateVendedor(vendaDetalheId, novoVendedorId)
      setVendasDia((prev) => prev.map((v) => (v.id === vendaDetalheId ? { ...v, usuario_id: novoVendedorId } : v)))
      setVendaDetalheRecarga((n) => n + 1)
      op.saved(`Vendedor alterado para ${nomeVendedorPorId.get(novoVendedorId) ?? 'o selecionado'}.`)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível alterar o vendedor.')
    } finally {
      setSalvandoVendedor(false)
    }
  }, [vendaDetalheId, novoVendedorId, nomeVendedorPorId, op])

  const vendasHojePorVendedor = useMemo(() => {
    const mapa = new Map<string, { id: string; nome: string; total: number; vendas: number }>()
    for (const v of vendasDia) {
      if (v.status !== 'CONCLUIDA') continue
      const id = v.usuario_id || 'sem-vendedor'
      const atual = mapa.get(id) ?? { id, nome: nomeVendedorPorId.get(v.usuario_id) ?? 'Sem vendedor', total: 0, vendas: 0 }
      atual.total += liquidoVenda(v)
      atual.vendas += 1
      mapa.set(id, atual)
    }
    return [...mapa.values()].sort((a, b) => b.total - a.total)
  }, [vendasDia, nomeVendedorPorId, liquidoVenda])

  const vendaDetalheLista = useMemo(
    () => (vendaDetalheId ? vendasDia.find((v) => v.id === vendaDetalheId) ?? null : null),
    [vendaDetalheId, vendasDia]
  )

  /** Card de produto do painel "Buscar produto" (grade principal e fileira de mais vendidos). */
  const renderCardProdutoPainel = (p: Produto, posicaoRanking?: number) => {
    const imagem = produtoImagens[p.id]
    const aguardandoImagem = imagem === undefined
    const filhos = filhosByPai.get(p.id) ?? []
    const temVar = filhos.length > 0 || parseVariacaoEixos((p as ProdutoPdv).variacao_eixos_json).length > 0
    const preco = precoPaiExibicao(p, filhos)
    return (
      <button
        key={posicaoRanking ? `top-${p.id}` : p.id}
        type="button"
        className="pdv-produto-card"
        onClick={() => escolherProduto({ ...p, imagem: imagem ?? p.imagem ?? null })}
        disabled={!caixaAberto}
      >
        <div className="pdv-produto-card-img">
          {imagem ? (
            <ProdutoMiniatura src={imagem} />
          ) : (
            <ProdutoPlaceholder loading={aguardandoImagem} />
          )}
          {posicaoRanking && (
            <span className="pdv-produto-card-rank" aria-label={`${posicaoRanking}º mais vendido`}>
              {posicaoRanking}º
            </span>
          )}
          {temVar && <span className="pdv-produto-card-badge">Variações</span>}
        </div>
        <div className="pdv-produto-card-body">
          <span className="pdv-produto-card-nome">{p.nome}</span>
          <span className="pdv-produto-card-preco">
            {temVar && filhos.length > 1 ? 'A partir de ' : ''}
            {formatMoney(preco)}
          </span>
        </div>
      </button>
    )
  }

  if (!empresaId) {
    return (
      <Layout>
        <div className="pdv-pro pdv-pro--empty">
          <PageTitle title="PDV" subtitle="Sessão inválida." />
        </div>
      </Layout>
    )
  }

  if (!podeOperarVendas) {
    return (
      <Layout>
        <div className="pdv-pro pdv-pro--empty">
          <PageTitle
            title="PDV"
            subtitle="Somente vendedores (caixa) e administradores podem realizar vendas."
          />
          <Alert variant="warning">
            Seu perfil não tem permissão para operar vendas no PDV. Peça a um administrador para
            ajustar seu acesso ou use um usuário vendedor.
          </Alert>
        </div>
      </Layout>
    )
  }

  return (
    <Layout>
      <div className="pdv-pro pdv-pro--minimal">
        <div className="pdv-page pdv-page--pro">
            <div className="pdv-main-grid-wrap">
              {vendedorModalAberto && (
                <div
                  className="pdv-vendedor-tela-cheia"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="pdv-vendedor-tela-cheia-titulo"
                >
                  {vendedorId && (
                    <button
                      type="button"
                      className="pdv-vendedor-tela-cheia-dismiss"
                      onClick={() => setVendedorModalAberto(false)}
                      aria-label="Fechar seleção de vendedor"
                    >
                      ×
                    </button>
                  )}
                  {caixaAberto && (
                    <span className="pdv-caixa-livre-badge">Caixa livre</span>
                  )}
                  {empresaConfig?.logo ? (
                    <img
                      src={empresaConfig.logo}
                      alt=""
                      className="pdv-vendedor-tela-cheia-logo"
                    />
                  ) : (
                    <div className="pdv-caixa-livre-placeholder pdv-vendedor-tela-cheia-placeholder">
                      <Package size={48} strokeWidth={1.2} />
                      <span>{empresaConfig?.nome?.trim() || 'Sua loja'}</span>
                    </div>
                  )}
                  <h2 id="pdv-vendedor-tela-cheia-titulo" className="pdv-vendedor-tela-cheia-title">
                    Quem está atendendo?
                  </h2>
                  <p className="pdv-vendedor-tela-cheia-hint">
                    Selecione o vendedor para liberar o PDV. Usamos para relatórios e comissões.
                    Após cada venda, esta tela volta para a próxima.
                  </p>
                  <div className="pdv-vendedor-tela-cheia-field">
                    <label className="pdv-field-label" htmlFor="pdv-vendedor-tela-cheia-select">
                      <User size={16} /> Vendedor
                    </label>
                    <Select
                      ref={vendedorSelectRef}
                      id="pdv-vendedor-tela-cheia-select"
                      options={vendedorOptions}
                      value={vendedorId}
                      onChange={(e) => {
                        setVendedorId(e.target.value)
                        setErro('')
                      }}
                    />
                  </div>
                  {erro && !pagamentoDrawerAberto && (
                    <Alert variant="error">{erro}</Alert>
                  )}
                  <div className="pdv-vendedor-tela-cheia-actions">
                    <Button
                      type="button"
                      variant="primary"
                      size="lg"
                      fullWidth
                      onClick={confirmarVendedorEContinuar}
                      disabled={!vendedorId}
                    >
                      Continuar para o PDV
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="lg"
                      fullWidth
                      onClick={() => {
                        setSearchVendasDia('')
                        setVendasDiaModalAberto(true)
                      }}
                    >
                      <Receipt size={16} strokeWidth={1.75} /> Ver vendas de hoje
                    </Button>
                  </div>
                </div>
              )}

              <div
                className={`pdv-grid pdv-grid--design${pagamentoDrawerAberto ? ' pdv-grid--oculto' : ''}`}
                aria-hidden={vendedorModalAberto || pagamentoDrawerAberto}
              >
                <section className="pdv-entrada pdv-entrada--design">
                  <div className="pdv-pdv-toolbar card">
                    <div className="pdv-pdv-toolbar-main">
                      <div className="pdv-field pdv-vendedor-row pdv-vendedor-row--inline">
                        <label className="pdv-field-label" htmlFor="pdv-vendedor-select">
                          <User size={14} /> Vendedor <span className="pdv-kbd">Ctrl+V</span>
                        </label>
                        <Select
                          id="pdv-vendedor-select"
                          options={vendedorOptions}
                          value={vendedorId}
                          onChange={(e) => {
                            const next = e.target.value
                            setVendedorId(next)
                            setErro('')
                            if (!next) setVendedorModalAberto(true)
                          }}
                        />
                      </div>
                      <div className="pdv-pdv-toolbar-meta">
                        {!caixaAberto && (
                          <span className="pdv-caixa-fechado-badge">Caixa fechado</span>
                        )}
                        {!vendedorId && (
                          <span className="pdv-vendedor-aviso">Vendedor obrigatório</span>
                        )}
                      </div>
                    </div>
                    <div className="pdv-quick-actions">
                      <button
                        type="button"
                        className="pdv-quick-action pdv-quick-action--success"
                        onClick={abrirAberturaCaixaModal}
                        disabled={!!caixaAberto || abrindoCaixaPdv}
                      >
                        <Unlock size={15} strokeWidth={1.75} />
                        Abrir caixa
                      </button>
                      <button
                        type="button"
                        className="pdv-quick-action"
                        onClick={() => {
                          setSangriaErro('')
                          setSangriaValor('')
                          setSangriaMotivo('')
                          setSangriaModalAberto(true)
                        }}
                        disabled={!caixaAberto}
                      >
                        <ArrowDownCircle size={15} strokeWidth={1.75} />
                        Sangria
                      </button>
                      <button
                        type="button"
                        className="pdv-quick-action pdv-quick-action--danger"
                        onClick={() => void abrirFecharCaixaModal()}
                        disabled={!caixaAberto || fecharCaixaLoading}
                      >
                        <Lock size={15} strokeWidth={1.75} />
                        {fecharCaixaLoading ? 'Carregando...' : 'Fechar caixa'}
                      </button>
                      <button
                        type="button"
                        className="pdv-quick-action"
                        onClick={() => {
                          setSearchVendasDia('')
                          setVendasDiaModalAberto(true)
                        }}
                      >
                        <Receipt size={15} strokeWidth={1.75} />
                        Vendas de hoje
                      </button>
                      <button
                        type="button"
                        className="pdv-quick-action"
                        onClick={() => abrirDevolucao(null)}
                        title="Devolver mercadoria ao estoque"
                      >
                        <RotateCcw size={15} strokeWidth={1.75} />
                        Devolução
                      </button>
                      <button
                        type="button"
                        className="pdv-quick-action pdv-quick-action--buscar"
                        onClick={abrirPainelProdutos}
                      >
                        <Search size={15} strokeWidth={1.75} />
                        Buscar produto
                        <span className="pdv-quick-action-kbd">F4</span>
                      </button>
                    </div>
                  </div>

                  <div className="pdv-lancamento-card card">
                    <div className="pdv-lancamento-grid">
                      <div className="pdv-field pdv-field--produto">
                        <label className="pdv-field-label">Produto/Código</label>
                        <div className="pdv-search-wrap pdv-search-wrap--leitor">
                          <Search size={16} className="pdv-search-icon" />
                          <input
                            ref={searchInputRef}
                            type="text"
                            data-pdv-search="true"
                            className="input-el pdv-search"
                            placeholder="Escaneie o código ou busque o produto..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                lancarPorBusca()
                                return
                              }
                              if (e.key === 'ArrowDown') {
                                e.preventDefault()
                                abrirPainelProdutos()
                              }
                            }}
                            onBlur={() => {
                              window.setTimeout(() => {
                                if (elementoMantemFocoLeitor(document.activeElement)) return
                                focarCampoLeitor()
                              }, 0)
                            }}
                            disabled={!caixaAberto || !vendedorId}
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                            autoFocus={!vendedorModalAberto && !!vendedorId && !!caixaAberto && !telaDeToque()}
                          />
                          <button
                            type="button"
                            className="pdv-search-catalog-btn"
                            onClick={abrirPainelProdutos}
                            disabled={!caixaAberto || !vendedorId}
                            title="Abrir lista de produtos (F4)"
                          >
                            <LayoutGrid size={15} strokeWidth={2} />
                            Lista
                            <kbd>F4</kbd>
                          </button>
                        </div>
                      </div>
                      <div className="pdv-field pdv-field--qty">
                        <label className="pdv-field-label">Quantidade</label>
                        <CampoNumero
                          casas={0}
                          min={1}
                          max={99999}
                          valor={qtyLancar}
                          onValor={(n) => setQtyLancar(n || 1)}
                          onBlur={() => window.setTimeout(() => focarCampoLeitor(), 0)}
                          aria-label="Quantidade"
                        />
                      </div>
                      <div className="pdv-field pdv-field--unit">
                        <label className="pdv-field-label">Valor unitário</label>
                        <input
                          type="text"
                          readOnly
                          value={valorUnitarioFoco > 0 ? formatMoney(valorUnitarioFoco) : 'R$ 0,00'}
                          className="input-el pdv-valor-readonly"
                        />
                      </div>
                      <div className="pdv-field pdv-field--total-item">
                        <label className="pdv-field-label">Valor total</label>
                        <input
                          type="text"
                          readOnly
                          value={valorTotalFoco > 0 ? formatMoney(valorTotalFoco) : 'R$ 0,00'}
                          className="input-el pdv-valor-readonly pdv-valor-total"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={lancarPorBusca}
                        disabled={!caixaAberto || !vendedorId || !search.trim() || produtos.length === 0 || catalogoLoading}
                        className="pdv-btn-inserir"
                      >
                        Inserir
                      </Button>
                    </div>
                  </div>

                  <div className="pdv-cupom-card card">
                    <div className={`pdv-cupom-tabela-wrap pdv-cupom-tabela-wrap--design ${caixaAberto && cart.length === 0 ? 'pdv-cupom-tabela-wrap--idle' : ''}`}>
                      {caixaAberto && cart.length === 0 ? (
                        <div className="pdv-caixa-livre">
                          <span className="pdv-caixa-livre-badge">Caixa livre</span>
                          {empresaConfig?.logo ? (
                            <img src={empresaConfig.logo} alt="" className="pdv-caixa-livre-logo" />
                          ) : (
                            <div className="pdv-caixa-livre-placeholder">
                              <Package size={40} strokeWidth={1.2} />
                              <span>{empresaConfig?.nome?.trim() || 'Sua loja'}</span>
                            </div>
                          )}
                        </div>
                      ) : cart.length === 0 ? (
                        <p className="pdv-cart-empty">Nenhum item. Escaneie ou busque um produto.</p>
                      ) : (
                        <table className="table pdv-cupom-table pdv-cupom-table--design">
                          <thead>
                            <tr>
                              <th>Item</th>
                              <th>Qt.</th>
                              <th>Valor unit.</th>
                              <th>Desconto</th>
                              <th>Acréscimo</th>
                              <th>Valor total</th>
                              <th>Ações</th>
                            </tr>
                          </thead>
                          <tbody>
                            {cart.map((i) => (
                              <tr key={i.linha_id}>
                                <td className="pdv-cupom-desc">{i.descricao}</td>
                                <td className="pdv-cupom-qtd-cell">
                                  <div className="pdv-qty-stepper">
                                    <button
                                      type="button"
                                      className="pdv-qty-stepper-btn"
                                      onClick={() => alterarQuantidade(i.linha_id, -1)}
                                      disabled={i.quantidade <= 1}
                                      aria-label={`Diminuir quantidade de ${i.descricao}`}
                                    >
                                      <Minus size={14} strokeWidth={2.5} />
                                    </button>
                                    <CampoNumero
                                      casas={Number.isInteger(i.quantidade) ? 0 : 3}
                                      valor={i.quantidade}
                                      // Campo vazio mantém a quantidade anterior até a pessoa digitar outra.
                                      onValor={(n) => {
                                        if (n != null && n > 0) updateCartItem(i.linha_id, { quantidade: n })
                                      }}
                                      className="pdv-cart-qty"
                                      aria-label={`Quantidade de ${i.descricao}`}
                                      onBlur={() => window.setTimeout(() => focarCampoLeitor(), 0)}
                                    />
                                    <button
                                      type="button"
                                      className="pdv-qty-stepper-btn"
                                      onClick={() => alterarQuantidade(i.linha_id, 1)}
                                      aria-label={`Aumentar quantidade de ${i.descricao}`}
                                    >
                                      <Plus size={14} strokeWidth={2.5} />
                                    </button>
                                  </div>
                                </td>
                                <td className="pdv-cupom-unit">
                                  <button
                                    type="button"
                                    className="pdv-cupom-unit-btn"
                                    onClick={() => abrirEditItem(i, 'preco')}
                                    title="Alterar valor unitário"
                                    aria-label={`Alterar valor unitário de ${i.descricao}`}
                                  >
                                    <span>{formatMoney(i.preco_unitario)}</span>
                                    <Pencil size={13} strokeWidth={2} />
                                  </button>
                                </td>
                                <td className={`pdv-cupom-desc-val${i.desconto > 0 ? ' pdv-cupom-desc-val--tem' : ''}`}>{formatMoney(i.desconto)}</td>
                                <td className="pdv-cupom-desc-val">R$ 0,00</td>
                                <td className="pdv-cupom-total">
                                  {formatMoney(((Number(i.preco_unitario) || 0) * i.quantidade - (Number(i.desconto) || 0)))}
                                </td>
                                <td className="pdv-cupom-acoes-cell">
                                  <div className="pdv-item-acoes-inline">
                                    <button
                                      type="button"
                                      className="pdv-item-acao-btn pdv-item-acao-btn--danger"
                                      onClick={() => removeFromCart(i.linha_id)}
                                      title="Remover item"
                                      aria-label={`Remover ${i.descricao}`}
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                    <div className="pdv-item-menu-wrap">
                                    <button
                                      type="button"
                                      className="pdv-item-acao-btn"
                                      onClick={() =>
                                        setItemMenuAbertoId(itemMenuAbertoId === i.linha_id ? null : i.linha_id)
                                      }
                                      aria-expanded={itemMenuAbertoId === i.linha_id}
                                      aria-haspopup="menu"
                                      aria-label={`Mais ações para ${i.descricao}`}
                                    >
                                      <MoreVertical size={16} />
                                    </button>
                                    {itemMenuAbertoId === i.linha_id && (
                                      <ul className="pdv-item-menu" role="menu">
                                        <li role="none">
                                          <button
                                            type="button"
                                            role="menuitem"
                                            className="pdv-item-menu-btn"
                                            onClick={() => abrirEditItem(i, 'preco')}
                                          >
                                            <Pencil size={14} />
                                            Alterar valor unitário
                                          </button>
                                        </li>
                                        <li role="none">
                                          <button
                                            type="button"
                                            role="menuitem"
                                            className="pdv-item-menu-btn"
                                            onClick={() => abrirEditItem(i, 'desconto_pct')}
                                          >
                                            <Percent size={14} />
                                            Desconto em %
                                          </button>
                                        </li>
                                        <li role="none">
                                          <button
                                            type="button"
                                            role="menuitem"
                                            className="pdv-item-menu-btn"
                                            onClick={() => abrirEditItem(i, 'desconto_val')}
                                          >
                                            <Banknote size={14} />
                                            Desconto em R$
                                          </button>
                                        </li>
                                        {i.desconto > 0 && (
                                          <li role="none">
                                            <button
                                              type="button"
                                              role="menuitem"
                                              className="pdv-item-menu-btn"
                                              onClick={() => {
                                                updateCartItem(i.linha_id, { desconto: 0 })
                                                setItemMenuAbertoId(null)
                                              }}
                                            >
                                              <X size={14} />
                                              Limpar desconto
                                            </button>
                                          </li>
                                        )}
                                        <li role="separator" className="pdv-item-menu-divider" />
                                        <li role="none">
                                          <button
                                            type="button"
                                            role="menuitem"
                                            className="pdv-item-menu-btn pdv-item-menu-btn--danger"
                                            onClick={() => removeFromCart(i.linha_id)}
                                          >
                                            <Trash2 size={14} />
                                            Remover item
                                          </button>
                                        </li>
                                      </ul>
                                    )}
                                  </div>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>

                  <div className="pdv-rodape-venda">
                    <div className="pdv-resumo-cards">
                      <div className="pdv-resumo-card">
                        <span className="pdv-resumo-card-label">Itens</span>
                        <strong className="pdv-resumo-card-valor">{totalItens}</strong>
                      </div>
                      <div className="pdv-resumo-card">
                        <span className="pdv-resumo-card-label">Subtotal</span>
                        <strong className="pdv-resumo-card-valor">{formatMoney(subtotal)}</strong>
                      </div>
                      <div className={`pdv-resumo-card${descontoTotal > 0 ? '' : ' pdv-resumo-card--zero'}`}>
                        <span className="pdv-resumo-card-label">Descontos</span>
                        <strong className="pdv-resumo-card-valor">{formatMoney(descontoTotal)}</strong>
                      </div>
                      <div className={`pdv-resumo-card${acrescimoTotal > 0 ? '' : ' pdv-resumo-card--zero'}`}>
                        <span className="pdv-resumo-card-label">Acréscimos</span>
                        <strong className="pdv-resumo-card-valor">{formatMoney(acrescimoTotal)}</strong>
                      </div>
                    </div>

                    <div className="pdv-rodape-finalizar">
                      <div className="pdv-total-bar">
                        <span className="pdv-total-bar-sub">Total da compra</span>
                        <span className="pdv-total-bar-label">{formatMoney(total)}</span>
                      </div>
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={abrirPagamentoDrawer}
                        disabled={!caixaAberto || cart.length === 0}
                        className="pdv-btn-finalizar"
                      >
                        <ShoppingCart size={18} strokeWidth={1.75} />
                        Finalizar compra
                        <span className="pdv-kbd">F2</span>
                      </Button>
                    </div>

                    {cart.length > 0 && (
                      <div className="pdv-vitrine-venda" aria-label="Produtos na venda">
                        <span className="pdv-vitrine-venda-titulo">Na venda</span>
                        <ul className="pdv-vitrine-venda-grid">
                          {[...cart].reverse().map((i) => {
                            const img = i.imagem ?? produtoImagens[i.produto_id] ?? null
                            return (
                              <li key={i.linha_id} className="pdv-vitrine-venda-item" title={i.descricao}>
                                <div className="pdv-vitrine-venda-img">
                                  {img ? <img src={img} alt={i.descricao} decoding="async" /> : <ProdutoPlaceholder />}
                                  {i.quantidade !== 1 && (
                                    <span className="pdv-vitrine-venda-qtd">
                                      {Number.isInteger(i.quantidade) ? i.quantidade : i.quantidade.toFixed(3).replace('.', ',')}x
                                    </span>
                                  )}
                                </div>
                                <span className="pdv-vitrine-venda-nome">{i.descricao}</span>
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {pagamentoDrawerAberto && (
                <section className="pdv-pagto" role="region" aria-labelledby="pdv-drawer-title">
                  <header className="pdv-pagto-topo">
                    <button type="button" className="pdv-pagto-voltar" onClick={fecharPagamentoDrawer}>
                      <ChevronLeft size={18} strokeWidth={1.75} />
                      Voltar à venda <span className="pdv-kbd">Esc</span>
                    </button>
                    <span className="pdv-pagto-topo-sep" aria-hidden="true" />
                    <h2 id="pdv-drawer-title" className="pdv-pagto-titulo">Pagamento</h2>
                    <div className="pdv-pagto-topo-info">
                      {caixaAberto && (
                        <span className="pdv-pagto-caixa">
                          <span className="pdv-pagto-caixa-dot" aria-hidden="true" />
                          Caixa aberto
                        </span>
                      )}
                      {vendedorId && (
                        <span className="pdv-pagto-vendedor">
                          Vendedor <strong>{vendedorOptions.find((o) => o.value === vendedorId)?.label ?? ''}</strong>
                        </span>
                      )}
                    </div>
                  </header>

                  <div className="pdv-pagto-totais">
                    <div className="pdv-pagto-total pdv-pagto-total--detalhe">
                      <span>Subtotal · {totalItens} {totalItens === 1 ? 'item' : 'itens'}</span>
                      <strong>{formatMoney(subtotal)}</strong>
                    </div>
                    <div className="pdv-pagto-total pdv-pagto-total--detalhe">
                      <span>{acrescimoTotal > 0 && descontoTotal <= 0 ? 'Acréscimo' : 'Desconto'}</span>
                      <strong className={descontoTotal > 0 ? 'pdv-pagto-total--desconto' : ''}>
                        {acrescimoTotal > 0 && descontoTotal <= 0
                          ? `+ ${formatMoney(acrescimoTotal)}`
                          : descontoTotal > 0
                            ? `− ${formatMoney(descontoTotal)}`
                            : formatMoney(0)}
                      </strong>
                    </div>
                    <div className="pdv-pagto-total">
                      <span>Total da venda</span>
                      <strong className="pdv-pagto-total--venda">{formatMoney(total)}</strong>
                    </div>
                    <div className={`pdv-pagto-total ${vendaQuitada ? 'pdv-pagto-total--ok' : 'pdv-pagto-total--pendente'}`}>
                      <span>{vendaQuitada ? (trocoVenda > 0 ? 'Quitado · troco' : 'Quitado') : 'Falta pagar'}</span>
                      <strong>{vendaQuitada ? formatMoney(trocoVenda) : formatMoney(Math.max(0, valorRestante))}</strong>
                    </div>
                  </div>

                  <div className={`pdv-pagto-corpo${vendaQuitada ? ' pdv-pagto-corpo--quitada' : ''}`}>
                    <div className="pdv-pagto-principal">
                      {!vendaQuitada && (
                        <div className="pdv-pagto-valor">
                          <label className="pdv-pagto-label" htmlFor="pdv-valor-pagamento">
                            {formaPag === 'DINHEIRO' ? 'Valor recebido' : 'Valor a lançar'}
                            <span className="pdv-kbd">Ctrl+3</span>
                          </label>
                          <div className="pdv-pagto-valor-campo">
                            <span aria-hidden="true">R$</span>
                            <input
                              id="pdv-valor-pagamento"
                              ref={valorPagRef}
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              className="input-el pdv-pagto-valor-input"
                              value={valorPag}
                              placeholder={textoNumero(Math.max(0, valorRestante))}
                              onFocus={selecionarAoFocar}
                              onChange={(e) => setValorPag(limparNumero(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && formaPag === 'A_PRAZO') abrirParcelas()
                                else if (e.key === 'Enter' && podeLancarPagamento) addPayment(formaPag)
                              }}
                            />
                          </div>
                          <p className="pdv-pagto-ajuda">
                            Clique na forma de pagamento para lançar este valor. Vazio, lança o que falta pagar. No
                            dinheiro, digite quanto o cliente entregou para calcular o troco.
                          </p>
                        </div>
                      )}

                      <div className="pdv-pagto-formas-wrap">
                        <h3 className="pdv-pagto-subtitulo">Forma de pagamento</h3>
                        {vendaTemPrazo && (
                          <p className="pdv-pagto-ajuda">
                            Venda registrada como «A prazo». Remova esse lançamento para usar outras formas.
                          </p>
                        )}
                        <div className="pdv-pagto-formas">
                          {FORMAS.map((f) => (
                            <button
                              key={f.value}
                              type="button"
                              className={`pdv-pagto-forma${formaPag === f.value ? ' pdv-pagto-forma--ativa' : ''}`}
                              onClick={() => lancarNaForma(f.value)}
                              disabled={vendaQuitada || vendaTemPrazo}
                            >
                              <span className="pdv-pagto-forma-topo">
                                <span className="pdv-pagto-forma-icone">{f.icon}</span>
                                {f.shortcut && <span className="pdv-kbd">{f.shortcut}</span>}
                              </span>
                              <span className="pdv-pagto-forma-nome">{f.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <aside className="pdv-pagto-lateral">
                      <section className="pdv-pagto-card pdv-pagto-lancados">
                        <div className="pdv-pagto-card-head">
                          <h3 className="pdv-pagto-subtitulo">Pagamentos lançados</h3>
                          <span className="pdv-pagto-pago">Pago {formatMoney(totalPagamentos)}</span>
                        </div>
                        {payments.length === 0 ? (
                          <p className="pdv-pagto-vazio">Nenhum pagamento lançado. Escolha uma forma de pagamento.</p>
                        ) : (
                          <ul className="pdv-pagto-lista">
                            {payments.map((p, idx) => {
                              const forma = FORMAS.find((x) => x.value === p.forma)
                              return (
                                <li key={idx} className="pdv-pagto-item">
                                  <span className="pdv-pagto-item-icone">{forma?.icon}</span>
                                  <span className="pdv-pagto-item-forma">{forma?.label ?? p.forma}</span>
                                  <span className="pdv-pagto-item-valor">{formatMoney(p.valor)}</span>
                                  <button
                                    type="button"
                                    className="pdv-pagto-item-remover"
                                    onClick={() => removePayment(idx)}
                                    aria-label="Remover pagamento"
                                  >
                                    <X size={14} />
                                  </button>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                        {vendaTemPrazo && parcelasVenda.length > 0 && (
                          <div className="pdv-pagto-parcelas">
                            <span>
                              {parcelasVenda.length > 1
                                ? `${parcelasVenda.length}x de ${formatMoney(parcelasVenda[0].valor)} · primeira em `
                                : 'Vence em '}
                              {new Date(`${parcelasVenda[0].vencimento}T12:00:00`).toLocaleDateString('pt-BR')}
                            </span>
                            <button type="button" className="pdv-link" onClick={abrirParcelas}>
                              Alterar
                            </button>
                          </div>
                        )}
                        {trocoVenda > 0 && (
                          <div className="pdv-pagto-troco">
                            <span>Troco</span>
                            <strong>{formatMoney(trocoVenda)}</strong>
                          </div>
                        )}
                      </section>

                      <section className="pdv-pagto-card">
                        <h3 className="pdv-pagto-subtitulo">Cliente</h3>
                        <div className="pdv-cliente-row-design">
                          <div className="pdv-field pdv-field--cliente">
                            <label className="pdv-field-label">
                              Nome ou código <span className="pdv-kbd">Ctrl+1</span>
                            </label>
                            <div className="pdv-search-wrap">
                              <Search size={16} className="pdv-search-icon" />
                              <input
                                ref={clienteSearchRef}
                                type="text"
                                className="input-el pdv-search"
                                placeholder="Buscar cliente..."
                                value={clienteSearch}
                                onChange={(e) => {
                                  setClienteSearch(e.target.value)
                                  // Mexeu no texto: desfaz a seleção para a lista voltar a aparecer.
                                  if (clienteId) {
                                    setClienteId('')
                                    setCpfBusca('')
                                  }
                                  setCpfNaoEncontrado(false)
                                }}
                              />
                              {clienteSearch.trim() && clientesFiltrados.length > 0 && !clienteId && (
                                <ul className="pdv-cliente-sugestoes">
                                  {clientesFiltrados.map((c) => (
                                    <li key={c.id}>
                                      <button type="button" onClick={() => selecionarCliente(c)}>
                                        {c.nome}
                                        {c.cpf_cnpj && <small>{formatCpfCnpj(c.cpf_cnpj)}</small>}
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                          <div className="pdv-field pdv-field--cpf">
                            <label className="pdv-field-label" htmlFor="pdv-cpf-busca">
                              CPF/CNPJ <span className="pdv-kbd">Ctrl+2</span>
                            </label>
                            <input
                              id="pdv-cpf-busca"
                              type="text"
                              className="input-el"
                              placeholder="000.000.000-00"
                              value={cpfBusca}
                              onChange={(e) => {
                                setCpfBusca(e.target.value)
                                setCpfNaoEncontrado(false)
                                if (clienteId) {
                                  setClienteId('')
                                  setClienteSearch('')
                                }
                              }}
                              onKeyDown={(e) => e.key === 'Enter' && buscarClientePorCpf()}
                              onBlur={() => !clienteId && buscarClientePorCpf()}
                            />
                          </div>
                        </div>

                        {!clienteId &&
                          (cpfNaoEncontrado || (clienteSearch.trim() && clientesFiltrados.length === 0)) && (
                            <p className="pdv-cliente-nao-encontrado" role="status">
                              Nenhum cliente encontrado.
                            </p>
                          )}
                        {!clienteId && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="pdv-cliente-novo"
                            leftIcon={<Plus size={16} />}
                            onClick={() => setClienteRapidoAberto(true)}
                          >
                            Cadastrar novo cliente
                          </Button>
                        )}

                        {mostrarEndereco && enderecoCliente && (
                          <div className="pdv-tag-chip">
                            <span>{enderecoCliente}</span>
                            <button type="button" onClick={() => setMostrarEndereco(false)} aria-label="Ocultar endereço">
                              <X size={14} />
                            </button>
                          </div>
                        )}

                        {mostrarObservacao && (
                          <div className="pdv-tag-chip pdv-tag-chip--obs">
                            <input
                              type="text"
                              className="pdv-tag-input"
                              placeholder="Observação da venda"
                              value={observacaoVenda}
                              onChange={(e) => setObservacaoVenda(e.target.value)}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setObservacaoVenda('')
                                setMostrarObservacao(false)
                              }}
                              aria-label="Limpar observação"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        )}

                        {clienteId && cashbackSaldo && !cashbackSaldo.bloqueado && cashbackSaldo.saldo_disponivel > 0 && (
                          <p className="pdv-cashback-hint">
                            Cashback disponível: {formatMoney(cashbackSaldo.saldo_disponivel)}
                          </p>
                        )}
                      </section>

                      <section className="pdv-pagto-card">
                        <label className="pdv-pagto-subtitulo" htmlFor="pdv-tipo-desc-acres">
                          Desconto ou acréscimo
                        </label>
                        <div className="pdv-drawer-desc-controls">
                          <Select
                            id="pdv-tipo-desc-acres"
                            aria-label="Desconto ou acréscimo"
                            options={[
                              { value: 'desconto_pct', label: 'Desc. %' },
                              { value: 'desconto_val', label: 'Desc. R$' },
                              { value: 'acrescimo_pct', label: 'Acr. %' },
                              { value: 'acrescimo_val', label: 'Acr. R$' },
                            ]}
                            value={tipoDescAcres}
                            onChange={(e) => {
                              setTipoDescAcres(e.target.value)
                              setValorDescAcres('')
                            }}
                          />
                          <div
                            className={`pdv-drawer-desc-input ${descAcresEhPercentual ? 'pdv-drawer-desc-input--pct' : 'pdv-drawer-desc-input--money'}`}
                          >
                            {!descAcresEhPercentual && <span className="pdv-drawer-desc-prefix">R$</span>}
                            <input
                              id="pdv-valor-desc-acres"
                              type="text"
                              inputMode="decimal"
                              className="input-el"
                              placeholder={descAcresEhPercentual ? '0' : '0,00'}
                              value={valorDescAcres}
                              onFocus={selecionarAoFocar}
                              onChange={(e) => setValorDescAcres(limparNumero(e.target.value))}
                              onKeyDown={(e) => e.key === 'Enter' && insertDescontoAcrescimo()}
                            />
                            {descAcresEhPercentual && <span className="pdv-drawer-desc-suffix">%</span>}
                          </div>
                          <Button type="button" variant="secondary" size="md" onClick={insertDescontoAcrescimo}>
                            Aplicar
                          </Button>
                        </div>
                        {(descontoTotal > 0 || acrescimoTotal > 0) && (
                          <div className="pdv-drawer-desc-aplicado">
                            {descontoTotal > 0 && (
                              <span className="pdv-drawer-desc-badge pdv-drawer-desc-badge--desconto">
                                − {formatMoney(descontoTotal)}
                              </span>
                            )}
                            {acrescimoTotal > 0 && (
                              <span className="pdv-drawer-desc-badge pdv-drawer-desc-badge--acrescimo">
                                + {formatMoney(acrescimoTotal)}
                              </span>
                            )}
                            <button
                              type="button"
                              className="pdv-drawer-desc-limpar"
                              onClick={limparDescontoAcrescimo}
                              aria-label="Remover desconto ou acréscimo"
                            >
                              Remover
                            </button>
                          </div>
                        )}
                      </section>
                    </aside>
                  </div>

                  <footer className="pdv-pagto-rodape">
                    <p className="pdv-pagto-atalhos">
                      <span className="pdv-kbd">1–5</span> lança na forma · <span className="pdv-kbd">Enter</span> lança
                      o valor · <span className="pdv-kbd">F3</span> finaliza · <span className="pdv-kbd">Esc</span> volta à venda
                    </p>
                    {erro ? <p className="pdv-drawer-erro pdv-pagto-erro">{erro}</p> : null}
                    <div className="pdv-pagto-acoes">
                      <Button type="button" variant="secondary" size="lg" onClick={fecharPagamentoDrawer}>
                        Voltar à venda
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="lg"
                        className="pdv-pagto-finalizar"
                        onClick={finalizar}
                        disabled={finalizando || Math.abs(valorRestante) > 0.015 || total <= 0}
                      >
                        {finalizando ? 'Finalizando...' : 'Finalizar venda'}
                        <span className="pdv-kbd">F3</span>
                      </Button>
                    </div>
                  </footer>
                </section>
              )}
            </div>
        </div>

      <Dialog
        className="pdv-dialog"
        open={fecharCaixaModalAberto}
        onClose={() => setFecharCaixaModalAberto(false)}
        title="Fechamento de caixa pelo PDV"
        showCloseButton={true}
      >
        <div className="pdv-modal-pagamento">
          {resumoFechamento && caixaAberto && (
            <div className="pdv-fechamento-section">
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', margin: 0 }}>
                Caixa aberto por{' '}
                <strong style={{ color: 'var(--color-text)' }}>{usuarioCaixaNome || '—'}</strong> em{' '}
                {new Date(caixaAberto.aberto_em).toLocaleString('pt-BR')}
              </p>
              <div className="pdv-fechamento-resumo-grid" style={{ marginTop: 'var(--space-2)' }}>
                <div className="pdv-fechamento-resumo-card">
                  <span>Valor de abertura do caixa</span>
                  <strong>{formatMoney(caixaAberto.valor_inicial)}</strong>
                </div>
                <div className="pdv-fechamento-resumo-card">
                  <span>Total em vendas (todas as formas)</span>
                  <strong>
                    {formatMoney(resumoFechamento.totais_por_forma.reduce((acc, p) => acc + p.total, 0))}
                  </strong>
                </div>
                <div className="pdv-fechamento-resumo-card">
                  <span>Saldo esperado em caixa (sistema)</span>
                  <strong>{formatMoney(resumoFechamento.saldo_atual)}</strong>
                </div>
              </div>
            </div>
          )}

          {resumoFechamento && (
            <div className="pdv-fechamento-section">
              <h4 className="pdv-section-label">
                <CreditCard size={18} /> Vendas por forma de pagamento (vendas deste caixa)
              </h4>
              <div className="pdv-fechamento-formas-grid">
                {resumoFechamento.totais_por_forma.map((p) => (
                  <div key={p.forma} className="pdv-fechamento-forma-card">
                    <span className="pdv-fechamento-forma-label">{p.forma}</span>
                    <span className="pdv-fechamento-forma-valor">{formatMoney(p.total)}</span>
                  </div>
                ))}
                {resumoFechamento.totais_por_forma.length === 0 && (
                  <p className="pdv-empty">Nenhuma venda concluída vinculada a este caixa.</p>
                )}
              </div>
            </div>
          )}

          <div className="pdv-fechamento-section">
            <h4 className="pdv-section-label">
              <Banknote size={18} /> Conferência do caixa
            </h4>
            <div className="pdv-modal-field">
              <label className="pdv-field-label">Valor contado em caixa (R$)</label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={valorCaixaContado}
                onChange={(e) => setValorCaixaContado(limparNumero(e.target.value))}
                onFocus={selecionarAoFocar}
                className="input-el"
              />
              {resumoFechamento && (
                <p
                  className="pdv-troco-value"
                  style={{
                    marginTop: 8,
                    color:
                      Math.abs(diferencaCaixa) < 0.01
                        ? 'var(--color-text-secondary)'
                        : diferencaCaixa > 0
                        ? 'var(--color-success)'
                        : 'var(--color-error)',
                  }}
                >
                  Diferença:{' '}
                  <strong>
                    {diferencaCaixa >= 0 ? '+' : '-'} {formatMoney(Math.abs(diferencaCaixa))}
                  </strong>{' '}
                  —{' '}
                  {Math.abs(diferencaCaixa) < 0.01
                    ? 'Caixa batendo'
                    : diferencaCaixa > 0
                    ? 'Caixa positivo (sobrando dinheiro)'
                    : 'Caixa negativo (faltando dinheiro)'}
                </p>
              )}
            </div>

            <div className="pdv-modal-field">
              <label className="pdv-field-label">Valor a manter no caixa para a próxima abertura (R$)</label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={valorManterProximoCaixa}
                onChange={(e) => setValorManterProximoCaixa(limparNumero(e.target.value))}
                onFocus={selecionarAoFocar}
                className="input-el"
              />
            </div>
          </div>

          <Button
            type="button"
            variant="danger"
            fullWidth
            size="lg"
            onClick={() => {
              if (!caixaAberto) return
              setConfirmarFechamentoCaixa(true)
            }}
            className="pdv-btn-finalizar"
          >
            Fechar caixa agora
          </Button>
        </div>
      </Dialog>

      {/* Confirmação antes de fechar o caixa */}
      <ConfirmDialog
        className="pdv-dialog"
        open={confirmarFechamentoCaixa}
        onClose={() => setConfirmarFechamentoCaixa(false)}
        title="Confirmar fechamento de caixa"
        message="Tem certeza que deseja fechar o caixa agora? Após o fechamento, será gerado o relatório para conferência e impressão."
        confirmLabel="Fechar caixa e gerar relatório"
        loading={false}
        onConfirm={async () => {
          if (!caixaAberto) {
            setConfirmarFechamentoCaixa(false)
            return
          }
          try {
            const fechado = await window.electronAPI.caixa.fechar(caixaAberto.id)
            const idFechado = fechado?.id ?? caixaAberto.id
            setUltimoCaixaFechadoId(idFechado)

            // Guarda o valor informado para manter no caixa como sugestão para a próxima abertura (por terminal)
            const manterNum = lerNumero(valorManterProximoCaixa) ?? 0
            if (!Number.isNaN(manterNum) && manterNum > 0 && empresaId) {
              try {
                window.localStorage?.setItem(
                  `agiliza:caixa:proximoValorAbertura:${empresaId}`,
                  manterNum.toString()
                )
              } catch {
                // ignore storage errors
              }
            }

            // Carrega HTML para pré-visualização, incluindo o valor a manter (se houver)
            const html = await window.electronAPI.caixa.getHtmlFechamento(
              idFechado,
              !Number.isNaN(manterNum) && manterNum > 0 ? manterNum : undefined
            )
            if (html) {
              setHtmlFechamentoCaixa(html)
              setPreviewFechamentoAberto(true)
            }

            setCaixaAberto(null)
            setFecharCaixaModalAberto(false)
            setResumoFechamento(null)
            setValorCaixaContado('')
            setValorManterProximoCaixa('')
            setErro('')
            op.saved('Caixa fechado com sucesso.')
          } catch (err) {
            setErro(err instanceof Error ? err.message : 'Erro ao fechar o caixa.')
          } finally {
            setConfirmarFechamentoCaixa(false)
          }
        }}
      />

      {/* Pré-visualização do relatório de fechamento de caixa */}
      <Dialog
        className="pdv-dialog"
        open={previewFechamentoAberto && !!htmlFechamentoCaixa}
        onClose={() => {
          if (!imprimindoFechamento) setPreviewFechamentoAberto(false)
        }}
        title="Relatório de fechamento de caixa"
        showCloseButton={!imprimindoFechamento}
      >
        <div
          style={{
            maxHeight: 400,
            overflowY: 'auto',
            padding: 12,
            background: '#f9fafb',
          }}
        >
          {htmlFechamentoCaixa && (
            <div
              // eslint-disable-next-line react/no-danger
              dangerouslySetInnerHTML={{ __html: htmlFechamentoCaixa }}
            />
          )}
        </div>
        <div style={{ marginTop: 16, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button
            type="button"
            variant="outline"
            onClick={() => setPreviewFechamentoAberto(false)}
            disabled={imprimindoFechamento}
          >
            Fechar visualização
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={async () => {
              if (!ultimoCaixaFechadoId) return
              try {
                setImprimindoFechamento(true)
                // Ao imprimir, também repassa o valor de troco sugerido (se ainda estiver no localStorage)
                let manterNum: number | undefined
                if (empresaId) {
                  try {
                    const saved = window.localStorage?.getItem(
                      `agiliza:caixa:proximoValorAbertura:${empresaId}`
                    )
                    const parsed = saved != null ? Number(saved) : NaN
                    if (!Number.isNaN(parsed) && parsed > 0) {
                      manterNum = parsed
                    }
                  } catch {
                    manterNum = undefined
                  }
                }
                await window.electronAPI.caixa.imprimirFechamento(
                  ultimoCaixaFechadoId,
                  manterNum
                )
              } finally {
                setImprimindoFechamento(false)
              }
            }}
            disabled={imprimindoFechamento}
          >
            {imprimindoFechamento ? 'Imprimindo...' : 'Imprimir'}
          </Button>
        </div>
      </Dialog>

      {/* Abertura de caixa pelo PDV */}
      <Dialog
        className="pdv-dialog"
        open={abrirCaixaModalAberto}
        onClose={() => {
          if (!abrindoCaixaPdv) setAbrirCaixaModalAberto(false)
        }}
        title="Abertura de caixa pelo PDV"
        showCloseButton={!abrindoCaixaPdv}
      >
        <div className="pdv-modal-pagamento">
          <div className="pdv-modal-field">
            <label className="pdv-field-label">Valor de abertura do caixa (R$)</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0,00"
              value={valorAberturaPdv}
              onChange={(e) => setValorAberturaPdv(limparNumero(e.target.value))}
                onFocus={selecionarAoFocar}
              className="input-el"
            />
          </div>
          <Button
            type="button"
            variant="primary"
            fullWidth
            size="lg"
            onClick={() => {
              const v = lerNumero(valorAberturaPdv)
              if (!v || v <= 0) {
                setErro('Informe um valor maior que zero para abrir o caixa.')
                return
              }
              setConfirmarAberturaCaixa(true)
            }}
            disabled={abrindoCaixaPdv}
          >
            Avançar para confirmação
          </Button>
        </div>
      </Dialog>

      {/* Confirmação da abertura de caixa pelo PDV */}
      <ConfirmDialog
        className="pdv-dialog"
        open={confirmarAberturaCaixa}
        onClose={() => setConfirmarAberturaCaixa(false)}
        title="Confirmar abertura de caixa"
        message={`Confirmar abertura do caixa com o valor de ${formatMoney(lerNumero(valorAberturaPdv) ?? 0)}?`}
        confirmLabel="Confirmar abertura"
        loading={abrindoCaixaPdv}
        onConfirm={async () => {
          if (!empresaId || !userId) {
            setConfirmarAberturaCaixa(false)
            return
          }
          const v = lerNumero(valorAberturaPdv)
          if (!v || v <= 0) {
            setErro('Informe um valor maior que zero para abrir o caixa.')
            setConfirmarAberturaCaixa(false)
            return
          }
          try {
            setAbrindoCaixaPdv(true)
            const aberto = await window.electronAPI.caixa.abrir(empresaId, userId, v)
            setCaixaAberto(aberto)
            op.saved('Caixa aberto com sucesso.')
            setErro('')
            // Garante sugestão futura igual à abertura atual
            try {
              window.localStorage?.setItem(
                `agiliza:caixa:proximoValorAbertura:${empresaId}`,
                v.toString()
              )
            } catch {
              // ignore
            }
            setAbrirCaixaModalAberto(false)
          } catch (err) {
            setErro(err instanceof Error ? err.message : 'Erro ao abrir o caixa.')
          } finally {
            setAbrindoCaixaPdv(false)
            setConfirmarAberturaCaixa(false)
          }
        }}
      />

      <Dialog
        className="pdv-dialog"
        open={cupomPreviewModalAberto}
        onClose={closeCupomPreviewModal}
        title="Cupom — Pré-visualização"
        showCloseButton={true}
      >
        <div className="pdv-cupom-preview-modal">
          {emitindoNfceId === ultimaVendaId || cupomPreviewLoading ? (
            <p className="pdv-cupom-preview-loading">
              {emitindoNfceId === ultimaVendaId
                ? 'Emitindo NFC-e e preparando cupom fiscal...'
                : 'Carregando cupom...'}
            </p>
          ) : cupomPreviewHtml ? (
            <div
              className="pdv-cupom-preview-content"
              dangerouslySetInnerHTML={{ __html: cupomPreviewHtml }}
            />
          ) : (
            <p className="pdv-cupom-preview-empty">Cupom não encontrado.</p>
          )}
          {nfceModalMessage && (
            <Alert variant={nfceModalMessage.type} style={{ marginTop: 12, marginBottom: 0 }}>
              {nfceModalMessage.text}
            </Alert>
          )}
          <div className="pdv-cupom-preview-actions">
            <Button
              type="button"
              variant="primary"
              size="md"
              leftIcon={<Printer size={18} />}
              ref={imprimirPreviewBtnRef}
              onClick={() =>
                ultimaVendaId &&
                (ultimaVendaNfceEmitida
                  ? handleImprimirCupomFiscal(ultimaVendaId)
                  : handleImprimir(ultimaVendaId))
              }
              disabled={
                !ultimaVendaId ||
                imprimindoId === ultimaVendaId ||
                emitindoNfceId === ultimaVendaId
              }
            >
              {imprimindoId === ultimaVendaId
                ? 'Abrindo impressora...'
                : ultimaVendaNfceEmitida
                  ? 'Imprimir cupom fiscal'
                  : 'Imprimir cupom'}
            </Button>
            {!ultimaVendaNfceEmitida && (
              <Button
                type="button"
                variant="secondary"
                size="md"
                leftIcon={<FileCheck size={18} />}
                onClick={() => ultimaVendaId && handleEmitirNfce(ultimaVendaId)}
                disabled={!ultimaVendaId || emitindoNfceId === ultimaVendaId}
              >
                {emitindoNfceId === ultimaVendaId ? 'Emitindo...' : 'Emitir NFC-e'}
              </Button>
            )}
            <Button type="button" variant="secondary" size="md" onClick={closeCupomPreviewModal}>
              Fechar
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        className="pdv-dialog"
        open={!!itemEdit}
        onClose={() => {
          setItemEdit(null)
          setItemEditValor('')
        }}
        title={
          itemEdit?.tipo === 'preco'
            ? 'Alterar valor unitário'
            : itemEdit?.tipo === 'desconto_pct'
              ? 'Desconto em %'
              : 'Desconto em R$'
        }
        showCloseButton={true}
      >
        {itemEdit && (
          <div className="pdv-modal-compact">
            <p className="pdv-modal-hint">{itemEdit.descricao}</p>
            <Input
              label={
                itemEdit.tipo === 'preco'
                  ? 'Novo valor unitário (R$)'
                  : itemEdit.tipo === 'desconto_pct'
                    ? 'Percentual de desconto'
                    : 'Valor do desconto (R$)'
              }
              type="text"
              inputMode="decimal"
              value={itemEditValor}
              onFocus={selecionarAoFocar}
              onChange={(e) => setItemEditValor(limparNumero(e.currentTarget.value))}
              placeholder={itemEdit.tipo === 'desconto_pct' ? 'Ex: 10' : '0,00'}
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && confirmarEditItem()}
            />
            <div className="pdv-modal-actions">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setItemEdit(null)
                  setItemEditValor('')
                }}
              >
                Cancelar
              </Button>
              <Button type="button" variant="primary" onClick={confirmarEditItem}>
                Aplicar
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        className="pdv-dialog"
        open={sangriaModalAberto}
        onClose={() => !sangriaLoading && setSangriaModalAberto(false)}
        title="Sangria"
        showCloseButton={true}
      >
        <div className="pdv-modal-compact">
          <p className="pdv-modal-hint">Retirada de dinheiro do caixa aberto.</p>
          {!caixaAberto ? (
            <Alert variant="warning">Não há caixa aberto.</Alert>
          ) : (
            <>
              <Input
                label="Valor (R$)"
                type="text"
                inputMode="decimal"
                value={sangriaValor}
                onFocus={selecionarAoFocar}
                onChange={(e) => setSangriaValor(limparNumero(e.currentTarget.value))}
                placeholder="0,00"
                autoFocus
              />
              <Input
                label="Motivo (opcional)"
                type="text"
                value={sangriaMotivo}
                onChange={(e) => setSangriaMotivo(e.currentTarget.value)}
                placeholder="Ex: pagamento fornecedor"
              />
              {sangriaErro ? <Alert variant="error">{sangriaErro}</Alert> : null}
              <div className="pdv-modal-actions">
                <Button type="button" variant="secondary" onClick={() => setSangriaModalAberto(false)} disabled={sangriaLoading}>
                  Cancelar
                </Button>
                <Button type="button" variant="primary" onClick={handleSangria} disabled={sangriaLoading}>
                  {sangriaLoading ? 'Registrando...' : 'Confirmar sangria'}
                </Button>
              </div>
            </>
          )}
        </div>
      </Dialog>

      <Dialog
        className="pdv-dialog"
        open={vendasDiaModalAberto}
        onClose={() => {
          setVendasDiaModalAberto(false)
          setVendaDetalheId(null)
        }}
        title="Vendas de hoje"
        size="large"
        showCloseButton={true}
      >
        <div className="pdv-vendas-dia">
          <div className="pdv-vendas-dia-header">
            <p className="pdv-vendas-dia-data">{labelHoje()}</p>
            {!vendasDiaLoading && vendasDia.length > 0 && (
              <p className="pdv-vendas-dia-resumo">
                {vendasDiaResumo.concluidas} venda{vendasDiaResumo.concluidas !== 1 ? 's' : ''} concluída{vendasDiaResumo.concluidas !== 1 ? 's' : ''}
                {vendasDiaResumo.concluidas > 0 ? ` · ${formatMoney(vendasDiaResumo.soma)}` : ''}
              </p>
            )}
          </div>
          {empresaId && !vendasDiaLoading && (
            <PdvResumoDia
              empresaId={empresaId}
              vendidoHoje={vendidoHojeTotal}
              descreverProduto={descreverProdutoResumo}
              porVendedor={vendasHojePorVendedor}
              refreshKey={vendasDia}
            />
          )}
          <div className="pdv-search-wrap">
            <Search size={16} className="pdv-search-icon" />
            <input
              type="text"
              className="input-el pdv-search"
              placeholder="Filtrar por número da venda..."
              value={searchVendasDia}
              onChange={(e) => setSearchVendasDia(e.target.value)}
              autoFocus={!telaDeToque()}
            />
          </div>
          {vendasDiaLoading ? (
            <p className="pdv-empty">Carregando vendas de hoje...</p>
          ) : vendasDiaFiltradas.length === 0 ? (
            <p className="pdv-empty">
              {searchVendasDia.trim() ? 'Nenhuma venda encontrada.' : 'Nenhuma venda registrada hoje.'}
            </p>
          ) : (
            <ul className="pdv-vendas-dia-lista">
              {vendasDiaFiltradas.map((v) => (
                <li key={v.id} className="pdv-vendas-dia-item">
                  <div className="pdv-vendas-dia-info">
                    <div className="pdv-vendas-dia-top">
                      <strong>Venda #{v.numero}</strong>
                      <span
                        className={`pdv-vendas-dia-status pdv-vendas-dia-status--${
                          v.status === 'CONCLUIDA' ? 'ok' : 'cancel'
                        }`}
                      >
                        {v.status === 'CONCLUIDA' ? 'Concluída' : 'Cancelada'}
                      </span>
                      {v.status === 'CONCLUIDA' && (
                        <span
                          className={`pdv-vendas-dia-nfce ${v.nfce_emitida ? 'pdv-vendas-dia-nfce--sim' : ''}`}
                        >
                          {v.nfce_emitida ? 'NFC-e' : 'Sem NFC-e'}
                        </span>
                      )}
                    </div>
                    <span>
                      {new Date(v.created_at).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span className="pdv-vendas-dia-vendedor">
                      Vendedor: {nomeVendedorPorId.get(v.usuario_id) ?? '—'}
                    </span>
                    <span className="pdv-vendas-dia-total">{formatMoney(v.total)}</span>
                    {v.status === 'CONCLUIDA' && (devolvidosDia[v.id] ?? 0) > 0 && (
                      <span className="pdv-vendas-dia-devolvido">
                        Devolvido {formatMoney(devolvidosDia[v.id])} · fica {formatMoney(liquidoVenda(v))}
                      </span>
                    )}
                  </div>
                  <div className="pdv-vendas-dia-acoes">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      leftIcon={<Eye size={14} />}
                      onClick={() => abrirDetalhesVenda(v.id)}
                    >
                      Detalhes
                    </Button>
                    {v.status === 'CONCLUIDA' && (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          leftIcon={<RotateCcw size={14} />}
                          onClick={() => {
                            setVendasDiaModalAberto(false)
                            abrirDevolucao(v.id)
                          }}
                        >
                          Devolver
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          leftIcon={<Printer size={14} />}
                          onClick={() => void handleReimprimirVenda(v)}
                          disabled={imprimindoId === v.id}
                        >
                          {imprimindoId === v.id ? 'Imprimindo...' : 'Reimprimir'}
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Dialog>

      <PdvClienteRapido
        open={clienteRapidoAberto}
        onClose={() => setClienteRapidoAberto(false)}
        empresaId={empresaId}
        clientes={clientes}
        nomeInicial={clienteSearch}
        documentoInicial={cpfBusca}
        onCriado={(c) => {
          setClientes((prev) => [...prev, c].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')))
          selecionarCliente(c)
          setErro('')
          setClienteRapidoAberto(false)
          op.created(`${c.nome} cadastrado e selecionado na venda.`)
        }}
        onUsarExistente={(c) => {
          selecionarCliente(c)
          setErro('')
          setClienteRapidoAberto(false)
        }}
      />

      <PdvParcelasDialog
        open={parcelasAberto}
        onClose={() => setParcelasAberto(false)}
        total={total}
        clienteNome={clienteSelecionado?.nome ?? ''}
        config={prazoConfig}
        atual={vendaTemPrazo ? parcelamento : null}
        onConfirmar={(p) => {
          setParcelamento(p)
          setParcelasAberto(false)
          if (!vendaTemPrazo) addPayment('A_PRAZO')
        }}
      />

      <PdvDevolucaoDialog
        open={devolucaoModalAberto}
        onClose={() => {
          setDevolucaoModalAberto(false)
          setDevolucaoVendaId(null)
        }}
        empresaId={empresaId}
        usuarioId={userId}
        caixaAberto={!!caixaAberto}
        vendasHoje={vendasDia}
        initialVendaId={devolucaoVendaId}
        onSuccess={({ vendaNumero, movimentos, valor, sangria, cancelada }) => {
          setVendasDiaRecarga((n) => n + 1)
          op.saved(
            `Devolução da venda #${vendaNumero} registrada` +
              (cancelada ? ' · venda cancelada (tudo devolvido)' : '') +
              (movimentos > 0 ? ` · ${movimentos} movimento(s) de estoque` : '') +
              (valor > 0 ? ` · ${formatMoney(valor)}` : '') +
              (sangria ? ' · estorno no caixa' : '') +
              '.'
          )
        }}
      />

      <Dialog
        className="pdv-dialog"
        open={vendaDetalheId !== null}
        onClose={() => setVendaDetalheId(null)}
        title="Detalhes da venda"
        size="large"
        showCloseButton={true}
      >
        {vendaDetalheLoading ? (
          <p className="pdv-empty">Carregando detalhes...</p>
        ) : !vendaDetalhe ? (
          <p className="pdv-empty">Não foi possível carregar os detalhes da venda.</p>
        ) : (
          <div className="vendas-detalhes">
            <div className="vendas-detalhes-header">
              <div>
                <div className="vendas-detalhes-empresa">{vendaDetalhe.empresa_nome}</div>
                <div className="vendas-detalhes-info">
                  <span>Venda #{vendaDetalhe.venda.numero}</span>
                  <span>
                    {new Date(vendaDetalhe.venda.created_at).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <span
                    className={`pdv-vendas-dia-status pdv-vendas-dia-status--${
                      vendaDetalhe.venda.status === 'CONCLUIDA' ? 'ok' : 'cancel'
                    }`}
                  >
                    {vendaDetalhe.venda.status === 'CONCLUIDA' ? 'Concluída' : 'Cancelada'}
                  </span>
                </div>
                {(vendaDetalhe.cliente_nome_cupom || vendaDetalhe.cupom_empresa?.vendedor_nome) && (
                  <div className="pdv-venda-detalhe-meta">
                    {vendaDetalhe.cliente_nome_cupom ? (
                      <span>Cliente: {vendaDetalhe.cliente_nome_cupom}</span>
                    ) : null}
                    {vendaDetalhe.cupom_empresa?.vendedor_nome && !isAdmin ? (
                      <span>Vendedor: {vendaDetalhe.cupom_empresa.vendedor_nome}</span>
                    ) : null}
                  </div>
                )}
                {isAdmin && window.electronAPI?.vendas?.updateVendedor && vendedores.length > 0 && (
                  <div className="pdv-venda-detalhe-vendedor">
                    <label htmlFor="pdv-venda-detalhe-vendedor-select">Vendedor</label>
                    <select
                      id="pdv-venda-detalhe-vendedor-select"
                      className="input"
                      value={novoVendedorId}
                      onChange={(e) => setNovoVendedorId(e.target.value)}
                      disabled={salvandoVendedor}
                    >
                      {!nomeVendedorPorId.has(vendaDetalhe.venda.usuario_id) && (
                        <option value={vendaDetalhe.venda.usuario_id}>
                          {vendaDetalhe.cupom_empresa?.vendedor_nome || 'Vendedor atual'}
                        </option>
                      )}
                      {vendedores.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nome}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void salvarVendedorDaVenda()}
                      disabled={salvandoVendedor || !novoVendedorId || novoVendedorId === vendaDetalhe.venda.usuario_id}
                    >
                      {salvandoVendedor ? 'Salvando...' : 'Trocar vendedor'}
                    </Button>
                  </div>
                )}
              </div>
              <div className="vendas-detalhes-totais">
                <div>
                  <span className="label">Subtotal</span>
                  <span className="value">{formatMoney(vendaDetalhe.venda.subtotal)}</span>
                </div>
                <div>
                  <span className="label">Desconto</span>
                  <span className="value">{formatMoney(vendaDetalhe.venda.desconto_total)}</span>
                </div>
                <div>
                  <span className="label">Total</span>
                  <span className="value destaque">{formatMoney(vendaDetalhe.venda.total)}</span>
                </div>
              </div>
            </div>

            <div className="vendas-detalhes-grid">
              <div className="vendas-detalhes-card">
                <h4>Itens</h4>
                {vendaDetalhe.itens.length === 0 ? (
                  <p className="vendas-detalhes-empty">Nenhum item.</p>
                ) : (
                  <table className="table table--compact">
                    <thead>
                      <tr>
                        <th>Descrição</th>
                        <th>Qtd</th>
                        <th>V. unit.</th>
                        <th>Desc.</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vendaDetalhe.itens.map((i, idx) => (
                        <tr key={`${i.descricao}-${idx}`}>
                          <td>{i.descricao}</td>
                          <td>{i.quantidade}</td>
                          <td>{formatMoney(i.preco_unitario)}</td>
                          <td>{i.desconto ? formatMoney(i.desconto) : '-'}</td>
                          <td>{formatMoney(i.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="vendas-detalhes-card">
                <h4>Pagamentos</h4>
                {vendaDetalhe.pagamentos.length === 0 ? (
                  <p className="vendas-detalhes-empty">Nenhum pagamento registrado.</p>
                ) : (
                  <table className="table table--compact">
                    <thead>
                      <tr>
                        <th>Forma</th>
                        <th>Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vendaDetalhe.pagamentos.map((p, idx) => (
                        <tr key={`${p.forma}-${idx}`}>
                          <td>{p.forma}</td>
                          <td>{formatMoney(p.valor)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="vendas-detalhes-resumo-pag">
                  <span>Total pago</span>
                  <span>
                    {formatMoney(vendaDetalhe.pagamentos.reduce((acc, p) => acc + p.valor, 0))}
                  </span>
                </div>
                {vendaDetalhe.venda.troco > 0 && (
                  <div className="vendas-detalhes-resumo-pag troco">
                    <span>Troco</span>
                    <span>{formatMoney(vendaDetalhe.venda.troco)}</span>
                  </div>
                )}
              </div>
            </div>

            {vendaDetalhe.venda.status === 'CONCLUIDA' && vendaDetalheId && (
              <div className="pdv-venda-detalhe-acoes">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<FileCheck size={14} />}
                  onClick={() => abrirCupomVenda(vendaDetalheId)}
                >
                  Ver cupom
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Printer size={14} />}
                  onClick={() => vendaDetalheLista && void handleReimprimirVenda(vendaDetalheLista)}
                  disabled={!vendaDetalheLista || imprimindoId === vendaDetalheId}
                >
                  {imprimindoId === vendaDetalheId ? 'Imprimindo...' : 'Reimprimir'}
                </Button>
                {vendaDetalheLista && !vendaDetalheLista.nfce_emitida && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<FileCheck size={14} />}
                    onClick={() => vendaDetalheId && void handleEmitirNfce(vendaDetalheId)}
                    disabled={emitindoNfceId === vendaDetalheId}
                  >
                    {emitindoNfceId === vendaDetalheId ? 'Emitindo...' : 'Emitir NFC-e'}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        className="pdv-dialog"
        open={painelProdutosAberto}
        onClose={fecharPainelProdutos}
        title={variacaoPai ? `Variações — ${variacaoPai.nome}` : 'Buscar produto'}
        size="large"
        showCloseButton={true}
      >
        <div className="pdv-panel-produtos">
          {variacaoPai ? (
            <>
              <button
                type="button"
                className="pdv-variacao-voltar"
                onClick={() => {
                  setVariacaoPai(null)
                  setVariacaoFilhos([])
                }}
              >
                <ChevronLeft size={16} />
                Voltar aos produtos
              </button>
              <div className="pdv-produtos-grid pdv-panel-grid">
                {variacaoLoading ? (
                  <p className="pdv-empty">Carregando variações...</p>
                ) : (
                  variacaoFilhos.map((f, index) => {
                    const imagem = produtoImagens[f.id] ?? f.imagem ?? produtoImagens[variacaoPai.id] ?? variacaoPai.imagem
                    const aguardandoImagem = produtoImagens[f.id] === undefined && !f.imagem
                    const label = labelVariacaoPdv(variacaoPai, f)
                    return (
                      <button
                        key={f.id}
                        type="button"
                        className="pdv-produto-card"
                        onClick={() => {
                          const nome = `${variacaoPai.nome} — ${label}`
                          addToCart({ ...f, nome, imagem: imagem ?? null }, qtyLancar)
                          fecharPainelProdutos()
                        }}
                        disabled={!caixaAberto}
                      >
                        <div className="pdv-produto-card-img">
                          {imagem ? (
                            <img
                              src={imagem}
                              alt=""
                              loading={index < PDV_IMAGEM_LOTE ? 'eager' : 'lazy'}
                              decoding="async"
                            />
                          ) : (
                            <ProdutoPlaceholder loading={aguardandoImagem} />
                          )}
                        </div>
                        <div className="pdv-produto-card-body">
                          <span className="pdv-produto-card-nome">{label}</span>
                          <span className="pdv-produto-card-preco">
                            {formatMoney(Number(f.preco))}
                          </span>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
              {!variacaoLoading && variacaoFilhos.length === 0 && (
                <p className="pdv-empty">Nenhuma variação ativa neste produto.</p>
              )}
            </>
          ) : (
            <>
          <div className="pdv-search-wrap">
            <Search size={20} className="pdv-search-icon" />
            <input
              type="text"
              className="input-el pdv-search"
              placeholder="Buscar por nome, SKU ou código..."
              value={searchProdutosPanel}
              onChange={(e) => setSearchProdutosPanel(e.target.value)}
              autoFocus={!telaDeToque()}
            />
          </div>
          {!searchProdutosPanel.trim() && produtosMaisVendidos.length > 0 && (
            <section className="pdv-mais-vendidos" aria-labelledby="pdv-mais-vendidos-titulo">
              <div className="pdv-mais-vendidos-head">
                <h3 id="pdv-mais-vendidos-titulo" className="pdv-mais-vendidos-titulo">Mais vendidos</h3>
                <span className="pdv-mais-vendidos-periodo">últimos 90 dias</span>
              </div>
              <div className="pdv-mais-vendidos-lista">
                {produtosMaisVendidos.map((p, index) => renderCardProdutoPainel(p, index + 1))}
              </div>
            </section>
          )}
          {!searchProdutosPanel.trim() && produtosMaisVendidos.length > 0 && (
            <h3 className="pdv-mais-vendidos-titulo pdv-todos-produtos-titulo">Todos os produtos</h3>
          )}
          <div className="pdv-produtos-grid pdv-panel-grid">
            {catalogoLoading && catalogo.length === 0 ? (
              <p className="pdv-empty">Carregando produtos...</p>
            ) : (
              produtosPanel.map((p) => renderCardProdutoPainel(p))
            )}
          </div>
          {!catalogoLoading && produtosPanel.length === 0 && (
            <p className="pdv-empty">
              {searchProdutosPanel.trim() ? `Nenhum produto para "${searchProdutosPanel}"` : 'Nenhum produto cadastrado.'}
            </p>
          )}
            </>
          )}
        </div>
      </Dialog>
      </div>
    </Layout>
  )
}
