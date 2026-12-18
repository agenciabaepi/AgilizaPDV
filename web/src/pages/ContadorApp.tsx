import { useEffect, useState } from 'react'
import { Download, LogOut } from 'lucide-react'
import { AuthLayout } from '../components/AuthLayout'
import { Input } from '../components/ui/Input'
import { Button } from '../components/ui/Button'
import { Alert } from '../components/ui/Alert'
import {
  baixarZip, entrarContador, lerSessaoContador, listarXmls, sairContador,
  type ListaXml, type SessaoContador,
} from '../lib/contador-api'

const nomeMes = (m: string) => {
  const [a, n] = m.split('-').map(Number)
  const t = new Date(a, n - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Portal do contador (#/contador): login próprio e download dos XMLs do mês atual ou anterior. Nada além disso. */
export function ContadorApp() {
  const [sessao, setSessao] = useState<SessaoContador | null>(() => lerSessaoContador())
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [busy, setBusy] = useState(false)
  const [mes, setMes] = useState<string | undefined>()
  const [lista, setLista] = useState<ListaXml | null>(null)
  const [progresso, setProgresso] = useState<string | null>(null)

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
    listarXmls(sessao.token, mes ?? '').then(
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
      const n = await baixarZip(lista, (f, t) => setProgresso(`Baixando ${f} de ${t}...`))
      if (n < lista.arquivos.length) setErro(`Foram baixados ${n} de ${lista.arquivos.length} XMLs. Tente novamente para completar.`)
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
  const nfce = lista?.arquivos.filter((a) => a.tipo === 'NFC-e').length ?? 0
  return (
    <AuthLayout subtitle={`${sessao.empresa || 'Loja'} — olá, ${sessao.nome}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 'var(--space-5)' }}>
        <label>
          <span style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>Mês</span>
          <select
            value={lista?.mes ?? mes ?? ''}
            onChange={(e) => setMes(e.target.value)}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-surface, #fff)', color: 'inherit' }}
          >
            {(lista?.mesesDisponiveis ?? []).map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}
          </select>
        </label>
        {erro && <Alert variant="error">{erro}</Alert>}
        {!lista && !erro && <p style={{ margin: 0 }}>Carregando...</p>}
        {lista && (
          <p style={{ margin: 0 }}>
            {qtd === 0 ? 'Nenhum XML autorizado neste mês.' : <><strong>{qtd}</strong> XML(s): {nfce} NFC-e e {qtd - nfce} NF-e.</>}
          </p>
        )}
        <Button leftIcon={<Download size={16} />} onClick={baixar} disabled={!lista || qtd === 0 || !!progresso}>
          {progresso ?? 'Baixar XMLs (ZIP)'}
        </Button>
        <Button variant="ghost" leftIcon={<LogOut size={16} />} onClick={sair}>Sair</Button>
      </div>
    </AuthLayout>
  )
}
