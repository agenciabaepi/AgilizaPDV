import { useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2 } from 'lucide-react'
import {
  LOJA_ONLINE_MARCAS_TITULO_PADRAO,
  type LojaOnlineMarcaItem,
  type LojaOnlineMarcasConfig,
} from '../../lib/loja-online-marcas'

export type MarcasEditorMarca = { id: string; nome: string; ativo?: number | boolean | null }

const LOGO_MAX_BYTES = 2 * 1024 * 1024

function lerLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Arquivo inválido. Use PNG, JPG, WebP ou SVG.'))
      return
    }
    if (file.size > LOGO_MAX_BYTES) {
      reject(new Error('Logo muito grande. Use uma imagem de até 2 MB.'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Erro ao ler a imagem.'))
    reader.readAsDataURL(file)
  })
}

function LogoSlot({
  item,
  onChange,
  onErro,
}: {
  item: LojaOnlineMarcaItem
  onChange: (logo: string | null) => void
  onErro: (msg: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div className="loja-marcas-editor-logo">
      <button
        type="button"
        className={`loja-marcas-editor-logo-btn${item.logo ? ' has-logo' : ''}`}
        onClick={() => inputRef.current?.click()}
        title={item.logo ? 'Trocar logo' : 'Enviar logo'}
      >
        {item.logo ? (
          <img src={item.logo} alt={`Logo ${item.nome}`} />
        ) : (
          <>
            <ImagePlus size={18} />
            <span>Enviar logo</span>
          </>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          lerLogo(file)
            .then(onChange)
            .catch((err: Error) => onErro(err.message))
        }}
      />
    </div>
  )
}

/** Editor do carrossel "Marcas que trabalhamos" (Configurações da loja › Marcas). */
export function LojaOnlineMarcasEditor({
  value,
  onChange,
  marcas,
  carregando,
}: {
  value: LojaOnlineMarcasConfig
  onChange: (next: LojaOnlineMarcasConfig) => void
  marcas: MarcasEditorMarca[]
  carregando?: boolean
}) {
  const [adicionarId, setAdicionarId] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const escolhidas = useMemo(() => new Set(value.itens.map((i) => i.marca_id)), [value.itens])
  const disponiveis = marcas.filter((m) => !escolhidas.has(m.id) && m.ativo !== 0 && m.ativo !== false)
  const nomeAtual = useMemo(() => new Map(marcas.map((m) => [m.id, m.nome])), [marcas])
  const semLogo = value.itens.filter((i) => !i.logo).length

  const patch = (partial: Partial<LojaOnlineMarcasConfig>) => onChange({ ...value, ...partial })
  const patchItem = (index: number, partial: Partial<LojaOnlineMarcaItem>) =>
    patch({ itens: value.itens.map((it, i) => (i === index ? { ...it, ...partial } : it)) })

  const mover = (index: number, delta: number) => {
    const alvo = index + delta
    if (alvo < 0 || alvo >= value.itens.length) return
    const itens = [...value.itens]
    ;[itens[index], itens[alvo]] = [itens[alvo], itens[index]]
    patch({ itens })
  }

  const adicionar = () => {
    const marca = marcas.find((m) => m.id === adicionarId)
    if (!marca) return
    patch({ itens: [...value.itens, { marca_id: marca.id, nome: marca.nome, logo: null }] })
    setAdicionarId('')
  }

  return (
    <div className="loja-marcas-editor">
      <label className="loja-online-toggle">
        <input type="checkbox" checked={value.ativo} onChange={(e) => patch({ ativo: e.target.checked })} />
        <span>Mostrar carrossel de marcas na home</span>
      </label>

      <label className="loja-marcas-editor-titulo">
        <span>Título da seção</span>
        <input
          className="input-el"
          value={value.titulo}
          placeholder={LOJA_ONLINE_MARCAS_TITULO_PADRAO}
          onChange={(e) => patch({ titulo: e.currentTarget.value })}
          maxLength={60}
        />
      </label>

      {erro ? (
        <p className="loja-marcas-editor-erro" role="alert">
          {erro}
        </p>
      ) : null}

      {value.itens.length === 0 ? (
        <p className="loja-online-hint">Nenhuma marca adicionada ainda. Escolha abaixo as marcas que vão aparecer.</p>
      ) : (
        <ul className="loja-marcas-editor-list">
          {value.itens.map((item, index) => (
            <li key={item.marca_id} className="loja-marcas-editor-item">
              <LogoSlot
                item={item}
                onChange={(logo) => {
                  setErro(null)
                  patchItem(index, { logo })
                }}
                onErro={setErro}
              />
              <div className="loja-marcas-editor-nome">
                <strong>{nomeAtual.get(item.marca_id) ?? item.nome}</strong>
                {!item.logo ? <span className="loja-marcas-editor-aviso">Sem logo — não aparece na loja</span> : null}
              </div>
              <div className="loja-marcas-editor-acoes">
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => mover(index, -1)} disabled={index === 0} aria-label="Subir">
                  <ArrowUp size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => mover(index, 1)}
                  disabled={index === value.itens.length - 1}
                  aria-label="Descer"
                >
                  <ArrowDown size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm is-danger"
                  onClick={() => patch({ itens: value.itens.filter((_, i) => i !== index) })}
                  aria-label="Tirar marca do carrossel"
                  title="Tirar do carrossel"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="loja-marcas-editor-add">
        <select
          className="input-el"
          value={adicionarId}
          onChange={(e) => setAdicionarId(e.target.value)}
          disabled={carregando || disponiveis.length === 0}
        >
          <option value="">
            {carregando
              ? 'Carregando marcas…'
              : disponiveis.length === 0
                ? marcas.length === 0
                  ? 'Nenhuma marca cadastrada'
                  : 'Todas as marcas já foram adicionadas'
                : 'Escolha uma marca…'}
          </option>
          {disponiveis.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn--secondary btn--sm" onClick={adicionar} disabled={!adicionarId}>
          <Plus size={16} /> Adicionar
        </button>
      </div>

      {value.ativo && value.itens.length > 0 && semLogo > 0 ? (
        <p className="loja-online-hint">
          {semLogo === 1 ? '1 marca está' : `${semLogo} marcas estão`} sem logo e não aparece
          {semLogo === 1 ? '' : 'm'} na loja até você enviar.
        </p>
      ) : null}
    </div>
  )
}
