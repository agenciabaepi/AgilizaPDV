import { precoAnual } from '../../lib/plano-anual'

export type FormatoPlano = 'mensal' | 'anual'

const formatCurrency = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Seletor único que troca o preço de todos os planos entre mensal e anual. */
export function SeletorFormato({ formato, onChange }: { formato: FormatoPlano; onChange: (f: FormatoPlano) => void }) {
  return (
    <div className="seletor-formato" role="group" aria-label="Formato do plano">
      <button type="button" aria-pressed={formato === 'mensal'} onClick={() => onChange('mensal')}>
        Mensal
      </button>
      <button type="button" aria-pressed={formato === 'anual'} onClick={() => onChange('anual')}>
        Anual <span className="selo-desconto">20% OFF</span>
      </button>
    </div>
  )
}

export function PrecoPlano({ valor, formato }: { valor: number; formato: FormatoPlano }) {
  const anual = precoAnual(valor)
  return (
    <span className="preco-plano">
      <span className="preco-plano__valor">
        {formato === 'anual' && <span>12x de</span>}
        <strong>{formatCurrency(formato === 'anual' ? anual.mensal : valor)}</strong>
        {formato === 'mensal' && <span>/mês</span>}
      </span>
      <small>
        {formato === 'anual' ? `${formatCurrency(anual.total)} por 12 meses` : 'Sem fidelidade'}
      </small>
    </span>
  )
}
