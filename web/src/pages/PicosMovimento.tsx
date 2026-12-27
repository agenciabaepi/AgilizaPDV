import { lerNumero, limparNumero, textoNumero } from '../lib/numero-br'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Calendar, Clock, DollarSign, Info, Receipt, RefreshCw, Target, TrendingUp } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Layout } from '../components/Layout'
import { DashboardKpiCard } from '../components/dashboard/DashboardKpiCard'
import { Button, Card, CardBody, CardHeader } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { useSyncDataRefresh } from '../hooks/useSyncDataRefresh'
import { formatCurrency } from '../lib/dashboard-utils'
import {
  analisarPicos,
  DIAS_SEMANA_CURTO,
  formatarDataCurta,
  intervaloDoPeriodo,
  hojeNaLoja,
  limitesIso,
  PERIODOS_PICOS,
  type PeriodoPicos,
  type VendaPico,
} from '../lib/picos-analise'

const COR = {
  escuro: '#1e3a8a',
  forte: '#1d4ed8',
  medio: '#3b82f6',
  claro: '#93c5fd',
  destaque: '#ea8a3a',
  apagado: '#cbd5e1',
  texto: '#717171',
}

const fmtEixo = (v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : `R$ ${v}`)
const AXIS_TICK = { fontSize: 11, fill: COR.texto }

function metaKey(empresaId: string) {
  return `agiliza:picos:meta:${empresaId}`
}

function Dica({ active, payload, label, children }: { active?: boolean; payload?: readonly unknown[]; label?: string; children: (p: any) => React.ReactNode }) {
  if (!active || !payload?.length) return null
  const item = (payload[0] as { payload: unknown }).payload
  return (
    <div className="dashboard-chart-tooltip">
      <div className="dashboard-chart-tooltip__label">{label}</div>
      {children(item)}
    </div>
  )
}

export function PicosMovimento() {
  const { session } = useAuth()
  const syncRefreshKey = useSyncDataRefresh()
  const empresaId = session?.empresa_id ?? ''

  const [periodo, setPeriodo] = useState<PeriodoPicos>('15d')
  const [custom, setCustom] = useState(() => {
    const h = hojeNaLoja()
    return { inicio: `${h.slice(0, 8)}01`, fim: h }
  })
  const [vendas, setVendas] = useState<VendaPico[]>([])
  const [metaEmpresa, setMetaEmpresa] = useState<number | null>(null)
  const [metaTexto, setMetaTexto] = useState<string | null>(null) // null = usa a da empresa
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const intervalo = useMemo(() => intervaloDoPeriodo(periodo, custom), [periodo, custom])

  useEffect(() => {
    if (!empresaId) return
    try {
      setMetaTexto(localStorage.getItem(metaKey(empresaId)))
    } catch {
      setMetaTexto(null)
    }
  }, [empresaId])

  const load = useCallback(() => {
    const api = window.electronAPI
    if (!empresaId || !api) return
    setLoading(true)
    setError(null)
    const { dataInicio, dataFim } = limitesIso(intervalo.inicio, intervalo.fim)
    Promise.all([
      api.vendas.list(empresaId, { dataInicio, dataFim, limit: 50_000 }),
      api.empresas?.getMetasVendas?.(empresaId).catch(() => null) ?? Promise.resolve(null),
    ])
      .then(([vs, metas]) => {
        setVendas(vs.map((v) => ({ created_at: v.created_at, total: Number(v.total) || 0, status: v.status })))
        setMetaEmpresa(metas?.diaria ?? null)
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Erro ao carregar as vendas.')
        setVendas([])
      })
      .finally(() => setLoading(false))
  }, [empresaId, intervalo.inicio, intervalo.fim, syncRefreshKey])

  useEffect(() => {
    load()
  }, [load])

  const metaDiaria = useMemo(() => {
    if (metaTexto != null) {
      const n = lerNumero(metaTexto)
      return n != null && n > 0 ? n : null
    }
    return metaEmpresa
  }, [metaTexto, metaEmpresa])

  const analise = useMemo(() => analisarPicos(vendas, intervalo, metaDiaria), [vendas, intervalo, metaDiaria])

  function editarMeta(v: string) {
    setMetaTexto(v)
    try {
      localStorage.setItem(metaKey(empresaId), v)
    } catch {
      /* sem armazenamento: vale só nesta sessão */
    }
  }

  const semDados = !loading && analise.totalVendas === 0

  const dadosDias = analise.dias.map((d) => ({ ...d, nome: d.label }))
  const corDia = (d: { total: number; bateuMeta: boolean | null }) =>
    d.bateuMeta == null ? COR.forte : d.bateuMeta ? COR.forte : COR.apagado

  return (
    <Layout>
      <div className="dashboard-page picos-page">
        <header className="dashboard-header">
          <div>
            <h1 className="dashboard-header__title">Horários de pico</h1>
            <p className="dashboard-header__subtitle">
              {formatarDataCurta(intervalo.inicio)} a {formatarDataCurta(intervalo.fim)}/{intervalo.fim.slice(0, 4)} — quando a loja mais vende, calculado com as vendas concluídas
            </p>
          </div>
          <div className="dashboard-header__actions">
            <div className="dashboard-periodos">
              <Calendar size={18} />
              {PERIODOS_PICOS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`btn btn--secondary btn--sm ${periodo === p.id ? 'dashboard-periodo-ativo' : ''}`}
                  onClick={() => setPeriodo(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
              <RefreshCw size={16} className={loading ? 'dashboard-spin' : ''} />
              Atualizar
            </Button>
          </div>
        </header>

        {periodo === 'custom' && (
          <div className="picos-custom">
            <label>
              De
              <input type="date" value={custom.inicio} max={custom.fim} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, inicio: e.target.value }))} />
            </label>
            <label>
              até
              <input type="date" value={custom.fim} min={custom.inicio} max={hojeNaLoja()} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, fim: e.target.value }))} />
            </label>
          </div>
        )}

        {error && (
          <div className="dashboard-alert dashboard-alert--error">
            <AlertTriangle size={18} />
            {error}
          </div>
        )}

        <section className="dashboard-kpis dashboard-kpis--compact">
          <DashboardKpiCard label="Receita" value={loading ? '—' : formatCurrency(analise.receita)} hint="Vendas concluídas" icon={<DollarSign size={22} strokeWidth={1.8} />} variant="success" />
          <DashboardKpiCard label="Vendas" value={loading ? '—' : String(analise.totalVendas)} hint="Canceladas não contam" icon={<Receipt size={22} strokeWidth={1.8} />} variant="primary" />
          <DashboardKpiCard label="Ticket médio" value={loading ? '—' : formatCurrency(analise.ticketMedio)} icon={<TrendingUp size={22} strokeWidth={1.8} />} variant="info" />
          <DashboardKpiCard label="Dias com venda" value={loading ? '—' : String(analise.diasComVenda)} hint={`de ${analise.diasNoPeriodo} no período`} icon={<Clock size={22} strokeWidth={1.8} />} variant="neutral" />
        </section>

        {analise.poucaAmostra && !loading && (
          <div className="picos-aviso">
            <Info size={16} />
            Poucos dias de dados ({analise.diasComVenda}): use como noção, não como regra fixa.
          </div>
        )}

        {semDados ? (
          <Card className="dashboard-chart-card">
            <CardBody>
              <div className="dashboard-chart-empty">Nenhuma venda concluída no período selecionado.</div>
            </CardBody>
          </Card>
        ) : (
          <div className="picos-grid">
            <Card className="dashboard-chart-card picos-card">
              <CardHeader>
                <h3 className="dashboard-chart-title">{analise.tituloHoras}</h3>
              </CardHeader>
              <CardBody>
                {analise.insightHoras && <div className="picos-faixa picos-faixa--azul">{analise.insightHoras}</div>}
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={analise.horas} margin={{ top: 24, right: 4, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" vertical={false} />
                    <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={fmtEixo} width={64} />
                    <Tooltip
                      cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                      content={({ active, payload, label }) => (
                        <Dica active={active} payload={payload} label={String(label)}>
                          {(p) => (
                            <>
                              <div className="dashboard-chart-tooltip__row"><span>Faturamento</span><strong>{formatCurrency(p.total)}</strong></div>
                              <div className="dashboard-chart-tooltip__row"><span>Vendas</span><strong>{p.vendas}</strong></div>
                              <div className="dashboard-chart-tooltip__row"><span>Ticket médio</span><strong>{formatCurrency(p.ticket)}</strong></div>
                            </>
                          )}
                        </Dica>
                      )}
                    />
                    <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={48}>
                      {analise.horas.map((h) => (
                        <Cell key={h.hora} fill={h.nivel === 'pico' ? COR.escuro : h.nivel === 'alto' ? COR.forte : COR.claro} />
                      ))}
                      <LabelList dataKey="vendas" position="top" fontSize={11} fill={COR.texto} formatter={(v: unknown) => `${v}`} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                <p className="picos-legenda">Número acima de cada barra = quantidade de vendas na hora.</p>
              </CardBody>
            </Card>

            <Card className="dashboard-chart-card picos-card">
              <CardHeader>
                <h3 className="dashboard-chart-title">Dia da semana — faturamento por hora de loja aberta (R$/h)</h3>
              </CardHeader>
              <CardBody>
                {analise.insightSemana && <div className="picos-faixa picos-faixa--laranja">{analise.insightSemana}</div>}
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={analise.semana.filter((s) => s.aberto)} margin={{ top: 24, right: 4, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" vertical={false} />
                    <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={fmtEixo} width={64} />
                    <Tooltip
                      cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                      content={({ active, payload, label }) => (
                        <Dica active={active} payload={payload} label={String(label)}>
                          {(p) => (
                            <>
                              <div className="dashboard-chart-tooltip__row"><span>Por hora aberta</span><strong>{formatCurrency(p.porHoraAberta)}</strong></div>
                              <div className="dashboard-chart-tooltip__row"><span>Total no período</span><strong>{formatCurrency(p.total)}</strong></div>
                              <div className="dashboard-chart-tooltip__row"><span>Dias contados</span><strong>{p.diasAbertos}</strong></div>
                            </>
                          )}
                        </Dica>
                      )}
                    />
                    <Bar dataKey="porHoraAberta" radius={[4, 4, 0, 0]} maxBarSize={64}>
                      {analise.semana.filter((s) => s.aberto).map((s) => (
                        <Cell key={s.dia} fill={s.melhor ? COR.destaque : COR.forte} />
                      ))}
                      <LabelList dataKey="porHoraAberta" position="top" fontSize={11} fill="#333" formatter={(v: unknown) => `${Math.round(Number(v))}`} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                {analise.diasFechados.length > 0 && (
                  <p className="picos-legenda">
                    Sem vendas em: {analise.diasFechados.map((d) => DIAS_SEMANA_CURTO[d]).join(', ')} (tratados como loja fechada).
                  </p>
                )}
              </CardBody>
            </Card>

            <Card className="dashboard-chart-card picos-card picos-card--wide">
              <CardHeader>
                <div className="picos-header-linha">
                  <h3 className="dashboard-chart-title">{analise.tituloDias}</h3>
                  <label className="picos-meta">
                    <Target size={14} />
                    Meta diária
                    <span className="picos-meta__campo">
                      R$
                      <input
                        inputMode="decimal"
                        placeholder={metaEmpresa ? String(metaEmpresa) : 'opcional'}
                        value={metaTexto ?? (metaEmpresa ? textoNumero(metaEmpresa, 2, false) : '')}
                        onChange={(e) => editarMeta(limparNumero(e.target.value))}
                      />
                    </span>
                  </label>
                </div>
              </CardHeader>
              <CardBody>
                {analise.insightDias && <div className="picos-faixa picos-faixa--azul">{analise.insightDias}</div>}
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={dadosDias} margin={{ top: 24, right: 4, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" vertical={false} />
                    <XAxis dataKey="nome" tick={AXIS_TICK} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={4} />
                    <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={fmtEixo} width={64} />
                    <Tooltip
                      cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                      content={({ active, payload }) => (
                        <Dica active={active} payload={payload} label={payload?.length ? formatarDataCurta((payload[0].payload as { data: string }).data) : ''}>
                          {(p) => (
                            <>
                              <div className="dashboard-chart-tooltip__row"><span>Faturamento</span><strong>{formatCurrency(p.total)}</strong></div>
                              <div className="dashboard-chart-tooltip__row"><span>Vendas</span><strong>{p.vendas}</strong></div>
                              {p.bateuMeta != null && <div className="dashboard-chart-tooltip__row"><span>Meta</span><strong>{p.bateuMeta ? 'batida' : 'não batida'}</strong></div>}
                            </>
                          )}
                        </Dica>
                      )}
                    />
                    <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={40}>
                      {dadosDias.map((d) => (
                        <Cell key={d.data} fill={corDia(d)} />
                      ))}
                      {dadosDias.length <= 16 && (
                        <LabelList dataKey="total" position="top" fontSize={11} fill="#333" formatter={(v: unknown) => (Number(v) > 0 ? Math.round(Number(v)).toLocaleString('pt-BR') : '')} />
                      )}
                    </Bar>
                    {metaDiaria && (
                      <ReferenceLine
                        y={metaDiaria}
                        stroke={COR.destaque}
                        strokeDasharray="6 4"
                        strokeWidth={2}
                        label={{ value: `meta ${formatCurrency(metaDiaria)}`, position: 'insideTopRight', dy: -8, fill: COR.destaque, fontSize: 12, fontWeight: 700 }}
                      />
                    )}
                  </BarChart>
                </ResponsiveContainer>
                {analise.diasFechados.length > 0 && (
                  <p className="picos-legenda">
                    {analise.diasFechados.map((d) => DIAS_SEMANA_CURTO[d]).join(', ')} sem vendas: não aparecem no gráfico.
                  </p>
                )}
                {!metaDiaria && <p className="picos-legenda">Informe uma meta diária acima para ver a linha de meta e quantos dias ela foi batida.</p>}
              </CardBody>
            </Card>
          </div>
        )}

        <p className="picos-rodape">Fonte: vendas concluídas do sistema. {analise.avisos.join(' ')}</p>
      </div>
    </Layout>
  )
}
