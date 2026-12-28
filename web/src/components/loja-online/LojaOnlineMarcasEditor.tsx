import { useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ImagePlus, Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  LOJA_ONLINE_MARCAS_TITULO_PADRAO,
  logoAutomaticoDaMarca,
  lojaOnlineMarcasLista,
  type LojaOnlineMarcaDaLoja,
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
  automatico,
  onChange,
  onErro,
}: {
  item: LojaOnlineMarcaItem
  automatico: string | null
  onChange: (logo: string | null) => void
  onErro: (msg: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const logo = item.logo ?? automatico
  return (
    <div className="loja-marcas-editor-logo">
      <button
        type="button"
        className={`loja-marcas-editor-logo-btn${logo ? ' has-logo' : ''}`}
        onClick={() => inputRef.current?.click()}
        title={logo ? 'Trocar logo' : 'Enviar logo'}
      >
        {logo ? (
          <img src={logo} alt={`Logo ${item.nome}. Clique para trocar`} />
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
  daLoja,
  carregando,
}: {
  value: LojaOnlineMarcasConfig
  onChange: (next: LojaOnlineMarcasConfig) => void
  marcas: MarcasEditorMarca[]
  /** Marcas que têm produto publicado na loja. */
  daLoja: LojaOnlineMarcaDaLoja[]
  carregando?: boolean
}) {
  const [adicionarId, setAdicionarId] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const nomeAtual = useMemo(() => new Map([...daLoja, ...marcas].map((m) => [m.id, m.nome])), [daLoja, marcas])
  const comProduto = useMemo(() => new Set(daLoja.map((m) => m.id)), [daLoja])
  const lista = useMemo(() => lojaOnlineMarcasLista(value, daLoja), [value, daLoja])
  const naLista = new Set(lista.map((i) => i.marca_id))
  const disponiveis = marcas.filter((m) => !naLista.has(m.id) && m.ativo !== 0 && m.ativo !== false)

  const nomeDe = (item: LojaOnlineMarcaItem) => nomeAtual.get(item.marca_id) ?? item.nome
  const patch = (partial: Partial<LojaOnlineMarcasConfig>) => onChange({ ...value, ...partial })

  const trocarLogo = (item: LojaOnlineMarcaItem, logo: string | null) => {
    setErro(null)
    const novo = { ...item, nome: nomeDe(item), logo }
    // Marca automática passa a ter registro próprio; as que vêm antes dela vão junto, para não mudar a ordem.
    const existe = value.itens.some((i) => i.marca_id === item.marca_id)
    const base = existe ? value.itens : lista.slice(0, lista.indexOf(item) + 1)
    patch({ itens: base.map((i) => (i.marca_id === item.marca_id ? novo : i)) })
  }

  const mover = (index: number, delta: number) => {
    const alvo = index + delta
    if (alvo < 0 || alvo >= lista.length) return
    const itens = [...lista]
    ;[itens[index], itens[alvo]] = [itens[alvo], itens[index]]
    // Só fixa a posição até onde mexeu: marcas novas continuam entrando sozinhas no fim.
    patch({ itens: itens.slice(0, Math.max(value.itens.length, index + 1, alvo + 1)) })
  }

  const remover = (id: string) =>
    patch({
      itens: value.itens.filter((i) => i.marca_id !== id),
      ocultas: value.ocultas.includes(id) ? value.ocultas : [...value.ocultas, id],
    })

  const adicionar = () => {
    const marca = marcas.find((m) => m.id === adicionarId)
    if (!marca) return
    patch({
      itens: [...value.itens, { marca_id: marca.id, nome: marca.nome, logo: null }],
      ocultas: value.ocultas.filter((id) => id !== marca.id),
    })
    setAdicionarId('')
  }

  return (
    <div className="loja-marcas-editor">
      <label className="loja-online-toggle">
        <input type="checkbox" checked={value.ativo} onChange={(e) => patch({ ativo: e.target.checked })} />
        <span>Mostrar carrossel de marcas na home</span>
      </label>
      <label className="loja-online-toggle">
        <input type="checkbox" checked={value.automatico} onChange={(e) => patch({ automatico: e.target.checked })} />
        <span>Incluir automaticamente as marcas dos produtos da loja</span>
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

      {lista.length === 0 ? (
        <p className="loja-online-hint">
          {carregando ? 'Carregando marcas…' : 'Nenhuma marca por aqui ainda. Informe a marca nos produtos ou adicione abaixo.'}
        </p>
      ) : (
        <ul className="loja-marcas-editor-list">
          {lista.map((item, index) => {
            const nome = nomeDe(item)
            const automatico = logoAutomaticoDaMarca(nome)
            const aviso = item.logo
              ? null
              : !automatico
                ? 'Sem logo: envie um para aparecer na loja'
                : !carregando && !comProduto.has(item.marca_id)
                  ? 'Sem produto na loja: não aparece'
                  : null
            return (
              <li key={item.marca_id} className="loja-marcas-editor-item">
                <LogoSlot
                  item={item}
                  automatico={automatico}
                  onChange={(logo) => trocarLogo(item, logo)}
                  onErro={setErro}
                />
                <div className="loja-marcas-editor-nome">
                  <strong>{nome}</strong>
                  {aviso ? (
                    <span className="loja-marcas-editor-aviso">{aviso}</span>
                  ) : (
                    <span className="loja-marcas-editor-origem">
                      {item.logo ? 'Logo enviado por você' : 'Logo automático. Toque nele para trocar'}
                    </span>
                  )}
                </div>
                <div className="loja-marcas-editor-acoes">
                  {item.logo && automatico ? (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => trocarLogo(item, null)}
                      aria-label={`Voltar ao logo automático de ${nome}`}
                      title="Voltar ao logo automático"
                    >
                      <RotateCcw size={16} />
                    </button>
                  ) : null}
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => mover(index, -1)} disabled={index === 0} aria-label={`Subir ${nome}`}>
                    <ArrowUp size={16} />
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => mover(index, 1)}
                    disabled={index === lista.length - 1}
                    aria-label={`Descer ${nome}`}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm is-danger"
                    onClick={() => remover(item.marca_id)}
                    aria-label={`Remover ${nome} do carrossel`}
                    title="Remover do carrossel"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="loja-marcas-editor-add">
        <select
          className="input-el"
          aria-label="Marca para adicionar"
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
                  : 'Todas as marcas já estão na lista'
                : 'Adicionar outra marca ou uma removida…'}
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
    </div>
  )
}
