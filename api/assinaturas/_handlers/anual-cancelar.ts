import { acessoAposCancelar, contratosVigentes, encerrarContrato, simularCancelamento } from '../_lib/anual'
import { rotaAnual } from '../_lib/anual-http'

/** Sem `confirmar`: só simula. Com `confirmar`: cancela, se os valores ainda forem os da simulação. */
export default rotaAnual(async ({ corpo, admin }) => {
  const vigentes = await contratosVigentes(admin.empresaId)
  const contrato = vigentes[0]
  if (!contrato) throw new Error('Não há contrato anual em vigor.')
  if (vigentes.length > 1) {
    throw new Error('Você já contratou o próximo ciclo anual. Fale com o suporte para cancelar.')
  }
  if (corpo.confirmar !== true) {
    const calculo = await simularCancelamento(contrato)
    return { contratoId: contrato.id, fim: contrato.fim, calculo, acessoAte: acessoAposCancelar(contrato, calculo) }
  }
  const totalEsperado = Number(corpo.totalDevido)
  const cobrarEsperado = Number(corpo.valorACobrar)
  if (corpo.contratoId !== contrato.id || !Number.isFinite(totalEsperado) || !Number.isFinite(cobrarEsperado)) {
    throw new Error('Faça a simulação antes de confirmar o cancelamento.')
  }
  const r = await encerrarContrato(contrato, {
    status: 'cancelado',
    por: `cliente: ${admin.nome} (${admin.id})`,
    totalEsperado,
    cobrarEsperado,
  })
  return { calculo: r.calculo, multaUrl: r.multaUrl }
})
