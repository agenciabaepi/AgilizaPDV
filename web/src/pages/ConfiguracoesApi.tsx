import { useCallback, useEffect, useState } from 'react'
import { Copy, KeyRound, Trash2 } from 'lucide-react'
import { Alert, Button, Card, CardBody, CardHeader, ConfirmDialog, Input, PageTitle, useOperationToast } from '../components/ui'
import { criarChaveApi, listarChavesApi, revogarChaveApi, type ChaveApi } from '../lib/api-chaves-api'

const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR') : 'nunca')
const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : 'Algo deu errado.')

const codigo = {
  display: 'block',
  padding: '10px 12px',
  borderRadius: 8,
  border: '1px solid var(--color-border)',
  fontFamily: 'ui-monospace, monospace',
  fontSize: 13,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-all',
} as const

export function ConfiguracoesApi() {
  const toast = useOperationToast()
  const [chaves, setChaves] = useState<ChaveApi[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [nome, setNome] = useState('')
  const [escrita, setEscrita] = useState(false)
  const [criando, setCriando] = useState(false)
  const [nova, setNova] = useState<string | null>(null)
  const [revogar, setRevogar] = useState<ChaveApi | null>(null)

  const base = `${window.location.origin}/api/v1`

  const carregar = useCallback(async () => {
    try {
      setChaves(await listarChavesApi())
      setErro(null)
    } catch (e) {
      setErro(mensagemDe(e))
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  async function criar(e: React.FormEvent) {
    e.preventDefault()
    setCriando(true)
    try {
      setNova(await criarChaveApi(nome, escrita))
      setNome('')
      setEscrita(false)
      await carregar()
    } catch (err) {
      setErro(mensagemDe(err))
    } finally {
      setCriando(false)
    }
  }

  async function copiar(valor: string) {
    try {
      await navigator.clipboard.writeText(valor)
      toast.info('Copiado.')
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto e copie.')
    }
  }

  async function confirmarRevogacao() {
    if (!revogar) return
    try {
      await revogarChaveApi(revogar.id)
      await carregar()
    } catch (err) {
      setErro(mensagemDe(err))
    }
  }

  const exemploMcp = `claude mcp add --transport http agiliza-pdv ${base}/mcp --header "Authorization: Bearer ${nova ?? 'SUA_CHAVE'}"`
  const exemploRest = `curl -H "Authorization: Bearer ${nova ?? 'SUA_CHAVE'}" ${base}/resumo`

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageTitle title="API e integrações" subtitle="Conecte uma IA ou outro sistema aos dados da sua loja." />

      {erro && <Alert variant="error">{erro}</Alert>}

      <Card>
        <CardHeader>Nova chave de acesso</CardHeader>
        <CardBody>
          <form onSubmit={criar} style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 240px' }}>
              <Input label="Para que será usada" placeholder="Ex.: Assistente IA" value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} />
            </div>
            <Button type="submit" leftIcon={<KeyRound size={16} />} disabled={criando || !nome.trim()}>
              {criando ? 'Gerando...' : 'Gerar chave'}
            </Button>
          </form>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={escrita} onChange={(e) => setEscrita(e.target.checked)} style={{ marginTop: 3 }} />
            <span>
              Permitir cadastrar produtos, categorias, fornecedores, clientes, contas a receber e avaliações e atualizar o estoque
              <span style={{ display: 'block', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                Desmarcado, a chave só consulta.
              </span>
            </span>
          </label>

          {nova && (
            <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Alert variant="warning" title="Copie a chave agora">
                Ela não será mostrada de novo. Quem tiver essa chave tem acesso aos dados da loja, incluindo vendas, clientes e o financeiro.
              </Alert>
              <code style={codigo}>{nova}</code>
              <div>
                <Button variant="secondary" size="sm" leftIcon={<Copy size={14} />} onClick={() => copiar(nova)}>
                  Copiar chave
                </Button>
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>Chaves</CardHeader>
        <CardBody>
          {carregando ? (
            <p>Carregando...</p>
          ) : chaves.length === 0 ? (
            <p style={{ color: 'var(--color-text-secondary)', margin: 0 }}>Nenhuma chave criada.</p>
          ) : (
            chaves.map((c) => (
              <div
                key={c.id}
                style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--color-border)', opacity: c.revogada_em ? 0.55 : 1 }}
              >
                <div style={{ minWidth: 0 }}>
                  <strong>{c.nome}</strong> <code>{c.prefixo}…</code> · {c.escrita ? 'leitura e escrita' : 'só leitura'}
                  <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                    Criada em {dataHora(c.criada_em)} · último uso: {dataHora(c.ultimo_uso_em)}
                    {c.revogada_em && ` · revogada em ${dataHora(c.revogada_em)}`}
                  </div>
                </div>
                {!c.revogada_em && (
                  <Button variant="ghost" size="sm" leftIcon={<Trash2 size={14} />} onClick={() => setRevogar(c)}>
                    Revogar
                  </Button>
                )}
              </div>
            ))
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>Como conectar</CardHeader>
        <CardBody>
          <p style={{ marginTop: 0 }}>
            <a href="/docs/api" target="_blank" rel="noreferrer"><strong>Abrir a documentação completa</strong></a> (pode enviar o link a quem for integrar).
          </p>
          <p><strong>IA com suporte a MCP</strong> (Claude Code, Cursor e outros) — endereço <code>{base}/mcp</code>:</p>
          <code style={codigo}>{exemploMcp}</code>
          <p><strong>Outro sistema</strong> (REST) — envie a chave no cabeçalho <code>Authorization</code>:</p>
          <code style={codigo}>{exemploRest}</code>
          <p style={{ marginBottom: 0 }}>
            Lista de consultas no formato OpenAPI:{' '}
            <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer">{base}/openapi.json</a>
          </p>
        </CardBody>
      </Card>

      <ConfirmDialog
        open={!!revogar}
        onClose={() => setRevogar(null)}
        onConfirm={confirmarRevogacao}
        title="Revogar chave"
        message={`O que usa a chave "${revogar?.nome ?? ''}" perde o acesso na hora. Não dá para desfazer.`}
        confirmLabel="Revogar"
        variant="danger"
      />
    </div>
  )
}
