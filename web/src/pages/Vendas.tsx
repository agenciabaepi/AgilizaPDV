import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { useAuth } from '../hooks/useAuth'
import { useSyncDataRefresh } from '../hooks/useSyncDataRefresh'
import type { VendaComNfce, StatusNfce, VendaDetalhes } from '../vite-env'
import { PageTitle, Button, ConfirmDialog, Dialog } from '../components/ui'
import { Printer, Trash2, Calendar, Receipt, DollarSign, CheckCircle, XCircle, FileCheck, FileText, Eye, ExternalLink, Store, ShoppingBag, Filter, X } from 'lucide-react'
import { carregarExtrasVendas, type ExtrasVenda } from '../lib/vendas-filtros-api'
import { FiltroMultiplo } from '../components/FiltroMultiplo'
import { PEDIDO_STATUS_LABEL } from '../lib/loja-online-pedidos-utils'
import type { LojaOnlinePedido } from '../lib/loja-online-types'

type Periodo = 'hoje' | 'semana' | 'mes' | 'personalizado'
type OrigemVenda = 'todas' | 'pdv' | 'online'

function getPeriodoRange(periodo: Periodo, de?: string, ate?: string): { dataInicio: string; dataFim: string } {
  const now = new Date()
  if (periodo === 'personalizado' && de) {
    const [y1, m1, d1] = de.split('-').map(Number)
    const fimStr = ate && ate >= de ? ate : de
    const [y2, m2, d2] = fimStr.split('-').map(Number)
    return {
      dataInicio: new Date(y1, m1 - 1, d1, 0, 0, 0, 0).toISOString(),
      dataFim: new Date(y2, m2 - 1, d2, 23, 59, 59, 999).toISOString(),
    }
  }
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)

  if (periodo === 'hoje') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
    return { dataInicio: start.toISOString(), dataFim: endOfToday.toISOString() }
  }

  if (periodo === 'semana') {
    const day = now.getDay()
    const startSemana = new Date(now)
    startSemana.setDate(now.getDate() - day)
    startSemana.setHours(0, 0, 0, 0)
    return { dataInicio: startSemana.toISOString(), dataFim: endOfToday.toISOString() }
  }

  // mês
  const startMes = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
  return { dataInicio: startMes.toISOString(), dataFim: endOfToday.toISOString() }
}

const PERIODOS: { id: Periodo; label: string }[] = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'semana', label: 'Esta semana' },
  { id: 'mes', label: 'Este mês' },
  { id: 'personalizado', label: 'Escolher datas' },
]

const FORMA_PDV_LABEL: Record<string, string> = {
  DINHEIRO: 'Dinheiro',
  PIX: 'Pix',
  CREDITO: 'Crédito',
  DEBITO: 'Débito',
  OUTROS: 'Outros',
  A_PRAZO: 'A prazo',
  CASHBACK: 'Cashback',
}

function labelFormaPdv(f: string): string {
  return FORMA_PDV_LABEL[f] ?? f.charAt(0) + f.slice(1).toLowerCase()
}

function hojeYmd(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function semAcento(t: string): string {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

const ORIGEM_ABAS: { id: OrigemVenda; label: string; icon: React.ReactNode }[] = [
  { id: 'todas', label: 'Todas', icon: <Receipt size={16} /> },
  { id: 'pdv', label: 'PDV', icon: <Store size={16} /> },
  { id: 'online', label: 'Online', icon: <ShoppingBag size={16} /> },
]

const PAGAMENTO_STATUS_LABEL: Record<string, string> = {
  pendente: 'Pendente',
  pago: 'Pago',
  cancelado: 'Cancelado',
  na_entrega: 'Na entrega',
}

const FORMA_PAGAMENTO_LABEL: Record<string, string> = {
  manual: 'Manual',
  asaas_pix: 'PIX (Asaas)',
  mercadopago: 'Mercado Pago',
}

function labelPedidoStatus(status: string): string {
  return PEDIDO_STATUS_LABEL[status as LojaOnlinePedido['status']] ?? status
}

const LIST_VENDAS_LIMIT = 10_000

export function Vendas() {
  const { session } = useAuth()
  const syncRefreshKey = useSyncDataRefresh()
  const empresaId = session?.empresa_id ?? ''
  const navigate = useNavigate()
  const userId = session?.id ?? ''

  const [periodo, setPeriodo] = useState<Periodo>('hoje')
  const [origem, setOrigem] = useState<OrigemVenda>('todas')
  const [dataDe, setDataDe] = useState(hojeYmd)
  const [dataAte, setDataAte] = useState(hojeYmd)
  const [extras, setExtras] = useState<Record<string, ExtrasVenda>>({})
  /** Valor já devolvido de cada venda do período (desconta dos totais). */
  const [devolvidos, setDevolvidos] = useState<Record<string, number>>({})
  const [nomesUsuarios, setNomesUsuarios] = useState<Record<string, string>>({})
  const [nomesClientes, setNomesClientes] = useState<Record<string, string>>({})
  const [fFormas, setFFormas] = useState<string[]>([])
  const [fVendedores, setFVendedores] = useState<string[]>([])
  const [fClientes, setFClientes] = useState<string[]>([])
  const [fProduto, setFProduto] = useState('')
  const [fStatus, setFStatus] = useState<'' | 'CONCLUIDA' | 'CANCELADA'>('')
  const [fNfce, setFNfce] = useState<'' | 'sim' | 'nao'>('')
  const [vendas, setVendas] = useState<VendaComNfce[]>([])
  const [loading, setLoading] = useState(true)
  const [imprimindoId, setImprimindoId] = useState<string | null>(null)
  const [cancelandoId, setCancelandoId] = useState<string | null>(null)
  const [cancelarVendaId, setCancelarVendaId] = useState<string | null>(null)
  const [emitindoNfceId, setEmitindoNfceId] = useState<string | null>(null)
  const [nfceMessage, setNfceMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [visualizarNfceVendaId, setVisualizarNfceVendaId] = useState<string | null>(null)
  const [visualizarVendaId, setVisualizarVendaId] = useState<string | null>(null)
  const [detalhesVenda, setDetalhesVenda] = useState<VendaDetalhes | null>(null)
  const [detalhesVendaLoading, setDetalhesVendaLoading] = useState(false)
  type NfceViewData = {
    detalhes: { venda: { numero: number; total: number; subtotal: number; desconto_total: number; troco: number; created_at: string }; empresa_nome: string; itens: { descricao: string; quantidade: number; total: number }[]; pagamentos: { forma: string; valor: number }[] }
    status: StatusNfce
  }
  const [nfceDetalhes, setNfceDetalhes] = useState<NfceViewData | null>(null)
  const [cupomPreviewHtml, setCupomPreviewHtml] = useState<string | null>(null)
  const [imprimindoNfceId, setImprimindoNfceId] = useState<string | null>(null)
  const nfcePrintRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!visualizarVendaId) {
      setDetalhesVenda(null)
      setDetalhesVendaLoading(false)
      return
    }
    setDetalhesVenda(null)
    setDetalhesVendaLoading(true)
    window.electronAPI.cupom
      .getDetalhes(visualizarVendaId)
      .then((det) => {
        if (det) {
          setDetalhesVenda(det as VendaDetalhes)
        }
      })
      .catch(() => {
        setDetalhesVenda(null)
      })
      .finally(() => setDetalhesVendaLoading(false))
  }, [visualizarVendaId])

  const loadVendas = useCallback(() => {
    if (!empresaId) return
    setLoading(true)
    // Sempre intervalo em ISO (início/fim do dia local) para SQLite e Postgres alinharem — evita "hoje" no servidor com CURRENT_DATE em UTC errado.
    const { dataInicio, dataFim } = getPeriodoRange(periodo, dataDe, dataAte)
    window.electronAPI.vendas
      .list(empresaId, { dataInicio, dataFim, limit: LIST_VENDAS_LIMIT })
      .then(setVendas)
      .finally(() => setLoading(false))
  }, [empresaId, periodo, dataDe, dataAte, syncRefreshKey])

  // Pagamentos e itens de cada venda do período (para os filtros de forma de pagamento e produto).
  useEffect(() => {
    if (vendas.length === 0) {
      setExtras({})
      setDevolvidos({})
      return
    }
    let cancelado = false
    carregarExtrasVendas(vendas.map((v) => v.id))
      .then((e) => !cancelado && setExtras(e))
      .catch(() => !cancelado && setExtras({}))
    const valoresDevolvidos = window.electronAPI.vendas.valoresDevolvidos
    if (valoresDevolvidos) {
      valoresDevolvidos(vendas.map((v) => v.id))
        .then((d) => !cancelado && setDevolvidos(d))
        .catch(() => !cancelado && setDevolvidos({}))
    } else {
      setDevolvidos({})
    }
    return () => {
      cancelado = true
    }
  }, [vendas])

  // Nomes de vendedores e clientes.
  useEffect(() => {
    if (!empresaId) return
    window.electronAPI.usuarios
      ?.list(empresaId)
      .then((us) => setNomesUsuarios(Object.fromEntries((us ?? []).map((u) => [u.id, u.nome]))))
      .catch(() => undefined)
    window.electronAPI.clientes
      ?.list(empresaId)
      .then((cs) => setNomesClientes(Object.fromEntries((cs ?? []).map((c) => [c.id, c.nome]))))
      .catch(() => undefined)
  }, [empresaId])

  useEffect(() => {
    loadVendas()
  }, [loadVendas])

  useEffect(() => {
    if (!visualizarNfceVendaId) {
      setNfceDetalhes(null)
      setCupomPreviewHtml(null)
      return
    }
    setNfceDetalhes(null)
    setCupomPreviewHtml(null)
    Promise.all([
      window.electronAPI.cupom.getDetalhes(visualizarNfceVendaId),
      window.electronAPI.vendas.getStatusNfce(visualizarNfceVendaId),
    ]).then(([detalhes, status]) => {
      if (detalhes && status?.emitida) {
        setNfceDetalhes({ detalhes: detalhes as NfceViewData['detalhes'], status })
        window.electronAPI.cupom.getHtmlNfce(visualizarNfceVendaId).then((html) => setCupomPreviewHtml(html ?? null))
      }
    })
  }, [visualizarNfceVendaId])

  const handleImprimirCupomNfce = async (vendaId: string) => {
    setImprimindoNfceId(vendaId)
    setNfceMessage(null)
    try {
      const result = await window.electronAPI.cupom.imprimirNfce(vendaId)
      if (result.ok) {
        setNfceMessage({ type: 'success', text: 'Cupom fiscal NFC-e enviado para impressão.' })
      } else {
        setNfceMessage({ type: 'error', text: result.error ?? 'Falha ao imprimir.' })
      }
    } catch {
      setNfceMessage({ type: 'error', text: 'Erro ao imprimir cupom fiscal.' })
    } finally {
      setImprimindoNfceId(null)
    }
  }

  const handleImprimirResumo = () => {
    if (!nfcePrintRef.current) return
    document.title = 'NFC-e'
    window.print()
    document.title = 'Agiliza PDV'
  }

  const getConsultaNfceUrl = (chave: string | null): string => {
    if (!chave || chave.length < 44) return ''
    const uf = chave.slice(0, 2)
    const urls: Record<string, string> = {
      '35': 'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx',
      '43': 'https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx',
      '31': 'https://nfce.fazenda.mg.gov.br/portalnfce',
      '41': 'https://www.fazenda.pr.gov.br/nfce/consulta',
      '33': 'https://www4.fazenda.rj.gov.br/certidao-internet/ConsultaNFCe',
    }
    const base = urls[uf] || urls['35']
    return base.includes('?') ? `${base}&p=${chave}` : `${base}?p=${chave}`
  }

  const handleImprimir = async (vendaId: string) => {
    setImprimindoId(vendaId)
    try {
      await window.electronAPI.cupom.imprimir(vendaId)
    } finally {
      setImprimindoId(null)
    }
  }

  const handleCancelar = async (vendaId: string) => {
    setCancelandoId(vendaId)
    try {
      await window.electronAPI.vendas.cancelar(vendaId, userId)
      setCancelarVendaId(null)
      loadVendas()
    } catch (err) {
      setCancelarVendaId(null)
      setNfceMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível cancelar a venda.',
      })
    } finally {
      setCancelandoId(null)
    }
  }

  const handleEmitirNfce = async (vendaId: string) => {
    setEmitindoNfceId(vendaId)
    setNfceMessage(null)
    try {
      const result = await window.electronAPI.vendas.emitirNfce(vendaId)
      if (result.ok) {
        setNfceMessage({ type: 'success', text: 'NFC-e emitida com sucesso.' })
        loadVendas()
        setVisualizarNfceVendaId(vendaId)
      } else {
        setNfceMessage({ type: 'error', text: result.error ?? 'Erro ao emitir NFC-e.' })
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setNfceMessage({ type: 'error', text: msg || 'Erro ao emitir NFC-e.' })
    } finally {
      setEmitindoNfceId(null)
    }
  }

  const handleEmitirOuVisualizarNfe = async (venda: VendaComNfce) => {
    if (venda.nfe_emitida && window.electronAPI?.nfe?.gerarDanfeA4) {
      try {
        const result = await window.electronAPI.nfe.gerarDanfeA4(venda.id)
        if (!result.ok) {
          setNfceMessage({ type: 'error', text: result.error ?? 'Erro ao gerar a DANFE NF-e.' })
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        setNfceMessage({ type: 'error', text: msg || 'Erro ao gerar a DANFE NF-e.' })
      }
      return
    }
    navigate(`/nfe/criar?vendaId=${encodeURIComponent(venda.id)}`)
  }

  const vendasPeriodo = useMemo(() => {
    const byOrigem =
      origem === 'online'
        ? vendas.filter((v) => v.venda_online === 1)
        : origem === 'pdv'
          ? vendas.filter((v) => v.venda_online !== 1)
          : vendas
    return byOrigem.filter((v) => {
      if (!(v.venda_online === 1 && v.status === 'CANCELADA')) return true
      return !byOrigem.some(
        (o) =>
          o.id !== v.id &&
          o.venda_online === 1 &&
          o.status === 'CONCLUIDA' &&
          o.numero === v.numero &&
          Math.abs(Number(o.total) - Number(v.total)) < 0.01
      )
    })
  }, [vendas, origem])

  /** Opções dos filtros: só o que aparece nas vendas do período. */
  const opcoesFiltro = useMemo(() => {
    const formas = new Set<string>()
    const vendedores = new Set<string>()
    const clientes = new Set<string>()
    for (const v of vendasPeriodo) {
      for (const f of extras[v.id]?.formas ?? []) formas.add(f)
      if (v.usuario_id) vendedores.add(v.usuario_id)
      if (v.cliente_id) clientes.add(v.cliente_id)
    }
    const porNome = (a: [string, string], b: [string, string]) => a[1].localeCompare(b[1], 'pt-BR')
    return {
      formas: [...formas].sort((a, b) => labelFormaPdv(a).localeCompare(labelFormaPdv(b), 'pt-BR')),
      vendedores: [...vendedores].map((id): [string, string] => [id, nomesUsuarios[id] ?? 'Usuário removido']).sort(porNome),
      clientes: [...clientes].map((id): [string, string] => [id, nomesClientes[id] ?? 'Cliente removido']).sort(porNome),
    }
  }, [vendasPeriodo, extras, nomesUsuarios, nomesClientes])

  const filtrosAtivos =
    [fFormas.length, fVendedores.length, fClientes.length].filter((n) => n > 0).length +
    [fProduto.trim(), fStatus, fNfce].filter(Boolean).length
  const limparFiltros = () => {
    setFFormas([])
    setFVendedores([])
    setFClientes([])
    setFProduto('')
    setFStatus('')
    setFNfce('')
  }

  const vendasFiltradas = useMemo(() => {
    const termo = semAcento(fProduto.trim())
    return vendasPeriodo.filter((v) => {
      if (fStatus && v.status !== fStatus) return false
      if (fNfce === 'sim' && !v.nfce_emitida) return false
      if (fNfce === 'nao' && (v.nfce_emitida || v.status !== 'CONCLUIDA')) return false
      // Várias opções marcadas no mesmo filtro: basta a venda ter uma delas (ex.: Pix ou Débito).
      if (fVendedores.length > 0 && !fVendedores.includes(v.usuario_id)) return false
      if (fClientes.length > 0 && !(v.cliente_id && fClientes.includes(v.cliente_id))) return false
      const e = extras[v.id]
      if (fFormas.length > 0 && !e?.formas.some((f) => fFormas.includes(f))) return false
      if (termo && !e?.produtos.some((p) => semAcento(p.descricao).includes(termo))) return false
      return true
    })
  }, [vendasPeriodo, extras, fFormas, fVendedores, fClientes, fProduto, fStatus, fNfce])

  const isPrazo = (v: VendaComNfce) => Number(v.venda_a_prazo) === 1
  /** Venda cancelada não soma; devolução parcial desconta o valor devolvido. */
  const liquido = (v: VendaComNfce) =>
    v.status === 'CONCLUIDA' ? Math.max(0, (Number(v.total) || 0) - (devolvidos[v.id] ?? 0)) : 0
  const totalNoCaixa = vendasFiltradas.filter((v) => !isPrazo(v)).reduce((acc, v) => acc + liquido(v), 0)
  const totalPrazo = vendasFiltradas.filter((v) => isPrazo(v)).reduce((acc, v) => acc + liquido(v), 0)
  const totalConcluidas = vendasFiltradas.filter((v) => v.status === 'CONCLUIDA').length
  const totalCanceladas = vendasFiltradas.filter((v) => v.status === 'CANCELADA').length

  if (!empresaId) {
    return (
      <Layout>
        <PageTitle title="Vendas" subtitle="Sessão inválida." />
      </Layout>
    )
  }

  return (
    <Layout>
      <PageTitle
        title="Vendas"
        subtitle="Consulte as vendas por período e gerencie cupons e cancelamentos"
      />

      <div className="vendas-cards-resumo">
        <div className="vendas-card-resumo vendas-card-resumo--vendas">
          <div className="vendas-card-resumo__icon">
            <Receipt size={22} strokeWidth={1.8} />
          </div>
          <div className="vendas-card-resumo__content">
            <span className="vendas-card-resumo__label">Vendas</span>
            <span className="vendas-card-resumo__value">{vendasFiltradas.length}</span>
          </div>
        </div>
        <div className="vendas-card-resumo vendas-card-resumo--total">
          <div className="vendas-card-resumo__icon">
            <DollarSign size={22} strokeWidth={1.8} />
          </div>
          <div className="vendas-card-resumo__content">
            <span className="vendas-card-resumo__label">Total no caixa</span>
            <span className="vendas-card-resumo__value">R$ {totalNoCaixa.toFixed(2)}</span>
            <span className="vendas-card-resumo__hint">À vista e demais formas (sem a prazo)</span>
          </div>
        </div>
        <div className="vendas-card-resumo vendas-card-resumo--prazo">
          <div className="vendas-card-resumo__icon">
            <Calendar size={22} strokeWidth={1.8} />
          </div>
          <div className="vendas-card-resumo__content">
            <span className="vendas-card-resumo__label">A prazo</span>
            <span className="vendas-card-resumo__value">R$ {totalPrazo.toFixed(2)}</span>
            <span className="vendas-card-resumo__hint">Entra no caixa ao receber</span>
          </div>
        </div>
        <div className="vendas-card-resumo vendas-card-resumo--concluidas">
          <div className="vendas-card-resumo__icon">
            <CheckCircle size={22} strokeWidth={1.8} />
          </div>
          <div className="vendas-card-resumo__content">
            <span className="vendas-card-resumo__label">Concluídas</span>
            <span className="vendas-card-resumo__value">{totalConcluidas}</span>
          </div>
        </div>
        <div className="vendas-card-resumo vendas-card-resumo--canceladas">
          <div className="vendas-card-resumo__icon">
            <XCircle size={22} strokeWidth={1.8} />
          </div>
          <div className="vendas-card-resumo__content">
            <span className="vendas-card-resumo__label">Canceladas</span>
            <span className="vendas-card-resumo__value">{totalCanceladas}</span>
          </div>
        </div>
      </div>

      <div className="vendas-toolbar">
        <div className="vendas-abas">
          {ORIGEM_ABAS.map((aba) => (
            <button
              key={aba.id}
              type="button"
              className={`btn btn--secondary btn--sm ${origem === aba.id ? 'vendas-aba-ativa' : ''}`}
              onClick={() => setOrigem(aba.id)}
            >
              {aba.icon}
              {aba.label}
            </button>
          ))}
        </div>
        <div className="vendas-periodos">
          <Calendar size={20} />
          {PERIODOS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`btn btn--secondary btn--sm ${periodo === p.id ? 'vendas-periodo-ativo' : ''}`}
              onClick={() => setPeriodo(p.id)}
            >
              {p.label}
            </button>
          ))}
          {periodo === 'personalizado' && (
            <span className="vendas-datas">
              <input
                type="date"
                className="input-el"
                aria-label="De"
                value={dataDe}
                max={dataAte || undefined}
                onChange={(e) => e.target.value && setDataDe(e.target.value)}
              />
              <span>até</span>
              <input
                type="date"
                className="input-el"
                aria-label="Até"
                value={dataAte}
                min={dataDe || undefined}
                onChange={(e) => e.target.value && setDataAte(e.target.value)}
              />
            </span>
          )}
        </div>
      </div>

      <div className="vendas-filtros" role="group" aria-label="Filtros">
        <Filter size={16} className="vendas-filtros-icone" aria-hidden="true" />
        <FiltroMultiplo
          rotulo="Forma de pagamento"
          opcoes={opcoesFiltro.formas.map((f) => ({ value: f, label: labelFormaPdv(f) }))}
          selecionados={fFormas}
          onChange={setFFormas}
        />
        <FiltroMultiplo
          rotulo="Vendedor"
          opcoes={opcoesFiltro.vendedores.map(([id, nome]) => ({ value: id, label: nome }))}
          selecionados={fVendedores}
          onChange={setFVendedores}
        />
        <FiltroMultiplo
          rotulo="Cliente"
          opcoes={opcoesFiltro.clientes.map(([id, nome]) => ({ value: id, label: nome }))}
          selecionados={fClientes}
          onChange={setFClientes}
        />
        <input
          className="input-el vendas-filtros-produto"
          placeholder="Produto vendido"
          value={fProduto}
          onChange={(e) => setFProduto(e.target.value)}
          aria-label="Produto vendido"
        />
        <select className="input-el" value={fStatus} onChange={(e) => setFStatus(e.target.value as typeof fStatus)} aria-label="Situação">
          <option value="">Situação</option>
          <option value="CONCLUIDA">Concluídas</option>
          <option value="CANCELADA">Canceladas</option>
        </select>
        <select className="input-el" value={fNfce} onChange={(e) => setFNfce(e.target.value as typeof fNfce)} aria-label="NFC-e">
          <option value="">NFC-e</option>
          <option value="sim">Com NFC-e</option>
          <option value="nao">Sem NFC-e</option>
        </select>
        {filtrosAtivos > 0 && (
          <button type="button" className="vendas-filtros-limpar" onClick={limparFiltros}>
            <X size={14} /> Limpar filtros ({filtrosAtivos})
          </button>
        )}
      </div>

      {nfceMessage && (
        <div
          role="alert"
          style={{
            marginBottom: 16,
            padding: 12,
            borderRadius: 8,
            background: nfceMessage.type === 'success' ? 'var(--color-success-light, #d1fae5)' : 'var(--color-error-light, #fee2e2)',
            color: nfceMessage.type === 'success' ? 'var(--color-success)' : 'var(--color-error)',
            fontSize: 'var(--text-sm)',
          }}
        >
          {nfceMessage.text}
        </div>
      )}

      <div className="vendas-table-wrap">
        <h3 className="vendas-lista-title">
          {origem === 'online' ? 'Vendas online' : origem === 'pdv' ? 'Vendas do PDV' : 'Cupons'}
        </h3>
        <p className="vendas-lista-subtitle" style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)', marginTop: 4, marginBottom: 12 }}>
          {origem === 'online'
            ? 'Vendas finalizadas pela loja online. Use "Detalhes" para ver pedido, cliente e endereço.'
            : 'Para vendas concluídas, use "Emitir NFC-e" para gerar a nota fiscal na SEFAZ (emissão manual).'}
        </p>
        {loading ? (
          <p className="vendas-loading">Carregando...</p>
        ) : vendasFiltradas.length === 0 ? (
          <p className="vendas-empty">
            {filtrosAtivos > 0 ? 'Nenhuma venda com esses filtros no período.' : 'Nenhuma venda no período selecionado.'}
          </p>
        ) : (
          <div className="table-responsive">
            <table className="vendas-table">
              <thead>
                <tr>
                  <th className="vendas-table__th--numero">Nº</th>
                  <th className="vendas-table__th--data">Data / Hora</th>
                  <th className="vendas-table__th--vendedor">Vendedor</th>
                  <th className="vendas-table__th--pagamento">Pagamento</th>
                  <th className="vendas-table__th--valor">Valor total</th>
                  <th className="vendas-table__th--situacao">Situação</th>
                  <th className="vendas-table__th--nfce">NFC-e</th>
                  <th className="vendas-table__th--acoes">Operações</th>
                </tr>
              </thead>
              <tbody>
                {vendasFiltradas.map((v) => (
                  <tr key={v.id} className="vendas-table__row">
                    <td className="vendas-table__numero">#{v.numero}</td>
                    <td className="vendas-table__data">
                      {new Date(v.created_at).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="vendas-table__vendedor">
                      {nomesUsuarios[v.usuario_id] ?? '—'}
                      {v.cliente_id && nomesClientes[v.cliente_id] ? (
                        <small className="vendas-table__cliente">{nomesClientes[v.cliente_id]}</small>
                      ) : null}
                    </td>
                    <td className="vendas-table__pagamento">
                      {(extras[v.id]?.formas ?? []).map(labelFormaPdv).join(' + ') || '—'}
                    </td>
                    <td className="vendas-table__valor">
                      R$ {v.total.toFixed(2)}
                      {v.status === 'CONCLUIDA' && (devolvidos[v.id] ?? 0) > 0 && (
                        <small className="vendas-table__devolvido">
                          Devolvido R$ {devolvidos[v.id].toFixed(2)}
                        </small>
                      )}
                    </td>
                    <td className="vendas-table__situacao">
                      <div className="vendas-situacao-badges">
                        <span className={`nfce-pill nfce-pill--${v.status === 'CONCLUIDA' ? 'autorizada' : 'cancelada'}`}>
                          {v.status === 'CONCLUIDA' ? 'Concluída' : 'Cancelada'}
                        </span>
                        {isPrazo(v) && (
                          <span className="vendas-badge-prazo" title="Não compõe o total no caixa até o recebimento">
                            A prazo
                          </span>
                        )}
                        {v.venda_online === 1 && (
                          <span className="vendas-badge-online" title="Venda finalizada pela loja online">
                            Online
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="vendas-table__nfce">
                      {v.status === 'CONCLUIDA' && (
                        <span
                          className={v.nfce_emitida ? 'vendas-nfce-badge vendas-nfce-badge--emitida' : 'vendas-nfce-badge vendas-nfce-badge--sem'}
                          title={v.nfce_emitida ? 'NFC-e emitida' : 'NFC-e não emitida'}
                        >
                          {v.nfce_emitida ? <FileCheck size={12} /> : null}
                          {v.nfce_emitida ? 'NFC-e emitida' : 'Sem NFC-e'}
                        </span>
                      )}
                    </td>
                    <td className="vendas-table__acoes">
                      <button
                        type="button"
                        className="vendas-acao-btn vendas-acao-btn--neutra"
                        onClick={() => setVisualizarVendaId(v.id)}
                      >
                        <Eye size={14} />
                        <span>Detalhes</span>
                      </button>
                      {v.status === 'CONCLUIDA' && (
                        <>
                          {v.nfce_emitida ? (
                            <button
                              type="button"
                              className="vendas-acao-btn vendas-acao-btn--nfce"
                              onClick={() => setVisualizarNfceVendaId(v.id)}
                            >
                              <FileCheck size={14} />
                              <span>NFC-e</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="vendas-acao-btn vendas-acao-btn--nfce"
                              onClick={() => handleEmitirNfce(v.id)}
                              disabled={emitindoNfceId === v.id}
                            >
                              <FileCheck size={14} />
                              <span>Emitir NFC-e</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="vendas-acao-btn vendas-acao-btn--nfe"
                            onClick={() => handleEmitirOuVisualizarNfe(v)}
                          >
                            <FileText size={14} />
                            <span>{v.nfe_emitida ? 'NF-e' : 'Emitir NF-e'}</span>
                          </button>
                          <button
                            type="button"
                            className="vendas-acao-btn vendas-acao-btn--cupom"
                            onClick={() =>
                              v.nfce_emitida
                                ? handleImprimirCupomNfce(v.id)
                                : handleImprimir(v.id)
                            }
                            disabled={
                              v.nfce_emitida
                                ? imprimindoNfceId === v.id
                                : imprimindoId === v.id
                            }
                          >
                            <Printer size={14} />
                            <span>Cupom</span>
                          </button>
                          <button
                            type="button"
                            className="vendas-acao-btn vendas-acao-btn--danger"
                            onClick={() => setCancelarVendaId(v.id)}
                            disabled={cancelandoId === v.id}
                          >
                            <Trash2 size={14} />
                            <span>Cancelar</span>
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog
        open={visualizarVendaId !== null}
        onClose={() => setVisualizarVendaId(null)}
        title="Detalhes da venda"
        size="large"
      >
        {detalhesVendaLoading ? (
          <p style={{ color: 'var(--color-text-muted)' }}>Carregando...</p>
        ) : !detalhesVenda ? (
          <p style={{ color: 'var(--color-text-muted)' }}>Não foi possível carregar os detalhes da venda.</p>
        ) : (
          <div className="vendas-detalhes">
            <div className="vendas-detalhes-header">
              <div>
                <div className="vendas-detalhes-empresa">{detalhesVenda.empresa_nome}</div>
                <div className="vendas-detalhes-info">
                  <span>Venda #{detalhesVenda.venda.numero}</span>
                  <span>
                    {new Date(detalhesVenda.venda.created_at).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {detalhesVenda.cupom_empresa?.vendedor_nome && (
                    <span>Vendedor: {detalhesVenda.cupom_empresa.vendedor_nome}</span>
                  )}
                </div>
              </div>
              <div className="vendas-detalhes-totais">
                <div>
                  <span className="label">Subtotal</span>
                  <span className="value">
                    R$ {detalhesVenda.venda.subtotal.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="label">Desconto</span>
                  <span className="value">
                    R$ {detalhesVenda.venda.desconto_total.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="label">Total</span>
                  <span className="value destaque">
                    R$ {detalhesVenda.venda.total.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            {detalhesVenda.pedido_online && (
              <div className="vendas-detalhes-pedido-grid">
                <div className="vendas-detalhes-card">
                  <h4>Pedido online</h4>
                  <dl className="vendas-detalhes-dl">
                    <div>
                      <dt>Código</dt>
                      <dd>#{detalhesVenda.pedido_online.id.slice(0, 8).toUpperCase()}</dd>
                    </div>
                    <div>
                      <dt>Status</dt>
                      <dd>{labelPedidoStatus(detalhesVenda.pedido_online.status)}</dd>
                    </div>
                    <div>
                      <dt>Data do pedido</dt>
                      <dd>
                        {new Date(detalhesVenda.pedido_online.created_at).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </dd>
                    </div>
                    <div>
                      <dt>Entrega</dt>
                      <dd>
                        {detalhesVenda.pedido_online.forma_entrega === 'entrega'
                          ? 'Delivery'
                          : detalhesVenda.pedido_online.forma_entrega === 'retirada'
                            ? 'Retirada na loja'
                            : '—'}
                      </dd>
                    </div>
                    {detalhesVenda.pedido_online.forma_pagamento && (
                      <div>
                        <dt>Pagamento</dt>
                        <dd>
                          {FORMA_PAGAMENTO_LABEL[detalhesVenda.pedido_online.forma_pagamento] ??
                            detalhesVenda.pedido_online.forma_pagamento}
                          {detalhesVenda.pedido_online.pagamento_status
                            ? ` · ${PAGAMENTO_STATUS_LABEL[detalhesVenda.pedido_online.pagamento_status] ?? detalhesVenda.pedido_online.pagamento_status}`
                            : ''}
                        </dd>
                      </div>
                    )}
                    {detalhesVenda.pedido_online.cupom_codigo && (
                      <div>
                        <dt>Cupom</dt>
                        <dd>{detalhesVenda.pedido_online.cupom_codigo}</dd>
                      </div>
                    )}
                    {detalhesVenda.pedido_online.observacoes && (
                      <div>
                        <dt>Observações</dt>
                        <dd>{detalhesVenda.pedido_online.observacoes}</dd>
                      </div>
                    )}
                  </dl>
                </div>

                <div className="vendas-detalhes-card">
                  <h4>Cliente</h4>
                  <dl className="vendas-detalhes-dl">
                    <div>
                      <dt>Nome</dt>
                      <dd>{detalhesVenda.pedido_online.cliente_nome ?? '—'}</dd>
                    </div>
                    <div>
                      <dt>E-mail</dt>
                      <dd>{detalhesVenda.pedido_online.cliente_email ?? '—'}</dd>
                    </div>
                    <div>
                      <dt>Telefone</dt>
                      <dd>{detalhesVenda.pedido_online.cliente_telefone ?? '—'}</dd>
                    </div>
                  </dl>
                </div>

                <div className="vendas-detalhes-card vendas-detalhes-card--endereco">
                  <h4>Endereço</h4>
                  {detalhesVenda.pedido_online.endereco_entrega ? (
                    <dl className="vendas-detalhes-dl">
                      {detalhesVenda.pedido_online.cep_destino && (
                        <div>
                          <dt>CEP</dt>
                          <dd>{detalhesVenda.pedido_online.cep_destino}</dd>
                        </div>
                      )}
                      <div>
                        <dt>Endereço completo</dt>
                        <dd>{detalhesVenda.pedido_online.endereco_entrega}</dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="vendas-detalhes-empty">
                      {detalhesVenda.pedido_online.forma_entrega === 'retirada'
                        ? 'Retirada na loja — sem endereço de entrega.'
                        : 'Endereço não informado.'}
                    </p>
                  )}
                  {(detalhesVenda.pedido_online.valor_frete != null && detalhesVenda.pedido_online.valor_frete > 0) ||
                  (detalhesVenda.pedido_online.valor_desconto != null && detalhesVenda.pedido_online.valor_desconto > 0) ||
                  (detalhesVenda.pedido_online.cashback_usado != null && detalhesVenda.pedido_online.cashback_usado > 0) ? (
                    <dl className="vendas-detalhes-dl vendas-detalhes-dl--resumo">
                      {detalhesVenda.pedido_online.valor_frete != null && detalhesVenda.pedido_online.valor_frete > 0 && (
                        <div>
                          <dt>Frete</dt>
                          <dd>R$ {detalhesVenda.pedido_online.valor_frete.toFixed(2)}</dd>
                        </div>
                      )}
                      {detalhesVenda.pedido_online.valor_desconto != null && detalhesVenda.pedido_online.valor_desconto > 0 && (
                        <div>
                          <dt>Desconto</dt>
                          <dd>R$ {detalhesVenda.pedido_online.valor_desconto.toFixed(2)}</dd>
                        </div>
                      )}
                      {detalhesVenda.pedido_online.cashback_usado != null && detalhesVenda.pedido_online.cashback_usado > 0 && (
                        <div>
                          <dt>Cashback usado</dt>
                          <dd>R$ {detalhesVenda.pedido_online.cashback_usado.toFixed(2)}</dd>
                        </div>
                      )}
                    </dl>
                  ) : null}
                </div>
              </div>
            )}

            <div className="vendas-detalhes-grid">
              <div className="vendas-detalhes-card">
                <h4>Itens</h4>
                {detalhesVenda.itens.length === 0 ? (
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
                      {detalhesVenda.itens.map((i, idx) => (
                        <tr key={`${i.descricao}-${idx}`}>
                          <td>{i.descricao}</td>
                          <td>{i.quantidade}</td>
                          <td>R$ {i.preco_unitario.toFixed(2)}</td>
                          <td>{i.desconto ? `R$ ${i.desconto.toFixed(2)}` : '-'}</td>
                          <td>R$ {i.total.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="vendas-detalhes-card">
                <h4>Pagamentos</h4>
                {detalhesVenda.pagamentos.length === 0 ? (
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
                      {detalhesVenda.pagamentos.map((p, idx) => (
                        <tr key={`${p.forma}-${idx}`}>
                          <td>{p.forma}</td>
                          <td>R$ {p.valor.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="vendas-detalhes-resumo-pag">
                  <span>Total pago</span>
                  <span>
                    R${' '}
                    {detalhesVenda.pagamentos
                      .reduce((acc, p) => acc + p.valor, 0)
                      .toFixed(2)}
                  </span>
                </div>
                {detalhesVenda.venda.troco > 0 && (
                  <div className="vendas-detalhes-resumo-pag troco">
                    <span>Troco</span>
                    <span>R$ {detalhesVenda.venda.troco.toFixed(2)}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={visualizarNfceVendaId !== null}
        onClose={() => setVisualizarNfceVendaId(null)}
        title="NFC-e"
        size="large"
        footer={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {nfceDetalhes?.status?.chave && getConsultaNfceUrl(nfceDetalhes.status.chave) ? (
              <Button
                variant="secondary"
                leftIcon={<ExternalLink size={16} />}
                onClick={() => window.open(getConsultaNfceUrl(nfceDetalhes!.status.chave!), '_blank')}
              >
                Consultar na SEFAZ
              </Button>
            ) : null}
            <Button
              leftIcon={<Printer size={16} />}
              onClick={() => visualizarNfceVendaId && handleImprimirCupomNfce(visualizarNfceVendaId)}
              disabled={!visualizarNfceVendaId || imprimindoNfceId === visualizarNfceVendaId}
            >
              {imprimindoNfceId === visualizarNfceVendaId ? 'Imprimindo...' : 'Imprimir cupom fiscal'}
            </Button>
            <Button variant="secondary" onClick={() => setVisualizarNfceVendaId(null)}>
              Fechar
            </Button>
          </div>
        }
      >
        <div ref={nfcePrintRef} className="nfce-print-area">
          {!nfceDetalhes ? (
            <p style={{ color: 'var(--color-text-muted)' }}>Carregando...</p>
          ) : (
            <>
              {/* Pré-visualização do cupom fiscal (igual à impressão 80mm) */}
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: 8 }}>Pré-visualização do cupom fiscal</div>
                <div
                  style={{
                    width: 302,
                    maxWidth: '100%',
                    margin: '0 auto',
                    background: '#fff',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                    overflow: 'hidden',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                  }}
                >
                  {cupomPreviewHtml === null ? (
                    <div style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
                      Carregando pré-visualização...
                    </div>
                  ) : cupomPreviewHtml ? (
                    <iframe
                      title="Cupom fiscal NFC-e"
                      srcDoc={cupomPreviewHtml}
                      style={{
                        display: 'block',
                        width: 302,
                        minHeight: 560,
                        border: 0,
                        transformOrigin: 'top left',
                      }}
                      sandbox="allow-same-origin"
                    />
                  ) : (
                    <div style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
                      Pré-visualização disponível apenas no modo local.
                    </div>
                  )}
                </div>
              </div>

              {/* Resumo e chave */}
              <div style={{ fontFamily: 'var(--font-sans)', fontSize: 'var(--text-sm)', borderTop: '1px solid var(--color-border)', paddingTop: 16 }}>
                {nfceDetalhes.status.chave && (
                  <div style={{ marginBottom: 12, padding: 12, background: 'var(--color-surface)', borderRadius: 'var(--radius-md)', wordBreak: 'break-all', fontSize: 'var(--text-xs)' }}>
                    <div style={{ marginBottom: 4, fontWeight: 600 }}>Chave de acesso</div>
                    <div>{nfceDetalhes.status.chave.replace(/(.{4})/g, '$1 ').trim()}</div>
                    {nfceDetalhes.status.protocolo && (
                      <div style={{ marginTop: 8 }}><strong>Protocolo:</strong> {nfceDetalhes.status.protocolo}</div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={cancelarVendaId !== null}
        onClose={() => setCancelarVendaId(null)}
        onConfirm={() =>
          cancelarVendaId ? handleCancelar(cancelarVendaId) : Promise.resolve()
        }
        title="Cancelar venda"
        message="Cancelar esta venda? O estoque dos itens será estornado."
        confirmLabel="Cancelar venda"
        variant="danger"
        loading={cancelandoId !== null}
      />
    </Layout>
  )
}
