import type { CalculoCancelamento } from '../../lib/plano-anual'

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Conta da multa, igual para o cliente e para o painel admin. */
export function SimulacaoCancelamentoAnual({ calculo: c }: { calculo: CalculoCancelamento }) {
  return (
    <dl className="anual-simulacao">
      <div>
        <dt>
          Uso pelo preço mensal
          <small>
            {c.mesesUtilizados} {c.mesesUtilizados === 1 ? 'mês' : 'meses'} × {brl(c.valorMensalCheio)}
          </small>
        </dt>
        <dd>{brl(c.usoRecalculado)}</dd>
      </div>
      <div>
        <dt>
          Multa de 10% sobre o saldo restante
          <small>
            10% × ({c.mesesRestantes} {c.mesesRestantes === 1 ? 'mês' : 'meses'} × {brl(c.valorMensalAnual)})
          </small>
        </dt>
        <dd>{brl(c.multa)}</dd>
      </div>
      <div className="anual-simulacao__total">
        <dt>Total devido</dt>
        <dd>{brl(c.totalDevido)}</dd>
      </div>
      <div>
        <dt>Já pago</dt>
        <dd>− {brl(c.valorPago)}</dd>
      </div>
      <div className="anual-simulacao__total">
        <dt>A pagar agora</dt>
        <dd>{brl(c.valorACobrar)}</dd>
      </div>
    </dl>
  )
}
