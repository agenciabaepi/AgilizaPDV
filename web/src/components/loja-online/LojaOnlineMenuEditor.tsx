import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import type { LojaOnlineMenuConfig } from '../../lib/loja-online-menu'

/** Nó da árvore de categorias (mesmo formato de categorias.listTree). */
export type MenuEditorCategoriaNode = { id: string; nome: string; nivel: number; children?: MenuEditorCategoriaNode[] }

const NIVEL_LABEL: Record<number, string> = { 1: 'Grupo', 2: 'Categoria', 3: 'Subcategoria' }

type CategoriaPlana = { id: string; nome: string; nivel: number; caminho: string }

/** Nível pela posição na árvore (o campo `nivel` do cadastro nem sempre está preenchido). */
function achatar(nodes: MenuEditorCategoriaNode[], pai = '', profundidade = 1): CategoriaPlana[] {
  const out: CategoriaPlana[] = []
  for (const n of nodes) {
    const caminho = pai ? `${pai} › ${n.nome}` : n.nome
    out.push({ id: n.id, nome: n.nome, nivel: profundidade, caminho })
    if (n.children?.length) out.push(...achatar(n.children, caminho, profundidade + 1))
  }
  return out
}

/** Editor do menu de categorias do topo da loja. */
export function LojaOnlineMenuEditor({
  value,
  onChange,
  categoriaTree,
  menuAutomaticoIds,
}: {
  value: LojaOnlineMenuConfig
  onChange: (next: LojaOnlineMenuConfig) => void
  categoriaTree: MenuEditorCategoriaNode[]
  /** Ids que o modo automático mostra hoje; usados para preencher o personalizado na primeira vez. */
  menuAutomaticoIds?: string[] | null
}) {
  const [adicionarId, setAdicionarId] = useState('')
  const todas = useMemo(() => achatar(categoriaTree), [categoriaTree])
  const porId = useMemo(() => new Map(todas.map((c) => [c.id, c])), [todas])
  const escolhidos = new Set(value.itens.map((i) => i.categoria_id))
  const disponiveis = todas.filter((c) => !escolhidos.has(c.id))

  const patch = (partial: Partial<LojaOnlineMenuConfig>) => onChange({ ...value, ...partial })

  const setModo = (modo: LojaOnlineMenuConfig['modo']) => {
    // Ao personalizar pela primeira vez, começa com o que a loja mostra hoje para não partir do zero.
    if (modo === 'personalizado' && value.itens.length === 0) {
      const ids = menuAutomaticoIds?.length ? menuAutomaticoIds : categoriaTree.map((n) => n.id)
      patch({ modo, itens: ids.map((categoria_id) => ({ categoria_id, rotulo: null })) })
      return
    }
    patch({ modo })
  }

  const mover = (index: number, delta: number) => {
    const alvo = index + delta
    if (alvo < 0 || alvo >= value.itens.length) return
    const itens = [...value.itens]
    ;[itens[index], itens[alvo]] = [itens[alvo], itens[index]]
    patch({ itens })
  }

  const adicionar = () => {
    if (!adicionarId) return
    patch({ itens: [...value.itens, { categoria_id: adicionarId, rotulo: null }] })
    setAdicionarId('')
  }

  const previewNomes =
    value.modo === 'personalizado'
      ? value.itens
          .map((i) => i.rotulo?.trim() || porId.get(i.categoria_id)?.nome)
          .filter((n): n is string => !!n)
      : null

  return (
    <div className="loja-menu-editor">
      <div className="loja-menu-editor-modos" role="radiogroup" aria-label="Como montar o menu">
        <label className={`loja-menu-editor-modo${value.modo === 'auto' ? ' is-active' : ''}`}>
          <input
            type="radio"
            name="loja-menu-modo"
            checked={value.modo === 'auto'}
            onChange={() => setModo('auto')}
          />
          <span>
            <strong>Automático</strong>
            <small>Mostra os grupos principais que têm produtos, na ordem do cadastro.</small>
          </span>
        </label>
        <label className={`loja-menu-editor-modo${value.modo === 'personalizado' ? ' is-active' : ''}`}>
          <input
            type="radio"
            name="loja-menu-modo"
            checked={value.modo === 'personalizado'}
            onChange={() => setModo('personalizado')}
          />
          <span>
            <strong>Personalizado</strong>
            <small>Você escolhe as categorias, a ordem e o nome de cada item.</small>
          </span>
        </label>
      </div>

      <div className="loja-menu-editor-opcoes">
        <label className="loja-menu-editor-check">
          <input
            type="checkbox"
            checked={value.mostrar_todos}
            onChange={(e) => patch({ mostrar_todos: e.currentTarget.checked })}
          />
          Mostrar “Todos” no início
        </label>
        <label className="loja-menu-editor-check">
          <input
            type="checkbox"
            checked={value.mostrar_outros}
            onChange={(e) => patch({ mostrar_outros: e.currentTarget.checked })}
          />
          Mostrar “Outros” (produtos sem categoria)
        </label>
      </div>

      {value.modo === 'personalizado' && (
        <div className="loja-menu-editor-lista-wrap">
          <p className="loja-online-subsection-title" style={{ margin: '0 0 8px' }}>
            Itens do menu
          </p>
          {value.itens.length === 0 ? (
            <p className="loja-online-hint">Nenhum item ainda. Adicione categorias abaixo.</p>
          ) : (
            <ol className="loja-menu-editor-lista">
              {value.itens.map((item, index) => {
                const cat = porId.get(item.categoria_id)
                return (
                  <li key={item.categoria_id} className="loja-menu-editor-item">
                    <span className="loja-menu-editor-pos">{index + 1}</span>
                    <div className="loja-menu-editor-item-main">
                      <input
                        className="input-el"
                        value={item.rotulo ?? ''}
                        placeholder={cat?.nome ?? 'Categoria removida'}
                        aria-label={`Nome no menu para ${cat?.nome ?? 'categoria'}`}
                        onChange={(e) => {
                          const rotulo = e.currentTarget.value
                          patch({
                            itens: value.itens.map((x, i) => (i === index ? { ...x, rotulo } : x)),
                          })
                        }}
                      />
                      <small>
                        {cat
                          ? `${NIVEL_LABEL[cat.nivel] ?? 'Categoria'}: ${cat.caminho}`
                          : 'Categoria apagada ou inativa: não aparece na loja'}
                      </small>
                    </div>
                    <div className="loja-menu-editor-acoes">
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => mover(index, -1)}
                        disabled={index === 0}
                        aria-label="Subir"
                        title="Subir"
                      >
                        <ArrowUp size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => mover(index, 1)}
                        disabled={index === value.itens.length - 1}
                        aria-label="Descer"
                        title="Descer"
                      >
                        <ArrowDown size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => patch({ itens: value.itens.filter((_, i) => i !== index) })}
                        aria-label="Remover do menu"
                        title="Remover do menu"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}

          <div className="loja-menu-editor-add">
            <select
              className="input-el"
              value={adicionarId}
              onChange={(e) => setAdicionarId(e.currentTarget.value)}
              aria-label="Categoria para adicionar"
            >
              <option value="">Escolha uma categoria para adicionar…</option>
              {disponiveis.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.caminho}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={adicionar}
              disabled={!adicionarId}
            >
              <Plus size={16} /> Adicionar
            </button>
          </div>
        </div>
      )}

      <div className="loja-menu-editor-preview" aria-label="Prévia do menu">
        <span className="loja-menu-editor-preview-label">Prévia</span>
        <div className="loja-menu-editor-preview-bar">
          {value.mostrar_todos && <span className="is-active">Todos</span>}
          {previewNomes ? (
            previewNomes.map((n, i) => <span key={`${n}-${i}`}>{n}</span>)
          ) : (
            <span className="loja-menu-editor-preview-auto">Grupos com produtos (automático)</span>
          )}
          {value.mostrar_outros && <span>Outros*</span>}
        </div>
        {value.mostrar_outros && (
          <small className="loja-online-hint">* “Outros” só aparece se houver produto sem categoria.</small>
        )}
      </div>
    </div>
  )
}
