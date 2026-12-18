import { useEffect, useMemo, useState } from 'react'
import { Download, LogOut, Search } from 'lucide-react'
import { AuthLayout } from '../components/AuthLayout'
import { Input } from '../components/ui/Input'
import { Button } from '../components/ui/Button'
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

const caixa = { border: '1px solid var(--color-border)', borderRadius: 10, padding: '10px 14px', flex: '1 1 130px' } as const

/** Portal do contador (/contador): login próprio, resumo do mês e download dos XMLs. Nada além disso. */
export function ContadorApp() {
  const [sessao, setSessao] = useState<SessaoContador | null>(() => lerSessaoContador())
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [busy, setBusy] = useState(false)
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
      <AuthLayout subtitle="Acesso do contador — download dos XMLs das notas fiscais.">
        <form onSubmit={entrar} className="login-form" style={{ marginTop: 'var(--space-5)' }}>
          <Input label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
          <Input label="Senha" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required />
          {erro && <Alert variant="error">{erro}</Alert>}
          <Button type="submit" disabled={busy || !email || !senha}>{busy ? 'Entrando...' : 'Entrar'}</Button>
        </form>
      </AuthLayout>
    )
  }

  const qtd = lista?.arquivos.length ?? 0
  const filtroAtivo = tipo !== 'todos' || !!busca.trim()
  return (
    <AuthLayout wide subtitle={`${sessao.empresa || 'Loja'} — olá, ${sessao.nome}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 'var(--space-5)' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <label style={{ flex: '1 1 200px' }}>
            <span style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>Mês</span>
            <select
              value={lista?.mes ?? mes ?? ''}
              onChange={(e) => setMes(e.target.value)}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-surface, #fff)', color: 'inherit' }}
            >
              {(lista?.mesesDisponiveis ?? []).map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}
            </select>
          </label>
          <Button variant="ghost" leftIcon={<LogOut size={16} />} onClick={sair}>Sair</Button>
        </div>

        {erro && <Alert variant="error">{erro}</Alert>}
        {!lista && !erro && <p style={{ margin: 0 }}>Carregando...</p>}

        {lista && (
          <>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <div style={caixa}><div style={{ fontSize: 12, opacity: 0.7 }}>NFC-e autorizadas</div><strong style={{ fontSize: 22 }}>{resumo.nfce}</strong></div>
              <div style={caixa}><div style={{ fontSize: 12, opacity: 0.7 }}>NF-e autorizadas</div><strong style={{ fontSize: 22 }}>{resumo.nfe}</strong></div>
              <div style={caixa}><div style={{ fontSize: 12, opacity: 0.7 }}>Valor total das notas</div><strong style={{ fontSize: 22 }}>{brl(resumo.valor)}</strong></div>
            </div>

            {qtd === 0 ? (
              <p style={{ margin: 0 }}>Nenhum XML autorizado em {nomeMes(lista.mes)}.</p>
            ) : (
              <>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  {(['todos', 'NFC-e', 'NF-e'] as const).map((t) => (
                    <Button key={t} size="sm" variant={tipo === t ? 'primary' : 'secondary'} onClick={() => setTipo(t)}>
                      {t === 'todos' ? 'Todas' : t}
                    </Button>
                  ))}
                  <div style={{ flex: '1 1 200px', position: 'relative' }}>
                    <Search size={14} style={{ position: 'absolute', left: 10, top: 12, opacity: 0.5 }} />
                    <input
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      placeholder="Buscar por número ou chave"
                      style={{ width: '100%', padding: '8px 10px 8px 30px', borderRadius: 8, border: '1px solid var(--color-border)', background: 'transparent', color: 'inherit' }}
                    />
                  </div>
                </div>

                <div style={{ maxHeight: 360, overflow: 'auto', border: '1px solid var(--color-border)', borderRadius: 10 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ textAlign: 'left', position: 'sticky', top: 0, background: 'var(--color-surface, #fff)' }}>
                        <th style={{ padding: 8 }}>Tipo</th><th style={{ padding: 8 }}>Nº</th><th style={{ padding: 8 }}>Data</th>
                        <th style={{ padding: 8, textAlign: 'right' }}>Valor</th><th style={{ padding: 8 }}>Chave de acesso</th><th />
                      </tr>
                    </thead>
                    <tbody>
                      {filtrados.map((a) => (
                        <tr key={a.url} style={{ borderTop: '1px solid var(--color-border)' }}>
                          <td style={{ padding: 8 }}>{a.tipo}</td>
                          <td style={{ padding: 8 }}>{a.numero ?? '—'}</td>
                          <td style={{ padding: 8, whiteSpace: 'nowrap' }}>{dataBr(a.data)}</td>
                          <td style={{ padding: 8, textAlign: 'right' }}>{a.valor == null ? '—' : brl(a.valor)}</td>
                          <td style={{ padding: 8, fontFamily: 'ui-monospace, monospace', fontSize: 11, wordBreak: 'break-all' }}>{a.chave}</td>
                          <td style={{ padding: 8 }}>
                            <Button variant="ghost" size="sm" onClick={() => baixarUm(a).catch((e) => setErro(e instanceof Error ? e.message : 'Erro ao baixar.'))}>XML</Button>
                          </td>
                        </tr>
                      ))}
                      {filtrados.length === 0 && <tr><td colSpan={6} style={{ padding: 12 }}>Nenhuma nota encontrada.</td></tr>}
                    </tbody>
                  </table>
                </div>

                <Button leftIcon={<Download size={16} />} onClick={baixar} disabled={filtrados.length === 0 || !!progresso}>
                  {progresso ?? `Baixar ${filtrados.length} XML(s) em ZIP${filtroAtivo ? ' (filtrados)' : ''}`}
                </Button>
              </>
            )}
          </>
        )}
      </div>
    </AuthLayout>
  )
}
