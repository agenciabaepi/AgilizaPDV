import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FileArchive, ImagePlus, Pencil, Star, Trash2 } from 'lucide-react'
import { Alert, Button, ConfirmDialog, Input } from './ui'
import type { LojaOnlineAvaliacao, LojaOnlineMidia } from '../lib/loja-online-types'
import { parseLojaOnlineAvaliacaoMidias } from '../lib/loja-online-types'
import {
  createLojaOnlineAvaliacaoManual,
  deleteLojaOnlineAvaliacao,
  fetchLojaOnlineAvaliacoes,
  updateLojaOnlineAvaliacao,
} from '../lib/loja-online-api'
import { isProdutoImageFile, PRODUTO_MIDIA_ACCEPT, readProdutoImagemFile } from '../lib/produto-imagem'
import {
  isVideoFile,
  MAX_AVALIACAO_MIDIAS,
  MAX_AVALIACAO_VIDEOS,
  uploadAvaliacaoMidia,
} from '../lib/produto-midias-storage'
import { MidiaLightbox, ReviewMidiaThumb } from './loja-online/LojaOnlineProductReviews'
import {
  gerarNome,
  importarPacoteAvaliacoes,
  lerPacoteAvaliacoes,
  NOME_ORIGEM,
  nomeParaAvaliacao,
  type ModoNomes,
  type PacoteAvaliacoes,
} from '../lib/importar-avaliacoes'

function dataUrlToJpegFile(dataUrl: string, name: string): File {
  const [meta, b64] = dataUrl.split(',')
  const mime = /:(.*?);/.exec(meta)?.[1] ?? 'image/jpeg'
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new File([bytes], name.replace(/\.[^.]+$/, '.jpg'), { type: mime })
}

function diaIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function hojeIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

type DraftMidia = LojaOnlineMidia & { localId: string }

function StarsInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange(n)}
          aria-label={`${n} estrelas`}
          style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer' }}
        >
          <Star
            size={24}
            fill={n <= value ? '#ff6900' : 'none'}
            color={n <= value ? '#ff6900' : '#d9d9d9'}
            strokeWidth={1.5}
          />
        </button>
      ))}
    </div>
  )
}

export function ProdutoAvaliacoesAdmin({ empresaId, produtoId }: { empresaId: string; produtoId: string }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [avaliacoes, setAvaliacoes] = useState<LojaOnlineAvaliacao[]>([])
  const [loading, setLoading] = useState(true)
  const [nome, setNome] = useState('')
  const [nota, setNota] = useState(5)
  const [comentario, setComentario] = useState('')
  const [data, setData] = useState(hojeIso)
  const [draftMidias, setDraftMidias] = useState<DraftMidia[]>([])
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<LojaOnlineAvaliacao | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [lightbox, setLightbox] = useState<{ midias: LojaOnlineMidia[]; index: number } | null>(null)
  const zipRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLDivElement>(null)
  const [editando, setEditando] = useState<LojaOnlineAvaliacao | null>(null)
  const [pacote, setPacote] = useState<PacoteAvaliacoes | null>(null)
  const [modoNomes, setModoNomes] = useState<ModoNomes>('sem-nome')
  const [importando, setImportando] = useState<{ feitas: number; total: number } | null>(null)
  const [importMsg, setImportMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setAvaliacoes(await fetchLojaOnlineAvaliacoes(empresaId, produtoId))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar avaliações.')
    } finally {
      setLoading(false)
    }
  }, [empresaId, produtoId])

  useEffect(() => {
    void load()
  }, [load])

  const handlePickFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setError(null)
    setUploading(true)
    try {
      const next = [...draftMidias]
      for (const file of Array.from(files)) {
        if (next.length >= MAX_AVALIACAO_MIDIAS) {
          setError(`Máximo de ${MAX_AVALIACAO_MIDIAS} fotos/vídeos por avaliação.`)
          break
        }
        if (isVideoFile(file)) {
          if (next.filter((m) => m.tipo === 'video').length >= MAX_AVALIACAO_VIDEOS) {
            setError('Envie no máximo 1 vídeo por avaliação.')
            continue
          }
          const url = await uploadAvaliacaoMidia({ empresaId, file, kind: 'video' })
          next.push({ tipo: 'video', url, localId: crypto.randomUUID() })
        } else if (isProdutoImageFile(file)) {
          const dataUrl = await readProdutoImagemFile(file)
          const jpeg = dataUrlToJpegFile(dataUrl, file.name)
          const url = await uploadAvaliacaoMidia({ empresaId, file: jpeg, kind: 'image', ext: 'jpg' })
          next.push({ tipo: 'image', url, localId: crypto.randomUUID() })
        } else {
          setError('Use fotos (JPG, PNG, HEIC) ou vídeo (MP4, MOV, WebM).')
        }
      }
      setDraftMidias(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar mídia.')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const handleAdd = async () => {
    setError(null)
    if (!nome.trim()) {
      setError('Informe o nome de quem avaliou.')
      return
    }
    setSaving(true)
    try {
      if (editando) {
        const diaOriginal = diaIso(new Date(editando.created_at))
        const atualizada = await updateLojaOnlineAvaliacao({
          empresaId,
          avaliacaoId: editando.id,
          clienteNome: nome,
          nota,
          comentario: comentario.trim() || null,
          midias: draftMidias.map(({ tipo, url }) => ({ tipo, url })),
          createdAt: data && data !== diaOriginal ? new Date(`${data}T12:00:00`).toISOString() : null,
        })
        setAvaliacoes((prev) =>
          prev
            .map((a) => (a.id === atualizada.id ? atualizada : a))
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        )
        limparForm()
        return
      }
      const createdAt = data && data !== hojeIso() ? new Date(`${data}T12:00:00`).toISOString() : null
      const av = await createLojaOnlineAvaliacaoManual({
        empresaId,
        produtoId,
        clienteNome: nome,
        nota,
        comentario: comentario.trim() || null,
        midias: draftMidias.map(({ tipo, url }) => ({ tipo, url })),
        createdAt,
      })
      setAvaliacoes((prev) =>
        [av, ...prev].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      )
      setNome('')
      setNota(5)
      setComentario('')
      setData(hojeIso())
      setDraftMidias([])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar avaliação.')
    } finally {
      setSaving(false)
    }
  }

  const limparForm = () => {
    setEditando(null)
    setNome('')
    setNota(5)
    setComentario('')
    setData(hojeIso())
    setDraftMidias([])
    setError(null)
  }

  const iniciarEdicao = (a: LojaOnlineAvaliacao) => {
    setEditando(a)
    setNome(a.cliente_nome)
    setNota(a.nota)
    setComentario(a.comentario ?? '')
    setData(diaIso(new Date(a.created_at)))
    setDraftMidias(
      parseLojaOnlineAvaliacaoMidias(a.midias_json).map((m) => ({ ...m, localId: crypto.randomUUID() }))
    )
    setError(null)
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteLojaOnlineAvaliacao(empresaId, deleteTarget.id)
      if (editando?.id === deleteTarget.id) limparForm()
      setAvaliacoes((prev) => prev.filter((a) => a.id !== deleteTarget.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir avaliação.')
    } finally {
      setDeleting(false)
    }
  }

  const handlePickZip = async (file: File | undefined) => {
    if (zipRef.current) zipRef.current.value = ''
    if (!file) return
    setError(null)
    setImportMsg(null)
    try {
      const p = await lerPacoteAvaliacoes(file)
      if (p.avaliacoes.length === 0) throw new Error('O .zip não tem avaliações.')
      setPacote(p)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao ler o .zip.')
    }
  }

  const handleImportar = async () => {
    if (!pacote) return
    setError(null)
    setImportando({ feitas: 0, total: pacote.avaliacoes.length })
    try {
      const r = await importarPacoteAvaliacoes({
        empresaId,
        produtoId,
        pacote,
        modoNomes,
        existentes: avaliacoes,
        onProgresso: (feitas, total) => setImportando({ feitas, total }),
      })
      setAvaliacoes((prev) =>
        [...r.criadas, ...prev].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      )
      const extras = [
        r.repetidas ? `${r.repetidas} já existiam e foram puladas` : '',
        r.midiasPuladas ? `${r.midiasPuladas} mídias ficaram de fora (limite de 6 por avaliação, 1 vídeo de até 80 MB)` : '',
      ].filter(Boolean)
      setImportMsg(`${r.criadas.length} avaliações importadas do ${NOME_ORIGEM[pacote.origem]}.${extras.length ? ` ${extras.join('; ')}.` : ''}`)
      setPacote(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao importar avaliações.')
      void load()
    } finally {
      setImportando(null)
    }
  }

  const draftPreview = draftMidias.map(({ tipo, url }) => ({ tipo, url }))

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
      }}
    >
      <div
        style={{
          border: '1px solid var(--color-border)',
          borderRadius: 12,
          padding: 16,
          marginBottom: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <strong>Importar da Shopee ou do Mercado Livre</strong>
        <span className="input-hint">
          Gere o .zip com a extensão “Agiliza – Avaliações Shopee e Mercado Livre” na página do produto e escolha o arquivo aqui.
        </span>
        <input
          ref={zipRef}
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={(e) => void handlePickZip(e.target.files?.[0])}
        />
        {pacote ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span>
              {pacote.avaliacoes.length} avaliações do {NOME_ORIGEM[pacote.origem]}
              {pacote.produtoNome ? ` de “${pacote.produtoNome}”` : ''}
              {pacote.semNome > 0 ? ` · ${pacote.semNome} sem nome` : ''}
            </span>
            <div className="input-wrap" style={{ maxWidth: 420 }}>
              <label className="input-label" htmlFor="importar-modo-nomes">Nome de quem avaliou</label>
              <select
                id="importar-modo-nomes"
                className="input-el"
                value={modoNomes}
                onChange={(e) => setModoNomes(e.currentTarget.value as ModoNomes)}
                disabled={importando != null}
              >
                <option value="sem-nome">Gerar nomes só para quem veio sem nome</option>
                <option value="todos">Gerar nomes para todas</option>
                <option value="nunca">Manter como veio (sem nome vira “Cliente”)</option>
              </select>
              <span className="input-hint">
                Exemplos:{' '}
                {pacote.avaliacoes
                  .slice(0, 3)
                  .map((a) => nomeParaAvaliacao(a, pacote.origem, modoNomes))
                  .join(', ')}
                . Dá para mudar depois, editando a avaliação.
              </span>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Button size="sm" onClick={() => void handleImportar()} disabled={importando != null}>
              {importando
                ? `Importando ${importando.feitas}/${importando.total}…`
                : `Importar ${pacote.avaliacoes.length} avaliações`}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPacote(null)} disabled={importando != null}>
              Cancelar
            </Button>
            </div>
          </div>
        ) : (
          <div>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FileArchive size={16} />}
              onClick={() => zipRef.current?.click()}
            >
              Escolher .zip de avaliações
            </Button>
          </div>
        )}
        {importMsg && <Alert variant="success">{importMsg}</Alert>}
      </div>

      <div
        ref={formRef}
        style={{
          border: `1px solid ${editando ? '#ff6900' : 'var(--color-border)'}`,
          borderRadius: 12,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          scrollMarginTop: 80,
        }}
      >
        <strong>{editando ? `Editar avaliação de ${editando.cliente_nome}` : 'Adicionar avaliação manual'}</strong>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }} className="grid-mobile-1">
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
            <div style={{ flex: 1 }}>
              <Input
                label="Nome de quem avaliou"
                value={nome}
                onChange={(e) => setNome(e.currentTarget.value)}
                placeholder="Ex: Maria S."
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              title="Gerar um nome"
              onClick={() => setNome(gerarNome(crypto.randomUUID()))}
            >
              Gerar nome
            </Button>
          </div>
          <Input
            label="Data"
            type="date"
            value={data}
            max={hojeIso()}
            onChange={(e) => setData(e.currentTarget.value)}
          />
        </div>
        <div className="input-wrap">
          <span className="input-label">Nota</span>
          <StarsInput value={nota} onChange={setNota} />
        </div>
        <div className="input-wrap">
          <label className="input-label" htmlFor="produto-avaliacao-comentario">Comentário</label>
          <textarea
            id="produto-avaliacao-comentario"
            className="input-el"
            rows={3}
            value={comentario}
            onChange={(e) => setComentario(e.currentTarget.value)}
            placeholder="O que o cliente achou do produto (opcional)"
            style={{ width: '100%', resize: 'vertical' }}
          />
        </div>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept={PRODUTO_MIDIA_ACCEPT}
            multiple
            hidden
            onChange={(e) => void handlePickFiles(e.target.files)}
          />
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<ImagePlus size={16} />}
            disabled={uploading || draftMidias.length >= MAX_AVALIACAO_MIDIAS}
            onClick={() => fileRef.current?.click()}
          >
            {uploading ? 'Enviando…' : 'Adicionar fotos ou vídeo'}
          </Button>
          <span className="input-hint" style={{ marginLeft: 10 }}>
            Até {MAX_AVALIACAO_MIDIAS} arquivos · máx. {MAX_AVALIACAO_VIDEOS} vídeo
          </span>
          {draftMidias.length > 0 ? (
            <div className="loja-galaxy-pdp-reviews-midias">
              {draftMidias.map((m, i) => (
                <ReviewMidiaThumb
                  key={m.localId}
                  midia={m}
                  onOpen={() => setLightbox({ midias: draftPreview, index: i })}
                  onRemove={() => setDraftMidias((prev) => prev.filter((x) => x.localId !== m.localId))}
                />
              ))}
            </div>
          ) : null}
        </div>
        {error && <Alert variant="error">{error}</Alert>}
        <div style={{ display: 'flex', gap: 8 }}>
          <Button onClick={() => void handleAdd()} disabled={saving || uploading}>
            {saving ? 'Salvando…' : editando ? 'Salvar alterações' : 'Adicionar avaliação'}
          </Button>
          {editando ? (
            <Button variant="ghost" onClick={limparForm} disabled={saving}>
              Cancelar edição
            </Button>
          ) : null}
        </div>
      </div>

      <h4 style={{ margin: '24px 0 8px' }}>
        Avaliações publicadas {avaliacoes.length > 0 ? `(${avaliacoes.length})` : ''}
      </h4>
      {loading ? (
        <p className="input-hint">Carregando…</p>
      ) : avaliacoes.length === 0 ? (
        <p className="input-hint">Nenhuma avaliação neste produto ainda.</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {avaliacoes.map((a) => {
            const midias = parseLojaOnlineAvaliacaoMidias(a.midias_json)
            return (
              <li
                key={a.id}
                style={{
                  border: '1px solid var(--color-border)',
                  borderRadius: 10,
                  padding: '10px 12px',
                  display: 'flex',
                  gap: 12,
                  alignItems: 'flex-start',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong>{a.cliente_nome}</strong>
                    <span style={{ color: '#ff6900' }}>{'★'.repeat(a.nota)}{'☆'.repeat(5 - a.nota)}</span>
                    <span className="input-hint">
                      {new Date(a.created_at).toLocaleDateString('pt-BR')} ·{' '}
                      {a.cliente_id ? 'Cliente da loja' : 'Manual'}
                    </span>
                  </div>
                  {a.comentario && <p style={{ margin: '4px 0 0' }}>{a.comentario}</p>}
                  {midias.length > 0 ? (
                    <div className="loja-galaxy-pdp-reviews-midias">
                      {midias.map((m, i) => (
                        <ReviewMidiaThumb
                          key={`${a.id}-${m.url}`}
                          midia={m}
                          onOpen={() => setLightbox({ midias, index: i })}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Editar avaliação"
                  title="Editar avaliação"
                  onClick={() => iniciarEdicao(a)}
                >
                  <Pencil size={16} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Excluir avaliação"
                  title="Excluir avaliação"
                  onClick={() => setDeleteTarget(a)}
                >
                  <Trash2 size={16} />
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      {createPortal(
        <>
          <ConfirmDialog
            open={deleteTarget != null}
            onClose={() => setDeleteTarget(null)}
            onConfirm={handleDelete}
            title="Excluir avaliação"
            message={`Excluir a avaliação de ${deleteTarget?.cliente_nome ?? ''}? Ela some da loja online.`}
            confirmLabel="Excluir"
            variant="danger"
            loading={deleting}
          />
          {lightbox ? (
            <MidiaLightbox
              midias={lightbox.midias}
              index={lightbox.index}
              onClose={() => setLightbox(null)}
              onIndex={(i) => setLightbox((cur) => (cur ? { ...cur, index: i } : null))}
            />
          ) : null}
        </>,
        document.body
      )}
    </div>
  )
}
