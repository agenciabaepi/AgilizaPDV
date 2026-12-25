import { resumoAnualDaEmpresa } from '../_lib/anual'
import { rotaAnual } from '../_lib/anual-http'

/** Contrato em vigor, contratação pendente e multa em aberto, para a tela de assinatura. */
export default rotaAnual(async ({ admin }) => ({ resumo: await resumoAnualDaEmpresa(admin.empresaId) }))
