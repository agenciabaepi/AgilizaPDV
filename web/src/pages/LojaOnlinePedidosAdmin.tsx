import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Calendar, MessageCircle, Package, Palette, Printer, RefreshCw, Save, ShoppingBag } from 'lucide-react'
import { CapaArteProducao } from '../components/loja-online/CapaArteProducao'
import {
  fetchCapaDesignsDePedidos,
  updateCapaDesignStatus,
  type CapaDesignAdmin,
  type CapaDesignStatus,
} from '../lib/capa-custom-admin-api'
import { Button, Card, CardBody, CardHeader, Input, useToast } from '../components/ui'
import { LojaOnlinePedidoStatusSelect } from '../components/loja-online/LojaOnlinePedidoStatusSelect'
import { sincronizarPagamentosLojaOnline } from '../lib/loja-online-pagamentos-api'
import {
  fetchLojaOnlinePedidoItens,
  fetchLojaOnlinePedidosAdmin,
  notifyLojaOnlinePedidosUpdated,
  updateLojaOnlinePedidoStatus,
  updateLojaOnlinePedidoRastreio,
} from '../lib/loja-online-api'
import { gerarEtiquetaLojaOnline, sincronizarRastreioLojaOnline } from '../lib/loja-online-etiquetas-api'
import {
  LOJA_ONLINE_PEDIDO_STATUSES,
  PEDIDO_STATUS_LABEL,
  pedidoAdminStatusClass,
  pedidoPrecisaAcaoAdmin,
  type LojaOnlinePedidoStatus,
} from '../lib/loja-online-pedido-status'
import {
  PEDIDOS_PERIODOS,
  filterPedidosPorPeriodo,
  groupPedidosPorData,
  sumPedidosTotal,
  type PedidosPeriodo,
} from '../lib/loja-online-pedidos-utils'
import type { LojaOnlinePedido, LojaOnlinePedidoItem } from '../lib/loja-online-types'
import { formatCurrency, formatWhatsAppLink } from '../lib/loja-online'
import { formatCPF } from '../lib/validators'
import { useEmpresaTheme } from '../hooks/useEmpresaTheme'
import { isCapaPersonalizadaAtiva } from '../lib/modulos'

/** Frete por transportadora (Correios/Melhor Envio) em vez de entrega local (motoboy). */
function pedidoEnviaPorTransportadora(pedido: LojaOnlinePedido): boolean {
  if (pedido.melhor_envio_cart_id) return true
  return /pac|sedex|correio|jadlog|loggi|azul|melhor/i.test(pedido.tipo_frete ?? '')
}

/** Mensagem de WhatsApp para o cliente conforme a etapa do pedido. */
function mensagemWhatsAppPedido(pedido: LojaOnlinePedido, itens: LojaOnlinePedidoItem[]): string {
  const nome = (pedido.cliente_nome ?? '').trim().split(/\s+/)[0]
  const numero = pedido.id.slice(0, 8).toUpperCase()
  const rastreio = (pedido.codigo_rastreio || pedido.melhor_envio_tracking || '').trim()
  const retirada = pedido.forma_entrega === 'retirada'
  const transportadora = pedidoEnviaPorTransportadora(pedido)
  const produtos = itens.map((i) => `• ${i.quantidade}x ${i.nome}`).join('\n')

  const aviso = retirada
    ? 'Assim que estiver pronto para retirada na loja, iremos te avisar.'
    : transportadora
      ? 'Assim que for postado, enviaremos o código de rastreio.'
      : 'Assim que o motoboy sair para entrega, iremos te avisar.'

  let corpo: string[] = []
  switch (pedido.status) {
    case 'aguardando_pagamento':
      corpo = ['Recebemos seu pedido e estamos aguardando a confirmação do pagamento.']
      break
    case 'pedido_recebido':
    case 'pagamento_aprovado':
    case 'em_separacao':
    case 'em_preparacao':
      corpo = [produtos ? `Já separamos seu pedido:\n${produtos}` : 'Já separamos seu pedido.', aviso]
      break
    case 'enviado':
    case 'em_transporte':
      corpo = [
        transportadora ? 'Seu pedido foi postado e está a caminho!' : 'Seu pedido está a caminho!',
        rastreio ? `Código de rastreio: ${rastreio}` : '',
      ]
      break
    case 'saiu_para_entrega':
      corpo = [
        transportadora
          ? 'Seu pedido saiu para entrega e deve chegar hoje.'
          : 'Seu pedido saiu para entrega com o motoboy e chega em breve!',
      ]
      break
    case 'aguardando_retirada':
    case 'disponivel_retirada':
      corpo = [produtos ? `Seu pedido já está disponível para retirada na loja:\n${produtos}` : 'Seu pedido já está disponível para retirada na loja.']
      break
    case 'entregue':
      corpo = ['Seu pedido consta como entregue. Esperamos que goste! Qualquer dúvida, é só chamar.']
      break
    default:
      corpo = [rastreio ? `Código de rastreio: ${rastreio}` : '']
  }

  return [`Olá${nome ? `, ${nome}` : ''}! Sobre o seu pedido #${numero}. 💙`, ...corpo].filter(Boolean).join('\n')
}

function clienteWhatsAppLink(pedido: LojaOnlinePedido, itens: LojaOnlinePedidoItem[] = []): string {
  let digits = (pedido.cliente_telefone ?? '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length <= 11) digits = `55${digits}`
  return formatWhatsAppLink(digits, mensagemWhatsAppPedido(pedido, itens))
}

function capaBadgeLabel(designs: CapaDesignAdmin[]): string {
  if (designs.some((d) => d.status === 'pedido')) return 'Capa a produzir'
  if (designs.some((d) => d.status === 'produzido')) return 'Capa produzida'
  return 'Capa cancelada'
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const STATUS_FILTER_OPTIONS: { value: 'todos' | LojaOnlinePedidoStatus; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  ...LOJA_ONLINE_PEDIDO_STATUSES.map((value) => ({
    value,
    label: PEDIDO_STATUS_LABEL[value],
  })),
]

export function LojaOnlinePedidosAdmin({ empresaId }: { empresaId: string }) {
  const { addToast } = useToast()
  const { config: empresaConfig } = useEmpresaTheme()
  const capaPersonalizadaAtiva = isCapaPersonalizadaAtiva(empresaId, empresaConfig?.modulos_json ?? null)
  const [pedidos, setPedidos] = useState<LojaOnlinePedido[]>([])
  const [itensMap, setItensMap] = useState<Record<string, LojaOnlinePedidoItem[]>>({})
  const [loading, setLoading] = useState(true)
  const [searchParams] = useSearchParams()
  const filtroCapasInicial = searchParams.get('capas') === '1'
  const [expanded, setExpanded] = useState<string | null>(null)
  const [periodo, setPeriodo] = useState<PedidosPeriodo>(filtroCapasInicial ? 'todos' : 'hoje')
  const [statusFilter, setStatusFilter] = useState<'todos' | LojaOnlinePedidoStatus>('todos')
  const [soCapas, setSoCapas] = useState(filtroCapasInicial)
  const [capasMap, setCapasMap] = useState<Record<string, CapaDesignAdmin[]>>({})
  const [capaBusyId, setCapaBusyId] = useState<string | null>(null)

  const loadCapas = useCallback(async () => {
    if (!capaPersonalizadaAtiva) {
      setCapasMap({})
      return
    }
    try {
      const { designs } = await fetchCapaDesignsDePedidos(empresaId)
      const map: Record<string, CapaDesignAdmin[]> = {}
      for (const d of designs) {
        if (d.pedido_id) (map[d.pedido_id] ??= []).push(d)
      }
      setCapasMap(map)
    } catch {
      setCapasMap({})
    }
  }, [empresaId, capaPersonalizadaAtiva])

  const mudarStatusCapa = async (designId: string, status: CapaDesignStatus) => {
    setCapaBusyId(designId)
    try {
      await updateCapaDesignStatus(designId, status)
      setCapasMap((prev) => {
        const next: Record<string, CapaDesignAdmin[]> = {}
        for (const [k, list] of Object.entries(prev)) {
          next[k] = list.map((d) => (d.id === designId ? { ...d, status } : d))
        }
        return next
      })
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Erro ao atualizar a arte.')
    } finally {
      setCapaBusyId(null)
    }
  }
  const [savingId, setSavingId] = useState<string | null>(null)
  const [etiquetaBusyId, setEtiquetaBusyId] = useState<string | null>(null)

  const loadPedidos = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true)
    void loadCapas()
    try {
      const data = await fetchLojaOnlinePedidosAdmin(empresaId)
      setPedidos(data)
    } catch {
      if (!opts?.silent) addToast('error', 'Erro ao carregar pedidos.')
    } finally {
      if (!opts?.silent) setLoading(false)
    }
  }, [empresaId, addToast, loadCapas])

  useEffect(() => {
    let cancelled = false

    void loadPedidos()

    sincronizarPagamentosLojaOnline({ empresaId })
      .catch(() => null)
      .then(async (result) => {
        if (cancelled) return
        if (result && (result.atualizados > 0 || (result.vendasGeradas ?? 0) > 0)) {
          await loadPedidos({ silent: true })
        }
        notifyLojaOnlinePedidosUpdated()
      })

    return () => {
      cancelled = true
    }
  }, [empresaId, loadPedidos])

  const filtered = useMemo(() => {
    let list = filterPedidosPorPeriodo(pedidos, periodo)
    if (statusFilter !== 'todos') list = list.filter((p) => p.status === statusFilter)
    if (soCapas) list = list.filter((p) => capasMap[p.id]?.length)
    return list
  }, [pedidos, periodo, statusFilter, soCapas, capasMap])

  const capasAProduzir = useMemo(
    () => Object.values(capasMap).reduce((n, list) => n + list.filter((d) => d.status === 'pedido').length, 0),
    [capasMap]
  )

  const groups = useMemo(() => groupPedidosPorData(filtered), [filtered])

  const resumo = useMemo(() => {
    const pendentes = filtered.filter((p) => pedidoPrecisaAcaoAdmin(p)).length
    return {
      total: filtered.length,
      pendentes,
      valor: sumPedidosTotal(filtered),
    }
  }, [filtered])

  const [rastreioBusyId, setRastreioBusyId] = useState<string | null>(null)

  const aplicarRastreio = useCallback((pedidoId: string, tracking: string) => {
    setPedidos((prev) =>
      prev.map((p) =>
        p.id === pedidoId ? { ...p, codigo_rastreio: tracking, melhor_envio_tracking: tracking } : p
      )
    )
    notifyLojaOnlinePedidosUpdated()
  }, [])

  /** Busca o rastreio no Melhor Envio (fica disponível alguns segundos após a etiqueta). */
  const buscarRastreio = useCallback(
    async (pedidoId: string, tentativas: number, intervaloMs = 5000): Promise<string | null> => {
      setRastreioBusyId(pedidoId)
      try {
        for (let i = 0; i < tentativas; i++) {
          if (i > 0) await sleep(intervaloMs)
          try {
            const tracking = await sincronizarRastreioLojaOnline(empresaId, pedidoId)
            if (tracking) {
              aplicarRastreio(pedidoId, tracking)
              return tracking
            }
          } catch {
            return null
          }
        }
        return null
      } finally {
        setRastreioBusyId((cur) => (cur === pedidoId ? null : cur))
      }
    },
    [empresaId, aplicarRastreio]
  )

  const toggleExpand = async (pedidoId: string) => {
    if (expanded === pedidoId) {
      setExpanded(null)
      return
    }
    setExpanded(pedidoId)
    const alvo = pedidos.find((p) => p.id === pedidoId)
    if (
      alvo?.melhor_envio_cart_id &&
      alvo.melhor_envio_status === 'gerada' &&
      !(alvo.codigo_rastreio || alvo.melhor_envio_tracking || '').trim()
    ) {
      void buscarRastreio(pedidoId, 1)
    }
    if (!itensMap[pedidoId]) {
      const itens = await fetchLojaOnlinePedidoItens(pedidoId)
      setItensMap((m) => ({ ...m, [pedidoId]: itens }))
    }
  }

  const handleStatus = async (pedidoId: string, status: LojaOnlinePedidoStatus) => {
    setSavingId(pedidoId)
    try {
      await updateLojaOnlinePedidoStatus(pedidoId, status)
      setPedidos((prev) => prev.map((p) => (p.id === pedidoId ? { ...p, status } : p)))
      notifyLojaOnlinePedidosUpdated()
      addToast('success', 'Status do pedido atualizado.')
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Erro ao atualizar pedido.')
    } finally {
      setSavingId(null)
    }
  }

  const handleGerarEtiqueta = async (pedido: LojaOnlinePedido) => {
    setEtiquetaBusyId(pedido.id)
    try {
      const res = await gerarEtiquetaLojaOnline(empresaId, pedido.id)
      setPedidos((prev) =>
        prev.map((p) =>
          p.id === pedido.id
            ? {
                ...p,
                melhor_envio_status: 'gerada',
                melhor_envio_cart_id: res.cartId ?? p.melhor_envio_cart_id,
                melhor_envio_etiqueta_url: res.url ?? p.melhor_envio_etiqueta_url,
                melhor_envio_tracking: res.tracking ?? p.melhor_envio_tracking,
                codigo_rastreio: res.tracking ?? p.codigo_rastreio,
                melhor_envio_erro: null,
              }
            : p
        )
      )
      notifyLojaOnlinePedidosUpdated()
      addToast('success', res.url ? 'Etiqueta gerada.' : 'Envio criado no Melhor Envio.')
      if (res.url) window.open(res.url, '_blank', 'noopener,noreferrer')
      if (res.tracking) {
        addToast('success', `Código de rastreio ${res.tracking} adicionado ao pedido.`)
      } else if (res.cartId) {
        void buscarRastreio(pedido.id, 6).then((tracking) => {
          if (tracking) addToast('success', `Código de rastreio ${tracking} adicionado ao pedido.`)
        })
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Erro ao gerar etiqueta.'
      setPedidos((prev) =>
        prev.map((p) =>
          p.id === pedido.id ? { ...p, melhor_envio_status: 'erro', melhor_envio_erro: msg } : p
        )
      )
      addToast('error', msg)
    } finally {
      setEtiquetaBusyId(null)
    }
  }

  const handleSaveRastreio = async (pedido: LojaOnlinePedido) => {
    const codigo = (pedido.codigo_rastreio ?? pedido.melhor_envio_tracking ?? '').trim() || null
    setSavingId(pedido.id)
    try {
      await updateLojaOnlinePedidoRastreio(pedido.id, codigo)
      setPedidos((prev) =>
        prev.map((p) => (p.id === pedido.id ? { ...p, codigo_rastreio: codigo } : p))
      )
      notifyLojaOnlinePedidosUpdated()
      addToast('success', 'Código de rastreio salvo.')
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Erro ao salvar rastreio.')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <Card className="page-card loja-admin-pedidos-card">
      <CardHeader>
        <span>Pedidos online</span>
      </CardHeader>
      <CardBody className="loja-admin-pedidos-card-body">
        <div className="loja-admin-pedidos-toolbar">
          <div className="loja-admin-pedidos-periodos">
            {PEDIDOS_PERIODOS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`loja-admin-pedidos-periodo${periodo === p.id ? ' is-active' : ''}`}
                onClick={() => setPeriodo(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="loja-admin-pedidos-filters">
            {Object.keys(capasMap).length > 0 && (
              <button
                type="button"
                className={`loja-admin-pedidos-capas-filtro${soCapas ? ' is-active' : ''}`}
                onClick={() => setSoCapas((v) => !v)}
                title="Mostrar só pedidos com capa personalizada"
              >
                <Palette size={15} />
                Capas personalizadas
                {capasAProduzir > 0 && <span className="loja-admin-pedidos-capas-count">{capasAProduzir} a produzir</span>}
              </button>
            )}
            <label className="loja-admin-pedidos-filter-label">
              Status
              <select
                className="input-el loja-admin-pedido-status-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              >
                {STATUS_FILTER_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="loja-admin-pedidos-resumo">
          <div className="loja-admin-pedidos-resumo-card">
            <ShoppingBag size={20} />
            <div>
              <span>Pedidos</span>
              <strong>{resumo.total}</strong>
            </div>
          </div>
          <div className="loja-admin-pedidos-resumo-card loja-admin-pedidos-resumo-card--warn">
            <Package size={20} />
            <div>
              <span>Aguardando ação</span>
              <strong>{resumo.pendentes}</strong>
            </div>
          </div>
          <div className="loja-admin-pedidos-resumo-card">
            <Calendar size={20} />
            <div>
              <span>Total no período</span>
              <strong>{formatCurrency(resumo.valor)}</strong>
            </div>
          </div>
        </div>

        <div className="loja-admin-pedidos-list-scroll">
          {loading ? (
            <p className="loja-online-hint">Carregando pedidos…</p>
          ) : filtered.length === 0 ? (
            <p className="loja-online-hint">Nenhum pedido neste período.</p>
          ) : (
            <div className="loja-admin-pedidos-groups">
              {groups.map((group) => (
                <section key={group.key} className="loja-admin-pedidos-group">
                  <header className="loja-admin-pedidos-group-head">
                    <div>
                      <h3>{group.label}</h3>
                      <p>
                        {group.pedidos.length} pedido{group.pedidos.length !== 1 ? 's' : ''}
                        {group.pendentes > 0 && ` · ${group.pendentes} aguardando ação`}
                      </p>
                    </div>
                    <strong>{formatCurrency(group.total)}</strong>
                  </header>

                  <div className="loja-admin-pedidos">
                    {group.pedidos.map((p) => (
                      <article key={p.id} className="loja-admin-pedido">
                        <button type="button" className="loja-admin-pedido-head" onClick={() => toggleExpand(p.id)}>
                          <div className="loja-admin-pedido-head-main">
                            <strong>#{p.id.slice(0, 8).toUpperCase()}</strong>
                            <span>{p.cliente_nome ?? 'Cliente'}</span>
                            <span className={pedidoAdminStatusClass(p.status, p)}>
                              {PEDIDO_STATUS_LABEL[p.status]}
                            </span>
                            {capasMap[p.id]?.length ? (
                              <span
                                className={`loja-admin-pedido-capa-badge${
                                  capasMap[p.id].some((d) => d.status === 'pedido') ? ' is-pendente' : ''
                                }`}
                              >
                                <Palette size={12} />
                                {capaBadgeLabel(capasMap[p.id])}
                              </span>
                            ) : null}
                          </div>
                          <div className="loja-admin-pedido-head-meta">
                            <span>{formatCurrency(p.total)}</span>
                            <span>
                              {new Date(p.created_at).toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </button>
                        {expanded === p.id && (
                          <div className="loja-admin-pedido-body">
                            <p className="loja-admin-pedido-telefone">
                              Telefone: {p.cliente_telefone ?? '—'}
                              {clienteWhatsAppLink(p) && (
                                <a
                                  className="loja-admin-pedido-whatsapp"
                                  href={clienteWhatsAppLink(p, itensMap[p.id])}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Conversar no WhatsApp"
                                >
                                  <MessageCircle size={14} /> WhatsApp
                                </a>
                              )}
                            </p>
                            <p>E-mail: {p.cliente_email ?? '—'}</p>
                            {p.cliente_cpf && <p>CPF: {formatCPF(p.cliente_cpf)}</p>}
                            {!p.cliente_id && <p>Compra sem cadastro</p>}
                            <p>Entrega: {p.forma_entrega === 'entrega' ? 'Delivery' : 'Retirada'}</p>
                            {p.endereco_entrega && <p>Endereço: {p.endereco_entrega}</p>}
                            {!p.endereco_entrega && p.cliente_endereco && <p>Endereço do cliente: {p.cliente_endereco}</p>}
                            {p.observacoes && <p>Obs: {p.observacoes}</p>}
                            {p.venda_id && (
                              <p className="loja-admin-pedido-venda-link">
                                Venda registrada:{' '}
                                <Link to="/vendas">ver em Vendas (online)</Link>
                              </p>
                            )}
                            <ul>
                              {(itensMap[p.id] ?? []).map((i) => (
                                <li key={i.id}>
                                  {i.quantidade}x {i.nome} — {formatCurrency(i.subtotal)}
                                </li>
                              ))}
                            </ul>
                            {capasMap[p.id]?.length ? (
                              <section className="loja-admin-pedido-capas">
                                <h4>
                                  <Palette size={16} /> Arte para produção
                                </h4>
                                {capasMap[p.id].map((d) => (
                                  <CapaArteProducao
                                    key={d.id}
                                    design={d}
                                    pedidoCodigo={p.id.slice(0, 8).toUpperCase()}
                                    busy={capaBusyId === d.id}
                                    onStatus={(status) => void mudarStatusCapa(d.id, status)}
                                  />
                                ))}
                              </section>
                            ) : null}
                            <LojaOnlinePedidoStatusSelect
                              value={p.status}
                              formaEntrega={p.forma_entrega}
                              disabled={savingId === p.id}
                              onChange={(status) => handleStatus(p.id, status)}
                            />
                            <div className="loja-admin-pedido-rastreio">
                              <Input
                                label="Código de rastreio"
                                value={p.codigo_rastreio ?? p.melhor_envio_tracking ?? ''}
                                onChange={(e) =>
                                  setPedidos((prev) =>
                                    prev.map((x) => (x.id === p.id ? { ...x, codigo_rastreio: e.target.value } : x))
                                  )
                                }
                                placeholder="BR123456789BR"
                                hint={
                                  rastreioBusyId === p.id
                                    ? 'Buscando código no Melhor Envio…'
                                    : 'Preenchido automaticamente ao gerar a etiqueta. Exibido ao cliente na página do pedido.'
                                }
                              />
                              <Button
                                type="button"
                                leftIcon={<Save size={16} />}
                                onClick={() => void handleSaveRastreio(p)}
                                disabled={savingId === p.id}
                              >
                                {savingId === p.id ? 'Salvando…' : 'Salvar rastreio'}
                              </Button>
                            </div>
                            {p.forma_entrega === 'entrega' && p.pagamento_status === 'pago' && (
                              <div className="loja-admin-pedido-etiqueta">
                                <p>
                                  Etiqueta:{' '}
                                  {p.melhor_envio_status === 'gerada'
                                    ? 'pronta para impressão'
                                    : p.melhor_envio_status === 'erro'
                                      ? 'falhou'
                                      : p.melhor_envio_status === 'processando'
                                        ? 'gerando…'
                                        : 'ainda não gerada'}
                                </p>
                                {p.melhor_envio_erro && (
                                  <p className="loja-admin-envio-erro">{p.melhor_envio_erro}</p>
                                )}
                                <div className="loja-admin-envio-actions">
                                  {p.melhor_envio_etiqueta_url && (
                                    <a
                                      className="btn btn--primary btn--md"
                                      href={p.melhor_envio_etiqueta_url}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      <Printer size={16} /> Imprimir
                                    </a>
                                  )}
                                  <Button
                                    type="button"
                                    variant={p.melhor_envio_etiqueta_url ? 'secondary' : 'primary'}
                                    leftIcon={
                                      etiquetaBusyId === p.id ? <RefreshCw size={16} /> : <Printer size={16} />
                                    }
                                    onClick={() => void handleGerarEtiqueta(p)}
                                    disabled={etiquetaBusyId === p.id}
                                  >
                                    {etiquetaBusyId === p.id
                                      ? 'Gerando…'
                                      : p.melhor_envio_etiqueta_url
                                        ? 'Atualizar PDF'
                                        : 'Gerar etiqueta'}
                                  </Button>
                                </div>
                                <p className="loja-online-hint">
                                  Lista completa em <Link to="/loja-online/envios">Etiquetas e envios</Link>.
                                </p>
                              </div>
                            )}
                            {pedidoPrecisaAcaoAdmin(p) && !p.venda_id && (
                              <p className="loja-online-hint">
                                Ao avançar o status com pagamento confirmado, uma venda online é gerada automaticamente em Vendas.
                              </p>
                            )}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </CardBody>
    </Card>
  )
}
