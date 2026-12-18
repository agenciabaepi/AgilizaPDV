import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Download, Eye, EyeOff, FileDown, FileText, Lock, LogOut, Receipt, Search, ShieldCheck, Wallet } from 'lucide-react'
import logo from '../assets/logo.svg'
import './ContadorApp.css'
import { Alert } from '../components/ui/Alert'
import {
  baixarUm, baixarZip, entrarContador, lerSessaoContador, listarXmls, sairContador,
  type ListaXml, type SessaoContador,
} from '../lib/contador-api'

const nomeMes = (m: string) => {
  const [a, n] = m.split('-').map(Number)
  const t = new Date(a, n - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dataBr = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

/** Portal do contador (/contador): login próprio, resumo do mês e download dos XMLs. Nada além disso. */
export function ContadorApp() {
  const [sessao, setSessao] = useState<SessaoContador | null>(() => lerSessaoContador())
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [busy, setBusy] = useState(false)
  const [verSenha, setVerSenha] = useState(false)
  const [mes, setMes] = useState<string | undefined>()
  const [lista, setLista] = useState<ListaXml | null>(null)
  const [progresso, setProgresso] = useState<string | null>(null)
  const [tipo, setTipo] = useState<'todos' | 'NFC-e' | 'NF-e'>('todos')
  const [busca, setBusca] = useState('')

  const sair = () => {
    sairContador()
    setSessao(null)
    setLista(null)
  }

  useEffect(() => {
    if (!sessao) return
    let vivo = true
    setLista(null)
    setErro('')
    listarXmls(sessao.token, mes).then(
      (l) => vivo && setLista(l),
      (e) => {
        if (!vivo) return
        const msg = e instanceof Error ? e.message : 'Erro ao carregar.'
        if (/Sessão expirada|Acesso desativado/.test(msg)) sair()
        setErro(msg)
      }
    )
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessao, mes])

  const resumo = useMemo(() => {
    const a = lista?.arquivos ?? []
    const soma = (t: string) => a.filter((x) => x.tipo === t).reduce((s, x) => s + (x.valor ?? 0), 0)
    return {
      nfce: a.filter((x) => x.tipo === 'NFC-e').length,
      nfe: a.filter((x) => x.tipo === 'NF-e').length,
      valor: soma('NFC-e') + soma('NF-e'),
    }
  }, [lista])

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return (lista?.arquivos ?? []).filter(
      (a) => (tipo === 'todos' || a.tipo === tipo) && (!q || a.chave.toLowerCase().includes(q) || String(a.numero ?? '').includes(q))
    )
  }, [lista, tipo, busca])

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setErro('')
    try {
      setSessao(await entrarContador(email.trim(), senha))
      setSenha('')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao entrar.')
    } finally {
      setBusy(false)
    }
  }

  async function baixar() {
    if (!lista) return
    setErro('')
    setProgresso('Preparando...')
    try {
      const alvo = { ...lista, arquivos: filtrados }
      const n = await baixarZip(alvo, (f, t) => setProgresso(`Baixando ${f} de ${t}...`))
      if (n < filtrados.length) setErro(`Foram baixados ${n} de ${filtrados.length} XMLs. Tente novamente para completar.`)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao baixar.')
    } finally {
      setProgresso(null)
    }
  }

  if (!sessao) {
    return (
      <div className="ctl-page">
        <aside className="ctl-brand">
          <img src={logo} alt="Agiliza" className="ctl-logo" />
          <div className="ctl-brand-body">
            <h1>As notas fiscais do mês, num só lugar.</h1>
            <p>Portal exclusivo para o contador baixar os XMLs de NFC-e e NF-e da loja, sem precisar pedir arquivos.</p>
            <ul>
              <li><span><FileDown size={18} /></span>Todos os XMLs do mês em um único ZIP</li>
              <li><span><CalendarDays size={18} /></span>Mês atual e mês anterior sempre à mão</li>
              <li><span><ShieldCheck size={18} /></span>Acesso seguro: só enxerga os XMLs, mais nada</li>
            </ul>
          </div>
          <small>© Agiliza PDV</small>
        </aside>
        <main className="ctl-form-side">
          <form className="ctl-card" onSubmit={entrar}>
            <img src={logo} alt="Agiliza" className="ctl-logo-m" />
            <div className="ctl-lock"><Lock size={20} /></div>
            <h2>Acesso do contador</h2>
            <p>Entre com o e-mail e a senha que a loja criou para você.</p>
            <label className="ctl-field">
              <span>E-mail</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" placeholder="voce@escritorio.com.br" required autoFocus />
            </label>
            <label className="ctl-field">
              <span>Senha</span>
              <div className="ctl-pass">
                <input type={verSenha ? 'text' : 'password'} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" placeholder="Sua senha" required />
                <button type="button" onClick={() => setVerSenha((v) => !v)} aria-label={verSenha ? 'Ocultar senha' : 'Mostrar senha'}>
                  {verSenha ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>
            {erro && <Alert variant="error">{erro}</Alert>}
            <button type="submit" className="ct-btn ctl-submit" disabled={busy || !email || !senha}>{busy ? 'Entrando...' : 'Entrar'}</button>
            <div className="ctl-foot"><ShieldCheck size={14} /> Conexão protegida. Esqueceu a senha? Peça uma nova à loja.</div>
          </form>
        </main>
      </div>
    )
  }

  const qtd = lista?.arquivos.length ?? 0
  const filtroAtivo = tipo !== 'todos' || !!busca.trim()
  const mesAtual = lista?.mes ?? mes
  return (
    <div className="ct-page">
      <header className="ct-header">
        <div className="ct-header-in">
          <img src={logo} alt="Agiliza" className="ct-logo" />
          <div className="ct-user">
            <div className="ct-user-txt">
              <strong>{sessao.nome}</strong>
              <span>{sessao.empresa || 'Loja'}</span>
            </div>
            <button className="ct-btn ct-btn--ghost" onClick={sair}><LogOut size={15} /> Sair</button>
          </div>
        </div>
      </header>

      <main className="ct-main">
        <div className="ct-title-row">
          <div>
            <h1 className="ct-title">XMLs das notas fiscais</h1>
            <p className="ct-sub">{sessao.empresa || 'Loja'}{mesAtual ? ` · ${nomeMes(mesAtual)}` : ''}</p>
          </div>
          <div className="ct-seg" role="group" aria-label="Mês">
            {(lista?.mesesDisponiveis ?? []).map((m) => (
              <button key={m} aria-pressed={m === mesAtual} onClick={() => setMes(m)}>{nomeMes(m)}</button>
            ))}
          </div>
        </div>

        {erro && <Alert variant="error">{erro}</Alert>}
        {!lista && !erro && (
          <>
            <div className="ct-stats"><div className="ct-skel" /><div className="ct-skel" /><div className="ct-skel" /></div>
            <div className="ct-skel" style={{ height: 240 }} />
          </>
        )}

        {lista && (
          <>
            <div className="ct-stats">
              <div className="ct-stat">
                <div className="ct-stat-ic" style={{ background: 'var(--pastel-sky)' }}><Receipt size={20} /></div>
                <div><div className="ct-stat-lb">NFC-e autorizadas</div><div className="ct-stat-vl">{resumo.nfce}</div></div>
              </div>
              <div className="ct-stat">
                <div className="ct-stat-ic" style={{ background: 'var(--pastel-lilac)' }}><FileText size={20} /></div>
                <div><div className="ct-stat-lb">NF-e autorizadas</div><div className="ct-stat-vl">{resumo.nfe}</div></div>
              </div>
              <div className="ct-stat">
                <div className="ct-stat-ic" style={{ background: 'var(--pastel-mint)' }}><Wallet size={20} /></div>
                <div><div className="ct-stat-lb">Valor total das notas</div><div className="ct-stat-vl">{brl(resumo.valor)}</div></div>
              </div>
            </div>

            <div className="ct-card">
              <div className="ct-tools">
                <div className="ct-seg" role="group" aria-label="Tipo">
                  {(['todos', 'NFC-e', 'NF-e'] as const).map((t) => (
                    <button key={t} aria-pressed={tipo === t} onClick={() => setTipo(t)}>{t === 'todos' ? 'Todas' : t}</button>
                  ))}
                </div>
                <label className="ct-search">
                  <Search size={15} />
                  <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por número ou chave" />
                </label>
                <button className="ct-btn ct-btn--full" onClick={baixar} disabled={filtrados.length === 0 || !!progresso}>
                  <Download size={16} />
                  {progresso ?? `Baixar ZIP (${filtrados.length})${filtroAtivo ? ' filtrado' : ''}`}
                </button>
              </div>

              {qtd === 0 ? (
                <div className="ct-vazio">Nenhum XML autorizado em {nomeMes(lista.mes)}.</div>
              ) : filtrados.length === 0 ? (
                <div className="ct-vazio">Nenhuma nota encontrada com esse filtro.</div>
              ) : (
                <div className="ct-list">
                  <div className="ct-row ct-row--head">
                    <span>Tipo</span><span>Nº</span><span>Data</span><span>Valor</span><span>Chave de acesso</span><span />
                  </div>
                  {filtrados.map((a) => (
                    <div className="ct-row" key={a.url}>
                      <span className="c-tipo"><span className={`ct-tag${a.tipo === 'NF-e' ? ' ct-tag--nfe' : ''}`}>{a.tipo}</span>{a.importado && <span className="ct-tag ct-tag--imp" title="Emitida em outro sistema">Importada</span>}</span>
                      <span className="c-num">{a.numero ?? '—'}</span>
                      <span className="c-data">{dataBr(a.data)}</span>
                      <span className="c-valor ct-valor">{a.valor == null ? '—' : brl(a.valor)}</span>
                      <span className="c-chave ct-chave">{a.chave}</span>
                      <span className="c-acao">
                        <button className="ct-btn ct-btn--ghost ct-btn--sm" onClick={() => baixarUm(a).catch((e) => setErro(e instanceof Error ? e.message : 'Erro ao baixar.'))}>
                          <Download size={13} /> XML
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
