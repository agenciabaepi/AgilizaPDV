import { criarCheckoutAnual } from '../_lib/anual'
import { ipDaRequisicao, lerPlanoEForma, rotaAnual } from '../_lib/anual-http'

/** Registra o aceite (data/hora, IP e usuário) e cria a cobrança anual no Asaas. */
export default rotaAnual(async ({ req, corpo, admin }) => {
  const { planoId, forma } = lerPlanoEForma(corpo)
  if (corpo.aceite !== true || !corpo.termosHash) {
    throw new Error('É preciso ler e aceitar os Termos do Plano Anual.')
  }
  const checkout = await criarCheckoutAnual({
    empresaId: admin.empresaId,
    planoId,
    forma,
    termosHash: String(corpo.termosHash),
    aceite: {
      usuarioId: admin.id,
      usuarioNome: admin.nome,
      ip: ipDaRequisicao(req),
      userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300) || null,
    },
  })
  return { checkout }
})
