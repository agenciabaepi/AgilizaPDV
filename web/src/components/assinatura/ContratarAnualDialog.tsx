import { useEffect, useState } from 'react'
import { Alert, Button, Dialog } from '../ui'
import {
  buscarTermosAnual,
  contratarAnual,
  type CheckoutAnual,
  type FormaPagamentoAnual,
  type TermosAnual,
} from '../../lib/plano-anual'
import type { PlanoId } from '../../lib/planos'

type Props = {
  empresaId: string
  planoId: PlanoId
  forma: FormaPagamentoAnual
  onClose: () => void
  onContratado: (c: CheckoutAnual) => void
}

/** Termos do Plano Anual com aceite obrigatório. */
export function ContratarAnualDialog({ empresaId, planoId, forma, onClose, onContratado }: Props) {
  const [termos, setTermos] = useState<TermosAnual | null>(null)
  const [aceito, setAceito] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vivo = true
    buscarTermosAnual(empresaId, planoId, forma)
      .then((r) => vivo && setTermos(r.termos))
      .catch((e: Error) => vivo && setErro(e.message))
    return () => {
      vivo = false
    }
  }, [empresaId, planoId, forma])

  const confirmar = async () => {
    if (!termos || !aceito) return
    setEnviando(true)
    setErro('')
    try {
      onContratado(await contratarAnual(empresaId, planoId, forma, termos.hash))
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível contratar.')
      setEnviando(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={termos?.titulo ?? 'Termos do Plano Anual'}
      size="wide"
      closeOnBackdropClick={!enviando}
      closeOnEscape={!enviando}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={enviando}>
            Voltar
          </Button>
          <Button onClick={() => void confirmar()} disabled={!termos || !aceito || enviando}>
            {enviando ? 'Gerando cobrança…' : 'Aceitar e ir para o pagamento'}
          </Button>
        </>
      }
    >
      {!termos && !erro && <p>Carregando termos…</p>}
      {termos && (
        <>
          <div className="anual-termos" tabIndex={0} role="document" aria-label={termos.titulo}>
            <p>{termos.partes}</p>
            {termos.clausulas.map((c) => (
              <section key={c.titulo}>
                <h3>{c.titulo}</h3>
                <p>{c.texto}</p>
              </section>
            ))}
          </div>
          <label className="anual-aceite">
            <input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} />
            <span>
              Li e aceito os Termos do Plano Anual, incluindo a fidelidade de 12 meses e a multa por cancelamento antecipado.
              <small>Registramos data, hora, IP e usuário deste aceite.</small>
            </span>
          </label>
        </>
      )}
      {erro && <Alert variant="error">{erro}</Alert>}
    </Dialog>
  )
}
