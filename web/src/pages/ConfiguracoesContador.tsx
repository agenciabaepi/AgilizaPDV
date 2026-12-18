import { useCallback, useEffect, useState } from 'react'
import { Copy, Trash2, Upload, UserPlus } from 'lucide-react'
import { Alert, Button, Card, CardBody, CardHeader, ConfirmDialog, Input, PageTitle, useOperationToast } from '../components/ui'
import {
  criarContador, editarContador, excluirContador, excluirImportado, importarArquivos, listarContadores, listarImportados,
  type Contador, type ResultadoImportacao, type XmlImportado,
} from '../lib/contador-api'

const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR') : 'nunca')
const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : 'Algo deu errado.')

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
  const [novaSenha, setNovaSenha] = useState<{ c: Contador; valor: string } | null>(null)

  const [importados, setImportados] = useState<XmlImportado[]>([])
  const [enviando, setEnviando] = useState<string | null>(null)
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null)

  async function importar(files: FileList | null) {
    if (!files?.length) return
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageTitle title="Acesso do contador" subtitle="Crie um login para o seu contador baixar os XMLs das notas fiscais. Ele não vê mais nada do sistema." />
      {erro && <Alert variant="error">{erro}</Alert>}

      <Card>
        <CardHeader>Novo contador</CardHeader>
        <CardBody>
          <form onSubmit={criar} style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 200px' }}><Input label="Nome" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} /></div>
            <div style={{ flex: '1 1 220px' }}><Input label="E-mail de acesso" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div style={{ flex: '1 1 200px' }}><Input label="Senha (mín. 8 caracteres)" type="text" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} /></div>
            <Button type="submit" leftIcon={<UserPlus size={16} />} disabled={salvando || !nome.trim() || !email.trim() || senha.length < 8}>
              {salvando ? 'Salvando...' : 'Cadastrar'}
            </Button>
          </form>
          <p style={{ marginBottom: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Link para o contador entrar: <code>{link}</code>{' '}
            <Button variant="ghost" size="sm" leftIcon={<Copy size={14} />} onClick={() => copiar(link)}>Copiar</Button>
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>Contadores</CardHeader>
        <CardBody>
          {carregando ? (
            <p>Carregando...</p>
          ) : lista.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--color-text-secondary)' }}>Nenhum contador cadastrado.</p>
          ) : (
            lista.map((c) => (
              <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '10px 0', borderBottom: '1px solid var(--color-border)', opacity: c.ativo ? 1 : 0.6 }}>
                <div style={{ minWidth: 0 }}>
                  <strong>{c.nome}</strong> · {c.email}{!c.ativo && ' · acesso desativado'}
                  <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Último acesso: {dataHora(c.ultimo_acesso_em)}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button variant="secondary" size="sm" onClick={() => setNovaSenha({ c, valor: '' })}>Trocar senha</Button>
                  <Button variant="secondary" size="sm" onClick={() => agir(() => editarContador({ id: c.id, ativo: !c.ativo }))}>
                    {c.ativo ? 'Desativar' : 'Reativar'}
                  </Button>
                  <Button variant="ghost" size="sm" leftIcon={<Trash2 size={14} />} onClick={() => setExcluir(c)}>Excluir</Button>
                </div>
              </div>
            ))
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>XMLs de outro sistema</CardHeader>
        <CardBody>
          <p style={{ marginTop: 0, fontSize: 14, color: 'var(--color-text-secondary)' }}>
            Tem notas emitidas antes de usar o Agiliza? Envie os XMLs (arquivos .xml ou um .zip). Só entram NFC-e e NF-e autorizadas deste CNPJ, e elas aparecem para o contador marcadas como importadas.
          </p>
          <label className="btn btn--secondary" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', cursor: enviando ? 'default' : 'pointer', opacity: enviando ? 0.6 : 1 }}>
            <Upload size={16} /> {enviando ?? 'Escolher XML ou ZIP'}
            <input type="file" accept=".xml,.zip" multiple hidden disabled={!!enviando} onChange={(e) => { void importar(e.target.files); e.target.value = '' }} />
          </label>
          {resultado && (
            <div style={{ marginTop: 12 }}>
              <Alert variant={resultado.importados ? 'success' : 'warning'}>
                {resultado.importados} importado(s){resultado.duplicados ? `, ${resultado.duplicados} já existiam` : ''}{resultado.rejeitados.length ? `, ${resultado.rejeitados.length} recusado(s)` : ''}.
              </Alert>
              {resultado.rejeitados.slice(0, 10).map((r, i) => (
                <div key={i} style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{r.nome}: {r.motivo}</div>
              ))}
            </div>
          )}
          {importados.length > 0 && (
            <div style={{ marginTop: 16, maxHeight: 280, overflow: 'auto' }}>
              {importados.map((x) => (
                <div key={x.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderBottom: '1px solid var(--color-border)', fontSize: 13 }}>
                  <span>{x.tipo} nº {x.numero ?? '—'} · {new Date(x.emitido_em).toLocaleDateString('pt-BR')}{x.valor != null ? ` · ${x.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : ''}</span>
                  <Button variant="ghost" size="sm" leftIcon={<Trash2 size={13} />} onClick={() => agir(() => excluirImportado(x.id))}>Remover</Button>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {novaSenha && (
        <Card>
          <CardHeader>Nova senha de {novaSenha.c.nome}</CardHeader>
          <CardBody>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 240px' }}>
                <Input label="Nova senha (mín. 8 caracteres)" type="text" autoComplete="off" value={novaSenha.valor} onChange={(e) => setNovaSenha({ ...novaSenha, valor: e.target.value })} />
              </div>
              <Button disabled={novaSenha.valor.length < 8} onClick={() => agir(async () => { await editarContador({ id: novaSenha.c.id, senha: novaSenha.valor }); setNovaSenha(null); toast.info('Senha alterada.') })}>Salvar senha</Button>
              <Button variant="ghost" onClick={() => setNovaSenha(null)}>Cancelar</Button>
            </div>
          </CardBody>
        </Card>
      )}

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
  )
}
