import { useEffect, useState } from 'react'

/** Campo com sugestões vindas do banco (clientes, produtos e serviços). */
export function BuscaSugestoes<T>({ valor, onTexto, buscar, onEscolher, chave, linha, ...props }: {
  valor: string
  onTexto: (v: string) => void
  buscar: (termo: string) => Promise<T[]>
  onEscolher: (item: T) => void
  chave: (item: T) => string
  linha: (item: T) => [string, string]
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [itens, setItens] = useState<T[]>([])
  const [aberto, setAberto] = useState(false)

  useEffect(() => {
    if (!aberto || valor.trim().length < 2) {
      setItens([])
      return
    }
    let valido = true
    const t = window.setTimeout(() => {
      buscar(valor).then((r) => valido && setItens(r)).catch(() => valido && setItens([]))
    }, 220)
    return () => {
      valido = false
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor, aberto])

  return (
    <div className="os-sugere" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAberto(false) }}>
      <input {...props} autoComplete="off" value={valor} onChange={(e) => { onTexto(e.target.value); setAberto(true) }} onKeyDown={(e) => e.key === 'Escape' && setAberto(false)} />
      {aberto && itens.length > 0 && (
        <ul>
          {itens.map((i) => (
            <li key={chave(i)}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onEscolher(i); setAberto(false) }}>
                {linha(i)[0]} <small>{linha(i)[1]}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
