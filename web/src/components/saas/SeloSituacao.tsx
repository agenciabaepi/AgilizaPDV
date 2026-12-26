import type { SaasSituacao } from '../../lib/saas-api'
import { SITUACAO_LABEL } from '../../lib/saas-formato'

export function SeloSituacao({ situacao }: { situacao: SaasSituacao }) {
  return <span className={`saas-selo saas-selo--${situacao}`}>{SITUACAO_LABEL[situacao]}</span>
}
