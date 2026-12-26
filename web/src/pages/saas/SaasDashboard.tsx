import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, CalendarClock, CreditCard, RefreshCw, TrendingUp, Wallet } from 'lucide-react'
import { LayoutSaas } from '../../components/LayoutSaas'
import { BotaoWhatsApp } from '../../components/saas/BotaoWhatsApp'
import { SeloSituacao } from '../../components/saas/SeloSituacao'
import { Alert, Button, Card, CardBody, CardHeader, Input, PageTitle, Select } from '../../components/ui'
import {
  fetchSaasPainel,
  PLANO_LABELS,
  type SaasAlerta,
  type SaasEmpresaPainel,
  type SaasFinanceiro,
  type SaasTotais,
} from '../../lib/saas-api'
import {
  brl,
  data,
  dataHora,
  diasRestantes,
  empresaCombina,
  haQuanto,
  MOTIVO_LABEL,
  numero,
  origemAtividade,
  SITUACAO_LABEL,
  telefoneBr,
  textoAlerta,
} from '../../lib/saas-formato'
import { formatCNPJ } from '../../lib/validators'

const VISIVEIS = 5
const linkEmpresa = (id: string) => `/saas/empresa/${id}`

type Painel = {
  empresas: SaasEmpresaPainel[]
  totais: SaasTotais
  financeiro: SaasFinanceiro
  alertas: SaasAlerta[]
  migracaoPendente: boolean
}

const TIPOS_ALERTA: { tipo: SaasAlerta['tipo']; titulo: string; icone: ReactNode }[] = [
  { tipo: 'pagamento', titulo: 'Pagamento pendente ou com falha', icone: <CreditCard size={16} /> },
  { tipo: 'trial', titulo: 'Trial vencendo em até 2 dias', icone: <CalendarClock size={16} /> },
  { tipo: 'sem_acesso', titulo: 'Ativa sem acessar há 7 dias ou mais', icone: <AlertTriangle size={16} /> },
]

/** Lista curta com "ver todos": os blocos do topo não podem empurrar a tabela para longe. */
function ListaCurta<T>({ itens, vazio, children }: { itens: T[]; vazio: string; children: (item: T) => ReactNode }) {
  const [tudo, setTudo] = useState(false)
  if (!itens.length) return <p className="saas-vazio">{vazio}</p>
  return (
    <>
      <ul className="saas-lista">{(tudo ? itens : itens.slice(0, VISIVEIS)).map(children)}</ul>
      {itens.length > VISIVEIS && (
        <button type="button" className="saas-ver-todos" onClick={() => setTudo((v) => !v)}>
          {tudo ? 'Mostrar menos' : `Ver todos (${itens.length})`}
        </button>
      )}
    </>
  )
}

function CardNumero({ icone, titulo, valor, children, destaque }: {
  icone: ReactNode
  titulo: string
  valor: string
  children?: ReactNode
  destaque?: boolean
}) {
  return (
    <div className={`saas-numero${destaque ? ' saas-numero--alerta' : ''}`}>
      <span className="saas-numero__titulo">{icone}{titulo}</span>
      <strong className="saas-numero__valor">{valor}</strong>
      {children && <span className="saas-numero__nota">{children}</span>}
    </div>
  )
}

function Financeiro({ painel }: { painel: Painel }) {
  const f = painel.financeiro
  const trials = painel.empresas
    .filter((e) => e.situacao === 'trial')
    .sort((a, b) => Date.parse(a.trial_fim ?? '') - Date.parse(b.trial_fim ?? ''))
  const clientes = f.pendencias.filter((p) => p.motivo !== 'trial')
  const [ano, mes] = f.mes.split('-').map(Number)
  const nomeMes = new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long' })

  return (
    <section aria-label="Financeiro do SaaS">
      <div className="saas-numeros">
        <CardNumero icone={<TrendingUp size={16} />} titulo="MRR" valor={brl(f.mrr)}>
          {f.assinaturasNoMrr === 1 ? '1 assinatura ativa' : `${f.assinaturasNoMrr} assinaturas ativas`}
          {f.anuaisNoMrr > 0 && `, ${f.anuaisNoMrr} no anual`}
          {f.ativasSemPagamento > 0 && (
            <em>{f.ativasSemPagamento} sem pagamento registrado ({brl(f.mrrSemPagamento)})</em>
          )}
        </CardNumero>
        <CardNumero icone={<Wallet size={16} />} titulo={`Recebido em ${nomeMes}`} valor={brl(f.recebidoMes)}>
          {f.pagamentosMes === 1 ? '1 pagamento' : `${f.pagamentosMes} pagamentos`}
        </CardNumero>
        <CardNumero icone={<CalendarClock size={16} />} titulo="Trials ativos" valor={numero(trials.length)}>
          {trials[0] && `Próximo termina ${diasRestantes(trials[0].trial_dias)}`}
        </CardNumero>
        <CardNumero icone={<AlertTriangle size={16} />} titulo="Inadimplentes" valor={numero(clientes.length)} destaque={clientes.length > 0}>
          {clientes.length > 0 && `${brl(clientes.reduce((s, p) => s + p.valor, 0))} por mês`}
        </CardNumero>
      </div>

      <div className="saas-blocos">
        <Card className="page-card saas-bloco">
          <CardHeader>Inadimplentes e pendentes</CardHeader>
          <CardBody>
            <ListaCurta itens={f.pendencias} vazio="Nenhuma empresa pendente.">
              {(p) => (
                <li key={p.empresa_id} className={p.motivo === 'trial' ? '' : 'saas-lista__atraso'}>
                  <div>
                    <Link to={linkEmpresa(p.empresa_id)}>{p.nome}</Link>
                    <small>{MOTIVO_LABEL[p.motivo]}{p.detalhe && ` (${p.detalhe})`}</small>
                  </div>
                  <div className="saas-lista__direita">
                    <strong>{brl(p.valor)}</strong>
                    <small>{p.desde ? `desde ${data(p.desde)}` : '—'}</small>
                  </div>
                </li>
              )}
            </ListaCurta>
          </CardBody>
        </Card>
        <Card className="page-card saas-bloco">
          <CardHeader>Trials ativos</CardHeader>
          <CardBody>
            <ListaCurta itens={trials} vazio="Nenhum trial ativo.">
              {(e) => (
                <li key={e.empresa_id}>
                  <div>
                    <Link to={linkEmpresa(e.empresa_id)}>{e.nome}</Link>
                    <small>{e.responsavel_nome ?? 'Sem responsável'}</small>
                  </div>
                  <div className="saas-lista__direita">
                    <strong>{data(e.trial_fim)}</strong>
                    <small>termina {diasRestantes(e.trial_dias)}</small>
                  </div>
                </li>
              )}
            </ListaCurta>
          </CardBody>
        </Card>
      </div>
    </section>
  )
}

function Alertas({ alertas }: { alertas: SaasAlerta[] }) {
  return (
    <Card className="page-card saas-alertas">
      <CardHeader>Alertas{alertas.length > 0 && ` (${alertas.length})`}</CardHeader>
      <CardBody>
        {alertas.length === 0 ? (
          <p className="saas-vazio">Nenhum alerta agora.</p>
        ) : (
          <div className="saas-alertas__grupos">
            {TIPOS_ALERTA.map(({ tipo, titulo, icone }) => {
              const itens = alertas.filter((a) => a.tipo === tipo)
              return (
                <section key={tipo} className={`saas-alertas__grupo saas-alertas__grupo--${tipo}`}>
                  <h3>{icone}{titulo}</h3>
                  <ListaCurta itens={itens} vazio="Nenhuma empresa.">
                    {(a) => (
                      <li key={a.empresa_id}>
                        <div>
                          <Link to={linkEmpresa(a.empresa_id)}>{a.nome}</Link>
                          <small>{textoAlerta(a)}</small>
                        </div>
                        <BotaoWhatsApp telefone={a.telefone} nome={a.nome} />
                      </li>
                    )}
                  </ListaCurta>
                </section>
              )
            })}
          </div>
        )}
      </CardBody>
    </Card>
  )
}

function LinhaEmpresa({ e }: { e: SaasEmpresaPainel }) {
  const navigate = useNavigate()
  const abrir = (ev: React.MouseEvent) => {
    if ((ev.target as HTMLElement).closest('a, button') || window.getSelection()?.toString()) return
    navigate(linkEmpresa(e.empresa_id))
  }
  return (
    <tr onClick={abrir}>
      <td data-rotulo="Empresa" className="saas-tabela__empresa">
        <Link to={linkEmpresa(e.empresa_id)}>{e.nome}</Link>
        {e.cnpj && <small>{formatCNPJ(e.cnpj)}</small>}
        {e.codigo_acesso != null && <small>Código {e.codigo_acesso}</small>}
      </td>
      <td data-rotulo="Responsável">
        <div className="saas-contato">
          <div>
            {e.responsavel_nome ?? '—'}
            {e.responsavel_email && <small>{e.responsavel_email}</small>}
            {e.responsavel_telefone ? <small>{telefoneBr(e.responsavel_telefone)}</small> : <small>Sem telefone</small>}
          </div>
          <BotaoWhatsApp telefone={e.responsavel_telefone} nome={e.nome} />
        </div>
      </td>
      <td data-rotulo="Assinatura">
        <SeloSituacao situacao={e.situacao} />
        {e.plano && <small>{PLANO_LABELS[e.plano] ?? e.plano}{e.formato === 'anual' && ' anual'}</small>}
      </td>
      <td data-rotulo="Fim do trial" className={e.situacao === 'trial' ? '' : 'saas-tabela__vazio'}>
        {e.situacao === 'trial' ? <>{data(e.trial_fim)}<small>{diasRestantes(e.trial_dias)}</small></> : '—'}
      </td>
      <td data-rotulo="Vencimento" className={e.periodo_fim ? '' : 'saas-tabela__vazio'}>
        {data(e.periodo_fim)}
        {e.vence_dias != null && <small>{diasRestantes(e.vence_dias)}</small>}
      </td>
      <td data-rotulo="Último acesso">
        {e.ultima_atividade_em ? (
          <span title={dataHora(e.ultima_atividade_em)}>
            {haQuanto(e.ultima_atividade_em)}
            <small>{origemAtividade(e)}</small>
          </span>
        ) : 'Sem registro'}
      </td>
      <td data-rotulo="Uso" className="saas-tabela__uso">
        <div>
          <span>Produtos: {numero(e.produtos_count)}</span>
          <span>Vendas: {numero(e.vendas_count)}</span>
          <span>NFC-e: {numero(e.nfce_autorizadas_count)}</span>
          <span>NF-e: {numero(e.nfe_autorizadas_count)}</span>
          <span>Registros: {numero(e.registros_estimados_count)}</span>
        </div>
      </td>
      <td data-rotulo="Cadastro">{data(e.empresa_created_at)}</td>
    </tr>
  )
}

export function SaasDashboard() {
  const [painel, setPainel] = useState<Painel | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [situacao, setSituacao] = useState('')
  const [plano, setPlano] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetchSaasPainel().catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : undefined } as const))
    if (res.ok && 'empresas' in res && res.empresas && res.totais && res.financeiro) {
      setPainel({
        empresas: res.empresas,
        totais: res.totais,
        financeiro: res.financeiro,
        alertas: res.alertas ?? [],
        migracaoPendente: !!res.migracaoPendente,
      })
      setError(null)
    } else {
      setError(res.error ?? 'Falha ao carregar o painel.')
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const lista = useMemo(
    () =>
      (painel?.empresas ?? []).filter(
        (e) => (!situacao || e.situacao === situacao) && (!plano || e.plano === plano) && empresaCombina(e, busca)
      ),
    [painel, busca, situacao, plano]
  )
  const t = painel?.totais

  return (
    <LayoutSaas>
      <div className="saas-topo">
        <PageTitle title="Gestão SaaS" subtitle="Financeiro, alertas e empresas cadastradas." />
        <Button type="button" variant="secondary" leftIcon={<RefreshCw size={16} />} onClick={() => void load()} disabled={loading}>
          {loading ? 'Atualizando…' : 'Atualizar'}
        </Button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {painel?.migracaoPendente && (
        <Alert variant="warning" title="Falta rodar uma migração" style={{ marginBottom: 16 }}>
          Execute web/sql/supabase-saas-painel.sql no Supabase para ver o último acesso e o histórico das assinaturas.
        </Alert>
      )}
      {!painel && loading && <p className="saas-vazio">Carregando painel…</p>}

      {painel && t && (
        <>
          <Financeiro painel={painel} />
          <Alertas alertas={painel.alertas} />

          <Card className="page-card">
            <CardHeader>Empresas</CardHeader>
            <CardBody>
              <dl className="saas-totais">
                {[
                  ['Empresas', t.empresas],
                  ['Ativas', t.active],
                  ['Trial', t.trial],
                  ['Pendentes', t.pending],
                  ['Produtos', t.produtos],
                  ['NFC-e emitidas', t.nfce],
                  ['NF-e emitidas', t.nfe],
                  ['Registros', t.registros],
                ].map(([rotulo, valor]) => (
                  <div key={rotulo}>
                    <dt>{rotulo}</dt>
                    <dd>{numero(Number(valor))}</dd>
                  </div>
                ))}
              </dl>

              <div className="saas-filtros">
                <div className="saas-filtros__busca">
                  <Input
                    label="Buscar"
                    type="search"
                    placeholder="Nome, CNPJ, e-mail ou telefone"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                  />
                </div>
                <Select
                  label="Status"
                  value={situacao}
                  onChange={(e) => setSituacao(e.target.value)}
                  options={[{ value: '', label: 'Todos' }, ...Object.entries(SITUACAO_LABEL).map(([value, label]) => ({ value, label }))]}
                />
                <Select
                  label="Plano"
                  value={plano}
                  onChange={(e) => setPlano(e.target.value)}
                  options={[{ value: '', label: 'Todos' }, ...Object.entries(PLANO_LABELS).map(([value, label]) => ({ value, label }))]}
                />
              </div>
              <p className="saas-contagem" aria-live="polite">
                {lista.length === painel.empresas.length
                  ? `${numero(lista.length)} empresas, da mais nova para a mais antiga`
                  : `${numero(lista.length)} de ${numero(painel.empresas.length)} empresas`}
              </p>

              {lista.length === 0 ? (
                <Alert variant="info">Nenhuma empresa com esses filtros.</Alert>
              ) : (
                <div className="saas-tabela-rolagem">
                  <table className="saas-tabela">
                    <thead>
                      <tr>
                        <th>Empresa</th>
                        <th>Responsável</th>
                        <th>Assinatura</th>
                        <th>Fim do trial</th>
                        <th>Vencimento</th>
                        <th>Último acesso</th>
                        <th>Uso</th>
                        <th>Cadastro</th>
                      </tr>
                    </thead>
                    <tbody>{lista.map((e) => <LinhaEmpresa key={e.empresa_id} e={e} />)}</tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </LayoutSaas>
  )
}
