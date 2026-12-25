import { useEffect, useState } from 'react'
import { Alert, Button, Dialog } from '../ui'
import {
  confirmarCancelamentoAnual,
  simularCancelamentoAnual,
  type SimulacaoCancelamento,
} from '../../lib/plano-anual'
import { SimulacaoCancelamentoAnual } from './SimulacaoCancelamentoAnual'

const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

type Props = { empresaId: string; onClose: () => void; onCancelado: () => void }

/** Simulação da multa antes da confirmação do cancelamento. */
export function CancelarAnualDialog({ empresaId, onClose, onCancelado }: Props) {
  const [simulacao, setSimulacao] = useState<SimulacaoCancelamento | null>(null)
  const [resultado, setResultado] = useState<{ valor: number; url: string | null } | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vivo = true
    simularCancelamentoAnual(empresaId)
      .then((s) => vivo && setSimulacao(s))
      .catch((e: Error) => vivo && setErro(e.message))
    return () => {
      vivo = false
    }
  }, [empresaId])

  const confirmar = async () => {
    if (!simulacao) return
    setEnviando(true)
    setErro('')
    try {
      const r = await confirmarCancelamentoAnual(empresaId, simulacao)
      setResultado({ valor: r.calculo.valorACobrar, url: r.multaUrl })
      onCancelado()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível cancelar.')
      // Os valores podem ter mudado (virada de mês): mostra a conta atual antes de confirmar de novo.
      simularCancelamentoAnual(empresaId).then(setSimulacao).catch(() => undefined)
    } finally {
      setEnviando(false)
    }
  }

  const c = simulacao?.calculo
  return (
    <Dialog
      open
      onClose={onClose}
      title={resultado ? 'Plano anual cancelado' : 'Cancelar plano anual'}
      closeOnBackdropClick={!enviando}
      closeOnEscape={!enviando}
      footer={
        resultado ? (
          <Button onClick={onClose}>Fechar</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={enviando}>
              Manter meu plano
            </Button>
            <Button variant="danger" onClick={() => void confirmar()} disabled={!simulacao || enviando}>
              {enviando ? 'Cancelando…' : 'Confirmar cancelamento'}
            </Button>
          </>
        )
      }
    >
      {resultado ? (
        <>
          <p>Seu plano anual foi cancelado.</p>
          {resultado.valor > 0 && resultado.url && (
            <p>
              <a className="btn btn--primary btn--md" href={resultado.url} target="_blank" rel="noopener noreferrer">
                Pagar a diferença
              </a>
            </p>
          )}
          {resultado.valor > 0 && !resultado.url && <p>Enviaremos a cobrança da diferença por e-mail.</p>}
        </>
      ) : (
        <>
          {!simulacao && !erro && <p>Calculando…</p>}
          {simulacao && c && (
            <>
              <p>
                Ao cancelar antes dos 12 meses, o desconto de 20% é perdido e há multa de 10% sobre os meses restantes.
              </p>
              <SimulacaoCancelamentoAnual calculo={c} />
              <ul className="anual-notas">
                {c.valorACobrar === 0 && c.valorPago > c.totalDevido && (
                  <li>O valor já pago cobre o total devido. Não há cobrança nem reembolso da diferença.</li>
                )}
                {c.valorACobrar > 0 && <li>A diferença será cobrada por Pix, com vencimento em 5 dias.</li>}
                {simulacao.acessoAte ? (
                  <li>Seu acesso continua até {data(simulacao.acessoAte)}.</li>
                ) : (
                  <li>O acesso será encerrado agora.</li>
                )}
                <li>Se você não cancelar, o contrato termina em {data(simulacao.fim)}, sem multa.</li>
              </ul>
            </>
          )}
          {erro && <Alert variant="error">{erro}</Alert>}
        </>
      )}
    </Dialog>
  )
}
