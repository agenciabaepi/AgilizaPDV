import { useEffect, useState } from 'react'
import { Pencil } from 'lucide-react'
import { Button, Dialog } from '../ui'
import { fetchLojaOnlineCategoriasVitrine } from '../../lib/loja-online-api'
import type { LojaOnlineCategoriasCarrossel } from '../../lib/loja-online'
import type { LojaOnlineCategoria } from '../../lib/loja-online-types'
import { corDoAcervo, type CategoriaIconesConfig } from '../../lib/icones-categoria'
import { CategoriaIconeEscolha, CoresDosIcones } from './CategoriaIconeEscolha'
import { CategoriaVisual } from './LojaOnlineCategoriaCard'
import './LojaCategorias.css'

function Opcoes<T extends string>({
  titulo,
  value,
  opcoes,
  onChange,
}: {
  titulo: string
  value: T
  opcoes: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="cic-opcao">
      <span>{titulo}</span>
      <div className="cic-botoes" role="group" aria-label={titulo}>
        {opcoes.map((o) => (
          <button
            key={o.value}
            type="button"
            className={value === o.value ? 'is-ativo' : ''}
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Visual da faixa de categorias, com prévia igual à da loja. */
export function LojaCategoriasVisualEditor({
  empresaId,
  carrossel,
  ids,
  corLoja,
  value,
  onChange,
}: {
  empresaId: string
  carrossel: LojaOnlineCategoriasCarrossel
  ids: string[]
  corLoja: string
  value: CategoriaIconesConfig
  onChange: (v: CategoriaIconesConfig) => void
}) {
  const [categorias, setCategorias] = useState<LojaOnlineCategoria[] | null>(null)
  const [editando, setEditando] = useState<LojaOnlineCategoria | null>(null)
  const [imagem, setImagem] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [versao, setVersao] = useState(0)
  const idsKey = ids.join(',')
  const set = (p: Partial<CategoriaIconesConfig>) => onChange({ ...value, ...p })
  const corAtual = value.cor === 'loja' ? corDoAcervo(corLoja) : value.cor

  useEffect(() => {
    if (!empresaId) return
    let vivo = true
    fetchLojaOnlineCategoriasVitrine(empresaId, carrossel, idsKey ? idsKey.split(',') : [])
      .then((l) => vivo && setCategorias(l))
      .catch(() => vivo && setCategorias([]))
    return () => {
      vivo = false
    }
  }, [empresaId, carrossel, idsKey, versao])

  const abrir = (c: LojaOnlineCategoria) => {
    setErro('')
    setImagem(c.imagem ?? '')
    setEditando(c)
  }

  const salvar = async () => {
    if (!editando) return
    setSalvando(true)
    setErro('')
    try {
      const salva = await window.electronAPI?.categorias?.update(
        editando.id,
        { imagem: imagem || null } as Parameters<NonNullable<typeof window.electronAPI>['categorias']['update']>[1]
      )
      if (!salva) throw new Error('A categoria não foi salva. Tente de novo.')
      const nova = (salva as { imagem?: string | null }).imagem ?? null
      setCategorias((l) => l?.map((c) => (c.id === editando.id ? { ...c, imagem: nova } : c)) ?? l)
      setVersao((v) => v + 1)
      setEditando(null)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="cic-editor">
      <p className="loja-online-subsection-title">Visual das categorias</p>
      <div className="cic-opcoes">
        <Opcoes
          titulo="Fundo"
          value={value.fundo}
          opcoes={[
            { value: 'sem', label: 'Sem fundo' },
            { value: 'circulo', label: 'Círculo' },
          ]}
          onChange={(fundo) => set({ fundo })}
        />
        {value.fundo === 'circulo' ? (
          <label className="cic-opcao">
            <span>Cor do círculo</span>
            <input type="color" value={value.corFundo} onChange={(e) => set({ corFundo: e.target.value })} />
          </label>
        ) : null}
        <Opcoes
          titulo="Tamanho"
          value={value.tamanho}
          opcoes={[
            { value: 'medio', label: 'Médio' },
            { value: 'grande', label: 'Grande' },
          ]}
          onChange={(tamanho) => set({ tamanho })}
        />
        <div className="cic-opcao">
          <span>Cor dos ícones automáticos</span>
          <CoresDosIcones value={corAtual} onChange={(cor) => set({ cor })} />
        </div>
      </div>
      <label className="cic-auto">
        <input type="checkbox" checked={value.automatico} onChange={(e) => set({ automatico: e.target.checked })} />
        Usar um ícone 3D automático nas categorias sem imagem
      </label>

      <p className="loja-online-hint">Clique em uma categoria para trocar o ícone. A troca do ícone é salva na hora.</p>
      {categorias === null ? (
        <p className="loja-online-hint">Carregando categorias...</p>
      ) : categorias.length === 0 ? (
        <p className="loja-online-hint">Nenhuma categoria na faixa. Escolha acima o que aparece.</p>
      ) : (
        <div className="cic-previa">
          {categorias.map((c) => (
            <button key={c.id} type="button" className="cic-previa-item" onClick={() => abrir(c)} title={c.path}>
              <CategoriaVisual categoria={c} config={value} corLoja={corLoja} />
              <span className="cic-previa-lapis" aria-hidden><Pencil size={13} /></span>
            </button>
          ))}
        </div>
      )}

      <Dialog
        open={editando !== null}
        onClose={() => !salvando && setEditando(null)}
        size="wide"
        title={editando ? `Ícone de ${editando.nome}` : 'Ícone'}
        footer={
          <>
            <Button type="button" variant="secondary" disabled={salvando} onClick={() => setEditando(null)}>
              Cancelar
            </Button>
            <Button type="button" disabled={salvando} onClick={() => void salvar()}>
              {salvando ? 'Salvando...' : 'Salvar ícone'}
            </Button>
          </>
        }
      >
        {editando ? (
          <>
            <div className="cic-atual">
              <CategoriaVisual categoria={{ ...editando, imagem: imagem || null }} config={value} corLoja={corLoja} />
              {imagem ? (
                <Button type="button" variant="secondary" size="sm" onClick={() => setImagem('')}>
                  {value.automatico ? 'Voltar ao automático' : 'Remover imagem'}
                </Button>
              ) : (
                <p>{value.automatico ? 'Ícone automático, escolhido pelo nome.' : 'Sem imagem.'}</p>
              )}
            </div>
            <CategoriaIconeEscolha
              key={editando.id}
              nome={editando.nome}
              imagem={imagem}
              empresaId={empresaId}
              categoriaId={editando.id}
              corInicial={corAtual}
              onChange={setImagem}
            />
            {erro ? <p className="cic-erro" role="alert">{erro}</p> : null}
          </>
        ) : null}
      </Dialog>
    </div>
  )
}
