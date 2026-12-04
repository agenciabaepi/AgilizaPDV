import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'

export type OpcaoFiltro = { value: string; label: string }

type Props = {
  /** Nome do filtro, mostrado quando nada está marcado (ex.: "Forma de pagamento"). */
  rotulo: string
  opcoes: OpcaoFiltro[]
  selecionados: string[]
  onChange: (valores: string[]) => void
}

function semAcento(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** Filtro em lista suspensa com caixas de marcar: dá para escolher mais de uma opção (ex.: Pix e Débito). */
export function FiltroMultiplo({ rotulo, opcoes, selecionados, onChange }: Props) {
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const caixaRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => {
      if (caixaRef.current && !caixaRef.current.contains(e.target as Node)) setAberto(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(false)
    }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [aberto])

  useEffect(() => {
    if (!aberto) setBusca('')
  }, [aberto])

  const comBusca = opcoes.length > 8
  const visiveis = useMemo(() => {
    const t = semAcento(busca.trim())
    return t ? opcoes.filter((o) => semAcento(o.label).includes(t)) : opcoes
  }, [opcoes, busca])

  const alternar = (v: string) =>
    onChange(selecionados.includes(v) ? selecionados.filter((x) => x !== v) : [...selecionados, v])

  const nomesMarcados = opcoes.filter((o) => selecionados.includes(o.value)).map((o) => o.label)
  const texto =
    nomesMarcados.length === 0
      ? rotulo
      : nomesMarcados.length <= 2
        ? nomesMarcados.join(', ')
        : `${rotulo} (${nomesMarcados.length})`

  return (
    <div className="filtro-multiplo" ref={caixaRef}>
      <button
        type="button"
        className={`input-el filtro-multiplo-botao${selecionados.length > 0 ? ' filtro-multiplo-botao--ativo' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        title={nomesMarcados.length > 0 ? `${rotulo}: ${nomesMarcados.join(', ')}` : rotulo}
        onClick={() => setAberto((a) => !a)}
      >
        <span className="filtro-multiplo-texto">{texto}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {aberto && (
        <div className="filtro-multiplo-painel">
          {comBusca && (
            <div className="filtro-multiplo-busca">
              <Search size={13} aria-hidden="true" />
              <input
                autoFocus
                placeholder="Buscar…"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                aria-label={`Buscar em ${rotulo}`}
              />
            </div>
          )}
          <ul role="listbox" aria-multiselectable="true" aria-label={rotulo}>
            {visiveis.length === 0 ? (
              <li className="filtro-multiplo-vazio">{opcoes.length === 0 ? 'Nada no período.' : 'Nada encontrado.'}</li>
            ) : (
              visiveis.map((o) => {
                const marcado = selecionados.includes(o.value)
                return (
                  <li key={o.value} role="option" aria-selected={marcado}>
                    <button type="button" onClick={() => alternar(o.value)}>
                      <span className={`filtro-multiplo-caixa${marcado ? ' filtro-multiplo-caixa--marcada' : ''}`}>
                        {marcado && <Check size={12} />}
                      </span>
                      {o.label}
                    </button>
                  </li>
                )
              })
            )}
          </ul>
          {selecionados.length > 0 && (
            <button type="button" className="filtro-multiplo-limpar" onClick={() => onChange([])}>
              Limpar
            </button>
          )}
        </div>
      )}
    </div>
  )
}
