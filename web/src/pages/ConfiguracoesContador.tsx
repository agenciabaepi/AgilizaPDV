import { useCallback, useEffect, useState } from 'react'
import { Copy, Trash2, Upload, UserPlus } from 'lucide-react'
import { Layout } from '../components/Layout'
import { Alert, ConfirmDialog, useOperationToast } from '../components/ui'
import {
  criarContador, editarContador, excluirContador, excluirImportado, importarArquivos, listarContadores, listarImportados,
  type Contador, type ResultadoImportacao, type XmlImportado,
} from '../lib/contador-api'
import './ConfiguracoesContador.css'

const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca')
const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : 'Algo deu errado.')
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function ConfiguracoesContador() {
  const toast = useOperationToast()
  const [lista, setLista] = useState<Contador[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [excluir, setExcluir] = useState<Contador | null>(null)
  const [novaSenha, setNovaSenha] = useState<{ id: string; valor: string } | null>(null)
  const [importados, setImportados] = useState<XmlImportado[]>([])
  const [enviando, setEnviando] = useState<string | null>(null)
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null)
  const [arrastando, setArrastando] = useState(false)

  const link = `${window.location.origin}/contador`

  const carregar = useCallback(async () => {
    try {
      setLista(await listarContadores())
      setImportados(await listarImportados().catch(() => []))
      setErro(null)
    } catch (e) {
      setErro(mensagemDe(e))
    } finally {
      setCarregando(false)
    }
  }, [])
  useEffect(() => void carregar(), [carregar])

  async function criar(e: React.FormEvent) {
    e.preventDefault()
    setSalvando(true)
    try {
      await criarContador({ nome, email, senha })
      toast.info('Contador cadastrado. Envie o link, o e-mail e a senha para ele.')
      setNome('')
      setEmail('')
      setSenha('')
      await carregar()
    } catch (err) {
      setErro(mensagemDe(err))
    } finally {
      setSalvando(false)
    }
  }

  async function agir(fn: () => Promise<unknown>) {
    try {
      await fn()
      setErro(null)
      await carregar()
    } catch (err) {
      setErro(mensagemDe(err))
    }
  }

  async function copiar(v: string) {
    try {
      await navigator.clipboard.writeText(v)
      toast.info('Copiado.')
    } catch {
      toast.error('Não foi possível copiar.')
    }
  }

  async function importar(files: FileList | File[] | null) {
    if (!files || !files.length) return
    setResultado(null)
    setErro(null)
    setEnviando('Lendo arquivos...')
    try {
      setResultado(await importarArquivos(Array.from(files), (f, t) => setEnviando(`Enviando ${f} de ${t}...`)))
      setImportados(await listarImportados())
    } catch (err) {
      setErro(mensagemDe(err))
    } finally {
      setEnviando(null)
    }
  }

  return (
    <Layout>
    <div className="cc-wrap">
      <div className="cc-head">
        <h1>Acesso do contador</h1>
        <p>Crie um login para o seu contador baixar os XMLs das notas fiscais. Ele entra por um endereço próprio e não vê mais nada do sistema.</p>
      </div>

      {erro && <Alert variant="error">{erro}</Alert>}

      <section className="cc-card">
        <div className="cc-card-h"><h2>Novo contador</h2></div>
        <form className="cc-card-b" onSubmit={criar}>
          <div className="cc-form">
            <label className="cc-field cc-full">
              <span>Nome</span>
              <input value={nome} maxLength={80} placeholder="Ex.: Escritório Silva Contabilidade" onChange={(e) => setNome(e.target.value)} />
            </label>
            <label className="cc-field">
              <span>E-mail de acesso</span>
              <input type="email" value={email} placeholder="contador@escritorio.com.br" onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="cc-field">
              <span>Senha</span>
              <input type="text" autoComplete="off" value={senha} placeholder="Mínimo de 8 caracteres" onChange={(e) => setSenha(e.target.value)} />
            </label>
          </div>
          <div>
            <button type="submit" className="cc-btn" disabled={salvando || !nome.trim() || !email.trim() || senha.length < 8}>
              <UserPlus size={16} /> {salvando ? 'Salvando...' : 'Cadastrar contador'}
            </button>
          </div>
          <div className="cc-link">
            <span>Endereço de acesso do contador:</span>
            <code>{link}</code>
            <button type="button" className="cc-btn cc-btn--ghost cc-btn--sm" onClick={() => copiar(link)}><Copy size={13} /> Copiar link</button>
          </div>
        </form>
      </section>

      <section className="cc-card">
        <div className="cc-card-h"><h2>Contadores com acesso</h2><span>{lista.length}</span></div>
        <div className="cc-card-b">
          {carregando ? (
            <div className="cc-vazio">Carregando...</div>
          ) : lista.length === 0 ? (
            <div className="cc-vazio">Nenhum contador cadastrado ainda.</div>
          ) : (
            <div>
              {lista.map((c) => (
                <div key={c.id} className="cc-item" style={{ opacity: c.ativo ? 1 : 0.7 }}>
                  <div className="cc-avatar">{c.nome.trim().charAt(0).toUpperCase()}</div>
                  <div className="cc-item-t">
                    <strong>{c.nome} <span className={`cc-badge${c.ativo ? '' : ' cc-badge--off'}`}>{c.ativo ? 'Ativo' : 'Desativado'}</span></strong>
                    <span>{c.email}</span>
                    <span>Último acesso: {dataHora(c.ultimo_acesso_em)}</span>
                  </div>
                  <div className="cc-actions">
                    <button className="cc-btn cc-btn--ghost" onClick={() => setNovaSenha(novaSenha?.id === c.id ? null : { id: c.id, valor: '' })}>Trocar senha</button>
                    <button className="cc-btn cc-btn--ghost" onClick={() => agir(() => editarContador({ id: c.id, ativo: !c.ativo }))}>{c.ativo ? 'Desativar' : 'Reativar'}</button>
                    <button className="cc-btn cc-btn--ghost cc-btn--danger" onClick={() => setExcluir(c)}><Trash2 size={14} /> Excluir</button>
                  </div>
                  {novaSenha?.id === c.id && (
                    <div className="cc-pass">
                      <label className="cc-field">
                        <span>Nova senha</span>
                        <input type="text" autoComplete="off" autoFocus placeholder="Mínimo de 8 caracteres" value={novaSenha.valor} onChange={(e) => setNovaSenha({ id: c.id, valor: e.target.value })} />
                      </label>
                      <button className="cc-btn" disabled={novaSenha.valor.length < 8} onClick={() => agir(async () => { await editarContador({ id: c.id, senha: novaSenha.valor }); setNovaSenha(null); toast.info('Senha alterada.') })}>Salvar senha</button>
                      <button className="cc-btn cc-btn--ghost" onClick={() => setNovaSenha(null)}>Cancelar</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="cc-card">
        <div className="cc-card-h"><h2>XMLs de outro sistema</h2><span>{importados.length ? `${importados.length} importado(s)` : ''}</span></div>
        <div className="cc-card-b">
          <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
            Tem notas emitidas antes de usar o Agiliza? Envie os XMLs. Só entram NFC-e e NF-e autorizadas deste CNPJ, e elas aparecem para o contador marcadas como importadas.
          </p>
          <label
            className={`cc-drop${arrastando ? ' cc-drop--on' : ''}${enviando ? ' cc-drop--busy' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setArrastando(true) }}
            onDragLeave={() => setArrastando(false)}
            onDrop={(e) => { e.preventDefault(); setArrastando(false); if (!enviando) void importar(e.dataTransfer.files) }}
          >
            <Upload size={26} />
            <strong>{enviando ?? 'Escolha ou arraste os arquivos aqui'}</strong>
            <span>Arquivos .xml ou um .zip com vários XMLs</span>
            <input type="file" accept=".xml,.zip" multiple hidden disabled={!!enviando} onChange={(e) => { void importar(e.target.files); e.target.value = '' }} />
          </label>
          {resultado && (
            <div>
              <Alert variant={resultado.importados ? 'success' : 'warning'}>
                {resultado.importados} importado(s){resultado.duplicados ? `, ${resultado.duplicados} já existiam` : ''}{resultado.rejeitados.length ? `, ${resultado.rejeitados.length} recusado(s)` : ''}.
              </Alert>
              {resultado.rejeitados.slice(0, 10).map((r, i) => (
                <div key={i} style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 4 }}>{r.nome}: {r.motivo}</div>
              ))}
            </div>
          )}
          {importados.length > 0 && (
            <div className="cc-imp">
              {importados.map((x) => (
                <div key={x.id} className="cc-imp-row">
                  <span>
                    <strong>{x.tipo} nº {x.numero ?? '—'}</strong> <small>{new Date(x.emitido_em).toLocaleDateString('pt-BR')}{x.valor != null ? ` · ${brl(x.valor)}` : ''}</small>
                  </span>
                  <button className="cc-btn cc-btn--ghost cc-btn--sm cc-btn--danger" onClick={() => agir(() => excluirImportado(x.id))}><Trash2 size={12} /> Remover</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={!!excluir}
        onClose={() => setExcluir(null)}
        onConfirm={() => agir(async () => { if (excluir) await excluirContador(excluir.id) })}
        title="Excluir contador"
        message={`"${excluir?.nome ?? ''}" perde o acesso na hora. Não dá para desfazer.`}
        confirmLabel="Excluir"
        variant="danger"
      />
    </div>
    </Layout>
  )
}
