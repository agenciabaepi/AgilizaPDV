import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Copy, CheckCircle2, RefreshCw, ShieldAlert, Receipt, Check, PartyPopper } from 'lucide-react'
import { Layout } from '../components/Layout'
import { Button } from '../components/ui/Button'
import { Alert } from '../components/ui/Alert'
import { PageTitle, Card, CardBody, CardHeader } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { useSubscription } from '../hooks/useSubscription'
import { fetchAssinaturaCheckout } from '../lib/assinatura-api'
import { loadAssinaturaPagamentos, updateAssinaturaPlano } from '../lib/assinatura-status'
import { usePlanos } from '../hooks/usePlanos'
import { normalizePlanoId, type PlanoId } from '../lib/planos'
import { firePaymentConfetti } from '../lib/confetti'
import {
  buscarResumoAnual,
  FORMA_ANUAL_LABEL,
  precoAnual,
  type CheckoutAnual,
  type FormaPagamentoAnual,
  type ResumoAnual,
} from '../lib/plano-anual'
import { ContratarAnualDialog } from '../components/assinatura/ContratarAnualDialog'
import { CancelarAnualDialog } from '../components/assinatura/CancelarAnualDialog'
import type { AssinaturaPagamento, AssinaturaPixQrCode } from '../vite-env'

function formatCurrency(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('pt-BR')
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatPaymentStatus(status: string): string {
  const s = status.toUpperCase()
  if (['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(s)) return 'Pago'
  if (s === 'PENDING') return 'Pendente'
  if (s === 'OVERDUE') return 'Vencido'
  if (s === 'REFUNDED') return 'Estornado'
  if (s === 'CANCELLED') return 'Cancelado'
  return status
}

function paymentStatusClass(status: string): string {
  const s = status.toUpperCase()
  if (['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(s)) return 'assinatura-pagamento-status assinatura-pagamento-status--ok'
  if (s === 'PENDING' || s === 'OVERDUE') return 'assinatura-pagamento-status assinatura-pagamento-status--pending'
  return 'assinatura-pagamento-status'
}

export function Assinatura() {
  const { planosList, getPlano } = usePlanos()
  const location = useLocation()
  const navigate = useNavigate()
  const { session } = useAuth()
  const { status, bloqueado, refresh } = useSubscription()
  const upgradeHint = (location.state as { upgrade?: string } | null)?.upgrade

  const wasBloqueadoRef = useRef<boolean | null>(null)
  const prevStatusRef = useRef<string | null>(null)
  const [paymentCelebration, setPaymentCelebration] = useState(false)

  const [pix, setPix] = useState<AssinaturaPixQrCode | null>(null)
  const [pixValor, setPixValor] = useState<number | null>(null)
  const [pagamentos, setPagamentos] = useState<AssinaturaPagamento[]>([])
  const [loadingPagamentos, setLoadingPagamentos] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [polling, setPolling] = useState(false)
  const [planoSelecionado, setPlanoSelecionado] = useState<PlanoId>('basic')

  const [formato, setFormato] = useState<'mensal' | 'anual'>('mensal')
  const [formaAnual, setFormaAnual] = useState<FormaPagamentoAnual>('cartao')
  const [anual, setAnual] = useState<ResumoAnual | null>(null)
  const [termosAbertos, setTermosAbertos] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const [copiadoAnual, setCopiadoAnual] = useState(false)

  const empresaId = session && !('suporte' in session) ? session.empresa_id : null
  const podeGerenciar =
    session != null && 'role' in session && ['admin', 'gerente'].includes((session.role ?? '').toLowerCase())

  // Sem o SQL do anual ou com a sessão vencida, a tela continua funcionando só com o mensal.
  const loadAnual = useCallback(async () => {
    if (!empresaId || !podeGerenciar) return
    setAnual(await buscarResumoAnual(empresaId).catch(() => null))
  }, [empresaId, podeGerenciar])

  useEffect(() => {
    void loadAnual()
  }, [loadAnual])

  useEffect(() => {
    if (status?.plano) setPlanoSelecionado(normalizePlanoId(status.plano))
  }, [status?.plano])

  useEffect(() => {
    if (status?.formato) setFormato(status.formato)
  }, [status?.formato])

  useEffect(() => {
    if (upgradeHint === 'notasFiscais') setPlanoSelecionado('pro')
    if (upgradeHint === 'lojaOnline') setPlanoSelecionado('ultra')
  }, [upgradeHint])

  const loadPagamentos = useCallback(async () => {
    if (!empresaId) return
    setLoadingPagamentos(true)
    try {
      const rows = await loadAssinaturaPagamentos(empresaId)
      setPagamentos(rows)
    } catch {
      setPagamentos([])
    } finally {
      setLoadingPagamentos(false)
    }
  }, [empresaId])

  const loadCheckout = useCallback(async () => {
    if (!empresaId) return
    if (status?.status === 'active' && !bloqueado) {
      setError('Sua assinatura já está ativa. Aguarde o vencimento para renovar via PIX.')
      return
    }
    setBusy(true)
    setError('')
    setPix(null)
    setPixValor(null)
    try {
      if (!bloqueado) {
        await updateAssinaturaPlano(empresaId, planoSelecionado)
      }
      const res = await fetchAssinaturaCheckout(empresaId, planoSelecionado)
      if (!res.ok) {
        setError(
          res.error ??
            'Não foi possível gerar o PIX. Configure ASAAS_API_KEY em web/.env.local e reinicie o npm run dev.'
        )
        return
      }
      if (res.pix) setPix(res.pix)
      setPixValor(res.valor ?? null)
      await refresh()
      await loadPagamentos()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar PIX.')
    } finally {
      setBusy(false)
    }
  }, [empresaId, refresh, loadPagamentos, bloqueado, planoSelecionado, status?.status])

  const handleRefresh = useCallback(async () => {
    await refresh()
    await Promise.all([loadPagamentos(), loadAnual()])
  }, [refresh, loadPagamentos, loadAnual])

  useEffect(() => {
    void loadPagamentos()
  }, [loadPagamentos])

  useEffect(() => {
    if (!status) return

    const wasBlocked = wasBloqueadoRef.current
    const prevStatus = prevStatusRef.current
    const becameActive =
      status.status === 'active' &&
      !bloqueado &&
      prevStatus !== 'active' &&
      prevStatus !== null

    const shouldCelebrate =
      becameActive &&
      (wasBlocked === true ||
        prevStatus === 'pending_payment' ||
        prevStatus === 'trial' ||
        prevStatus === 'expired' ||
        prevStatus === 'cancelled')

    if (shouldCelebrate) {
      firePaymentConfetti()
      setPaymentCelebration(true)
      setPix(null)
      setPixValor(null)
      setError('')
    }

    wasBloqueadoRef.current = bloqueado
    prevStatusRef.current = status.status
  }, [bloqueado, status])

  useEffect(() => {
    if (!paymentCelebration) return
    const id = window.setTimeout(() => setPaymentCelebration(false), 12000)
    return () => window.clearTimeout(id)
  }, [paymentCelebration])

  useEffect(() => {
    if (status?.status === 'active' && !bloqueado) {
      setPix(null)
      setPixValor(null)
    }
  }, [status?.status, bloqueado])

  useEffect(() => {
    if (!bloqueado || !empresaId) return
    setPolling(true)
    const id = window.setInterval(() => {
      void handleRefresh()
    }, 8000)
    return () => {
      window.clearInterval(id)
      setPolling(false)
    }
  }, [bloqueado, empresaId, handleRefresh])

  // No teste grátis (ou com mensal em dia) o acesso não está bloqueado: acompanha a contratação anual à parte.
  const pendenteAnual = anual?.pendente ?? null
  useEffect(() => {
    if (!pendenteAnual || bloqueado) return
    const id = window.setInterval(() => void handleRefresh(), 10000)
    return () => window.clearInterval(id)
  }, [pendenteAnual?.contratoId, bloqueado, handleRefresh])

  const aoContratar = (checkout: CheckoutAnual) => {
    setTermosAbertos(false)
    setPix(null)
    setPixValor(null)
    setAnual((a) => (a ? { ...a, pendente: checkout } : a))
  }

  const copiarPixAnual = async () => {
    if (!pendenteAnual?.pix) return
    try {
      await navigator.clipboard.writeText(pendenteAnual.pix.payload)
      setCopiadoAnual(true)
      window.setTimeout(() => setCopiadoAnual(false), 2500)
    } catch {
      setError('Não foi possível copiar o código PIX.')
    }
  }

  const handleCopy = async () => {
    if (!pix?.payload) return
    try {
      await navigator.clipboard.writeText(pix.payload)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      setError('Não foi possível copiar o código PIX.')
    }
  }

  if (!empresaId) {
    return (
      <Layout>
        <div className="assinatura-page">
          <Alert variant="error">Faça login para gerenciar sua assinatura.</Alert>
        </div>
      </Layout>
    )
  }

  const valor = getPlano(planoSelecionado).valor ?? status?.valorMensal ?? 89.9
  const showQr = pix?.encodedImage
  const assinaturaAtiva = status?.status === 'active' && !bloqueado
  const podeGerarPix = !assinaturaAtiva
  const podeTrocarPlano = status?.status !== 'cancelled' && !assinaturaAtiva
  const podeContratarAnual = podeGerenciar && anual?.podeContratar === true
  const contrato = anual?.vigente ?? null
  const precoSelecionado = precoAnual(valor)
  const planoSelecionadoNome = getPlano(planoSelecionado).nome

  return (
    <Layout>
      {paymentCelebration && (
        <div className="assinatura-celebration" role="dialog" aria-live="polite" aria-label="Pagamento confirmado">
          <div className="assinatura-celebration__card">
            <div className="assinatura-celebration__icon-wrap">
              <PartyPopper size={36} strokeWidth={1.75} aria-hidden />
            </div>
            <h2 className="assinatura-celebration__title">Pagamento confirmado!</h2>
            <p className="assinatura-celebration__text">
              Plano <strong>{status?.planoNome}</strong> ativo. Seu acesso ao sistema foi liberado.
            </p>
            {status?.periodoFim && (
              <p className="assinatura-celebration__meta">
                Próxima renovação em <strong>{formatDate(status.periodoFim)}</strong>
              </p>
            )}
            <div className="assinatura-celebration__actions">
              <Button size="lg" onClick={() => navigate('/dashboard', { replace: true })}>
                Ir para o painel
              </Button>
              <Button variant="ghost" onClick={() => setPaymentCelebration(false)}>
                Continuar aqui
              </Button>
            </div>
          </div>
        </div>
      )}
      <div className="assinatura-page">
        <div className="assinatura-page__inner assinatura-page__inner--wide">
          <PageTitle
            className="assinatura-page__header"
            title="Assinatura"
            subtitle="Escolha o plano e o formato: mensal sem fidelidade ou anual com 20% de desconto."
          />

          {upgradeHint === 'notasFiscais' && (
            <Alert variant="info">
              Emissão de notas fiscais disponível nos planos <strong>Pro</strong> e <strong>Ultra</strong>.
            </Alert>
          )}
          {upgradeHint === 'lojaOnline' && (
            <Alert variant="info">
              Loja online disponível no plano <strong>Ultra</strong>.
            </Alert>
          )}

          {bloqueado ? (
            <Alert variant="warning">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <ShieldAlert size={18} />
                {status?.mensagem ?? 'Seu acesso está bloqueado até a confirmação do pagamento.'}
              </span>
            </Alert>
          ) : (
            !upgradeHint && (
              <Alert variant={status?.somenteLeitura ? 'warning' : 'info'}>{status?.mensagem ?? 'Verificando assinatura...'}</Alert>
            )
          )}

          {assinaturaAtiva && status?.periodoFim && !status.somenteLeitura && (
            <Alert variant="success">
              Assinatura <strong>{status.planoNome}</strong> ativa até{' '}
              <strong>{formatDate(status.periodoFim)}</strong>.
              {!contrato && ' Novo PIX só será necessário após essa data.'}
            </Alert>
          )}

          {anual?.multaEmAberto && (
            <Alert variant="warning">
              Há {formatCurrency(anual.multaEmAberto.valor)} em aberto do encerramento do plano{' '}
              {anual.multaEmAberto.plano} anual.{' '}
              {anual.multaEmAberto.invoiceUrl && (
                <a href={anual.multaEmAberto.invoiceUrl} target="_blank" rel="noopener noreferrer">
                  Pagar agora
                </a>
              )}
            </Alert>
          )}

          {contrato && (
            <Card>
              <CardBody className="anual-contrato">
                <div>
                  <h3>
                    Plano {contrato.plano_nome} anual
                    <span className={`anual-status anual-status--${contrato.status}`}>
                      {contrato.status === 'ativo' ? 'Ativo' : 'Suspenso'}
                    </span>
                  </h3>
                  <p>
                    {formatDate(contrato.inicio)} a {formatDate(contrato.fim)} ·{' '}
                    {FORMA_ANUAL_LABEL[contrato.forma_pagamento]} · {formatCurrency(contrato.valor_total)}
                  </p>
                  <p>
                    {anual?.proximo
                      ? `Próximo ciclo anual já contratado, até ${formatDate(anual.proximo.fim)}.`
                      : `Depois de ${formatDate(contrato.fim)}, continua no formato mensal, sem fidelidade e sem desconto.`}
                  </p>
                  {contrato.status === 'suspenso' && (
                    <p>
                      {contrato.em_revisao
                        ? 'O pagamento foi estornado ou contestado e o contrato está em revisão. Fale com o suporte.'
                        : 'Há uma parcela vencida. Após 30 dias do vencimento, o contrato é rescindido com multa.'}
                    </p>
                  )}
                </div>
                <div className="anual-contrato__acoes">
                  {contrato.inadimplente_desde && contrato.asaas_invoice_url && (
                    <a className="btn btn--primary btn--md" href={contrato.asaas_invoice_url} target="_blank" rel="noopener noreferrer">
                      Regularizar pagamento
                    </a>
                  )}
                  {!anual?.proximo && (
                    <Button variant="ghost" onClick={() => setCancelando(true)}>
                      Cancelar plano anual
                    </Button>
                  )}
                </div>
              </CardBody>
            </Card>
          )}

          <div className="assinatura-planos-grid">
            {planosList.map((plano) => {
              const selected = planoSelecionado === plano.id
              const atual = status?.plano === plano.id && status.status === 'active'
              const doAnual = precoAnual(plano.valor)
              return (
                <div
                  key={plano.id}
                  className={`assinatura-plano-card${selected ? ' assinatura-plano-card--selected' : ''}${plano.destaque ? ' assinatura-plano-card--destaque' : ''}${atual ? ' assinatura-plano-card--atual' : ''}`}
                >
                  <div className="assinatura-plano-card__badges">
                    {atual && <span className="assinatura-plano-card__badge assinatura-plano-card__badge--atual">Plano atual</span>}
                    {plano.destaque && (
                      <span className="assinatura-plano-card__badge assinatura-plano-card__badge--popular">Popular</span>
                    )}
                  </div>
                  <div className="assinatura-plano-card__head">
                    <h3 className="assinatura-plano-card__nome">{plano.nome}</h3>
                  </div>
                  <div className="plano-formatos" role="group" aria-label={`Formato do plano ${plano.nome}`}>
                    <button
                      type="button"
                      className="plano-formato"
                      aria-pressed={selected && formato === 'mensal'}
                      disabled={!podeTrocarPlano}
                      onClick={() => {
                        setPlanoSelecionado(plano.id)
                        setFormato('mensal')
                      }}
                    >
                      <span className="plano-formato__nome">Mensal</span>
                      <strong>{formatCurrency(plano.valor)}</strong>
                      <small>por mês, sem fidelidade</small>
                    </button>
                    <button
                      type="button"
                      className="plano-formato"
                      aria-pressed={selected && formato === 'anual'}
                      disabled={!podeContratarAnual}
                      onClick={() => {
                        setPlanoSelecionado(plano.id)
                        setFormato('anual')
                      }}
                    >
                      <span className="plano-formato__nome">
                        Anual <em className="selo-desconto">20% OFF</em>
                      </span>
                      <strong>
                        <span className="plano-formato__vezes">12x de</span> {formatCurrency(doAnual.mensal)}
                      </strong>
                      <small>{formatCurrency(doAnual.total)} no total</small>
                    </button>
                  </div>
                  <p className="assinatura-plano-card__desc">{plano.descricao}</p>
                  <ul className="assinatura-plano-card__lista">
                    {plano.recursos.map((item) => (
                      <li key={item}>
                        <Check size={16} strokeWidth={2.5} aria-hidden />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>

          {status?.status === 'trial' && status.trialFim && (
            <p className="assinatura-page__plan-meta assinatura-page__plan-meta--center">
              Teste gratuito até <strong>{formatDate(status.trialFim)}</strong>
              {status.diasRestantes != null && status.diasRestantes >= 0 && (
                <> ({status.diasRestantes} dia{status.diasRestantes === 1 ? '' : 's'} restante{status.diasRestantes === 1 ? '' : 's'})</>
              )}
            </p>
          )}

          {status?.status === 'active' && status.periodoFim && (
            <p className="assinatura-page__plan-meta assinatura-page__plan-meta--center">
              Plano <strong>{status.planoNome}</strong> — próxima renovação em{' '}
              <strong>{formatDate(status.periodoFim)}</strong>
            </p>
          )}

          {error && <Alert variant="error">{error}</Alert>}

          {pendenteAnual && (
            <Card>
              <CardBody className="assinatura-page__qr">
                <p className="assinatura-page__qr-title">
                  {pendenteAnual.pix ? 'Pague o plano anual com PIX' : 'Pague o plano anual no cartão'}
                </p>
                <p className="assinatura-page__qr-value">
                  {pendenteAnual.pix ? 'Valor único: ' : `${pendenteAnual.parcelas}x de `}
                  <strong>
                    {formatCurrency(
                      pendenteAnual.pix ? pendenteAnual.valorTotal : pendenteAnual.valorTotal / pendenteAnual.parcelas
                    )}
                  </strong>
                  {!pendenteAnual.pix && ` (total ${formatCurrency(pendenteAnual.valorTotal)})`}
                </p>
                {pendenteAnual.pix ? (
                  <>
                    <img
                      src={`data:image/png;base64,${pendenteAnual.pix.encodedImage}`}
                      alt="QR Code PIX do plano anual"
                      className="assinatura-page__qr-image"
                    />
                    <Button
                      variant="outline"
                      fullWidth
                      leftIcon={copiadoAnual ? <CheckCircle2 size={18} /> : <Copy size={18} />}
                      onClick={() => void copiarPixAnual()}
                    >
                      {copiadoAnual ? 'Código copiado!' : 'Copiar código PIX'}
                    </Button>
                  </>
                ) : (
                  pendenteAnual.invoiceUrl && (
                    <a className="btn btn--primary btn--md" href={pendenteAnual.invoiceUrl} target="_blank" rel="noopener noreferrer">
                      Informar cartão na página segura do Asaas
                    </a>
                  )
                )}
                <p className="assinatura-page__qr-expiry">
                  Vence em {formatDate(`${pendenteAnual.vencimento}T12:00:00`)}. Os 12 meses são liberados assim que o
                  pagamento for confirmado.
                </p>
              </CardBody>
            </Card>
          )}

          {formato === 'anual' && podeContratarAnual && !pendenteAnual && (
            <Card>
              <CardBody className="anual-pagamento">
                <fieldset>
                  <legend>Como pagar o plano {planoSelecionadoNome} anual?</legend>
                  <label>
                    <input type="radio" name="forma-anual" checked={formaAnual === 'cartao'} onChange={() => setFormaAnual('cartao')} />
                    <span>
                      <strong>Cartão em 12x de {formatCurrency(precoSelecionado.mensal)}</strong>
                      <small>Total de {formatCurrency(precoSelecionado.total)}, sem acréscimo</small>
                    </span>
                  </label>
                  <label>
                    <input type="radio" name="forma-anual" checked={formaAnual === 'pix'} onChange={() => setFormaAnual('pix')} />
                    <span>
                      <strong>Pix à vista: {formatCurrency(precoSelecionado.total)}</strong>
                      <small>Pagamento único para os 12 meses</small>
                    </span>
                  </label>
                </fieldset>
                <p>
                  {anual?.inicioPrevisto
                    ? `Os 12 meses começam em ${formatDate(anual.inicioPrevisto)}, quando termina o período já pago.`
                    : status?.status === 'trial'
                      ? `A cobrança vence no fim do teste grátis, em ${formatDate(status.trialFim)}. Os 12 meses contam da confirmação do pagamento.`
                      : 'Os 12 meses contam da confirmação do pagamento.'}
                </p>
                <Button fullWidth onClick={() => setTermosAbertos(true)}>
                  Ver termos e contratar
                </Button>
              </CardBody>
            </Card>
          )}

          {showQr && (
            <Card>
              <CardBody className="assinatura-page__qr">
                <p className="assinatura-page__qr-title">
                  Escaneie o QR Code ou copie o código PIX
                </p>
                {pixValor != null && (
                  <p className="assinatura-page__qr-value">
                    Valor do PIX: <strong>{formatCurrency(pixValor)}</strong>
                  </p>
                )}
                <img
                  src={`data:image/png;base64,${pix.encodedImage}`}
                  alt="QR Code PIX"
                  className="assinatura-page__qr-image"
                />
                <Button
                  variant="outline"
                  fullWidth
                  leftIcon={copied ? <CheckCircle2 size={18} /> : <Copy size={18} />}
                  onClick={() => void handleCopy()}
                >
                  {copied ? 'Código copiado!' : 'Copiar código PIX'}
                </Button>
                {pix.expirationDate && (
                  <p className="assinatura-page__qr-expiry">
                    Válido até {formatDate(pix.expirationDate)}
                  </p>
                )}
              </CardBody>
            </Card>
          )}

          <div className="assinatura-page__actions">
            {podeGerarPix && formato === 'mensal' && (
              <Button
                fullWidth
                leftIcon={<RefreshCw size={18} />}
                onClick={() => void loadCheckout()}
                disabled={busy}
              >
                {busy ? 'Gerando PIX...' : `Gerar PIX — ${formatCurrency(valor)}`}
              </Button>
            )}

            <Button
              variant="secondary"
              fullWidth
              leftIcon={<RefreshCw size={18} className={polling ? 'spin' : undefined} />}
              onClick={() => void handleRefresh()}
            >
              Atualizar status
            </Button>
          </div>

          <Card>
            <CardHeader className="assinatura-page__history-header">
              <Receipt size={18} strokeWidth={1.75} />
              <span>Histórico de pagamentos</span>
            </CardHeader>
            <CardBody className="assinatura-page__history-body">
              {loadingPagamentos ? (
                <p className="assinatura-page__history-empty">Carregando pagamentos...</p>
              ) : pagamentos.length === 0 ? (
                <p className="assinatura-page__history-empty">
                  Nenhum pagamento registrado ainda.
                </p>
              ) : (
                <div className="table-responsive">
                  <table className="table table--compact assinatura-page__table">
                    <thead>
                      <tr>
                        <th>Data</th>
                        <th>Valor</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagamentos.map((p) => (
                        <tr key={p.id}>
                          <td>{formatDateTime(p.pago_em ?? p.created_at)}</td>
                          <td>{formatCurrency(p.valor)}</td>
                          <td>
                            <span className={paymentStatusClass(p.status)}>
                              {formatPaymentStatus(p.status)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          {termosAbertos && (
            <ContratarAnualDialog
              empresaId={empresaId}
              planoId={planoSelecionado}
              forma={formaAnual}
              onClose={() => setTermosAbertos(false)}
              onContratado={aoContratar}
            />
          )}
          {cancelando && (
            <CancelarAnualDialog
              empresaId={empresaId}
              onClose={() => setCancelando(false)}
              onCancelado={() => void handleRefresh()}
            />
          )}

          <p className="assinatura-page__footer">
            Pagamento processado com segurança via Asaas. Após a confirmação, o acesso é liberado automaticamente.
          </p>
        </div>
      </div>
    </Layout>
  )
}
