import { prepararTermos } from '../_lib/anual'
import { lerPlanoEForma, rotaAnual } from '../_lib/anual-http'

/** Termos do plano anual com os dados da empresa. O `hash` volta no checkout e prova o texto aceito. */
export default rotaAnual(async ({ corpo, admin }) => {
  const { planoId, forma } = lerPlanoEForma(corpo)
  const { preco, termos } = await prepararTermos(admin.empresaId, planoId, forma)
  return { preco, termos }
})
