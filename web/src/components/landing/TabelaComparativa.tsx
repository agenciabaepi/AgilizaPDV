import type { ReactNode } from 'react'
import { Check, Minus } from 'lucide-react'
import type { PlanoDef, PlanoId } from '../../lib/planos'
import { COMPARATIVO } from '../../lib/planos-detalhes'

type Props = {
  planos: PlanoDef[]
  /** Plano com a coluna realçada. */
  realce?: PlanoId
  /** Texto abaixo do nome do plano, como o preço. */
  legenda?: (p: PlanoDef) => ReactNode
}

/** Tabela "Compare os planos", usada na página inicial e na página de cada plano. O visual vem de quem a usa. */
export function TabelaComparativa({ planos, realce, legenda }: Props) {
  const classe = (p: PlanoDef) => (p.id === realce ? 'is-atual' : undefined)
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Recurso</th>
          {planos.map((p) => (
            <th key={p.id} scope="col" className={classe(p)}>
              {p.nome}
              {legenda && <small>{legenda(p)}</small>}
            </th>
          ))}
        </tr>
      </thead>
      {COMPARATIVO.map((g) => (
        <tbody key={g.grupo}>
          <tr className="plano-detalhe__linha-grupo">
            <th scope="rowgroup" colSpan={planos.length + 1}>
              {g.grupo}
            </th>
          </tr>
          {g.linhas.map((l) => (
            <tr key={l.nome}>
              <th scope="row">{l.nome}</th>
              {planos.map((p) => (
                <td key={p.id} className={classe(p)}>
                  {l.planos.includes(p.id) ? (
                    <Check size={18} strokeWidth={2.5} role="img" aria-label="Incluído" />
                  ) : (
                    <Minus size={18} role="img" aria-label="Não incluído" className="is-ausente" />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  )
}
