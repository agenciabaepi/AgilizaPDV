import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, CampoNumero, Dialog, Input } from './ui'
import { dataPrimeiraParcela, gerarParcelas, hojeLocal, type PrimeiraParcela, type VendaPrazoConfig } from '../lib/parcelas'

export type Parcelamento = { quantidade: number; primeira: string }

type Props = {
  open: boolean
  onClose: () => void
  total: number
  clienteNome: string
  config: VendaPrazoConfig
  /** Preenchido quando a pessoa volta para alterar. */
  atual: Parcelamento | null
  onConfirmar: (p: Parcelamento) => void
}

const moeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dataBr = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR')
const mesDe = (iso: string) => iso.slice(0, 7)

export function PdvParcelasDialog({ open, onClose, total, clienteNome, config, atual, onConfirmar }: Props) {
  const [quantidade, setQuantidade] = useState<number | null>(1)
  const [primeira, setPrimeira] = useState('')
  const hoje = hojeLocal()
  const max = Math.max(1, config.max_parcelas)

  useEffect(() => {
    if (!open) return
    setQuantidade(atual?.quantidade ?? 1)
    setPrimeira(atual?.primeira ?? dataPrimeiraParcela(config.primeira_parcela))
    // Só ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const n = Math.min(max, quantidade ?? 0)
  const dataOk = /^\d{4}-\d{2}-\d{2}$/.test(primeira) && primeira >= hoje
  const parcelas = useMemo(() => (n >= 1 && dataOk ? gerarParcelas(total, n, primeira) : []), [n, dataOk, primeira, total])
  const valorBaixo = parcelas.some((p) => p.valor < 0.01)
  const quando: PrimeiraParcela | null = !dataOk ? null : mesDe(primeira) === mesDe(hoje) ? 'neste_mes' : 'mes_seguinte'
  const rapidas = [1, 2, 3, 4, 5, 6, 10, 12].filter((x) => x <= max)

  const confirmar = () => {
    if (!parcelas.length || valorBaixo) return
    onConfirmar({ quantidade: n, primeira })
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Venda a prazo"
      className="pdv-dialog"
      closeOnBackdropClick={false}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="pdv-parcelas" disabled={!parcelas.length || valorBaixo}>
            Confirmar {n > 0 ? `${n}x` : ''}
          </Button>
        </>
      }
    >
      <form
        id="pdv-parcelas"
        className="pdv-form-rapido"
        onSubmit={(e) => {
          e.preventDefault()
          confirmar()
        }}
      >
        <p className="pdv-parcelas-resumo">
          <span>{clienteNome}</span>
          <strong>{moeda(total)}</strong>
        </p>

        {max > 1 && (
          <div>
            <span className="input-label">Em quantas parcelas?</span>
            <div className="pdv-opcoes">
              {rapidas.map((x) => (
                <button
                  key={x}
                  type="button"
                  className={`pdv-opcao${quantidade === x ? ' pdv-opcao--ativa' : ''}`}
                  aria-pressed={quantidade === x}
                  onClick={() => setQuantidade(x)}
                >
                  {x}x
                </button>
              ))}
              <CampoNumero
                aria-label="Outra quantidade de parcelas"
                className="pdv-opcao-campo"
                casas={0}
                min={1}
                max={max}
                valor={quantidade}
                onValor={setQuantidade}
              />
            </div>
          </div>
        )}

        <div>
          <span className="input-label">{n > 1 ? 'Quando paga a primeira?' : 'Quando vence?'}</span>
          <div className="pdv-opcoes pdv-opcoes--duas">
            {(['neste_mes', 'mes_seguinte'] as const).map((q) => (
              <button
                key={q}
                type="button"
                className={`pdv-opcao${quando === q ? ' pdv-opcao--ativa' : ''}`}
                aria-pressed={quando === q}
                onClick={() => setPrimeira(dataPrimeiraParcela(q))}
              >
                {q === 'neste_mes' ? 'Ainda neste mês' : 'No mês que vem'}
              </button>
            ))}
          </div>
        </div>

        <Input
          label={n > 1 ? 'Data da primeira parcela' : 'Data do vencimento'}
          type="date"
          min={hoje}
          value={primeira}
          onChange={(e) => setPrimeira(e.currentTarget.value)}
          hint={n > 1 ? 'As outras vencem no mesmo dia dos meses seguintes.' : undefined}
        />

        {!dataOk && primeira && <Alert variant="error">Escolha uma data de hoje em diante.</Alert>}
        {valorBaixo && <Alert variant="error">O valor é pequeno demais para tantas parcelas.</Alert>}

        {parcelas.length > 1 && !valorBaixo && (
          <ol className="pdv-parcelas-lista">
            {parcelas.map((p, i) => (
              <li key={p.vencimento}>
                <span>
                  {i + 1}ª · {dataBr(p.vencimento)}
                </span>
                <strong>{moeda(p.valor)}</strong>
              </li>
            ))}
          </ol>
        )}
      </form>
    </Dialog>
  )
}
