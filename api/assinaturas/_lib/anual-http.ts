import type { VercelRequest, VercelResponse } from '@vercel/node'
import { requireAdminVerificado, type AdminVerificado } from './auth'
import { assertAsaasConfigured } from './config'
import type { FormaPagamentoAnual } from './anual-termos'
import type { PlanoId } from './planos'

type Corpo = Record<string, unknown>

/** POST com administrador verificado pelo token assinado; erros viram JSON. */
export function rotaAnual(executar: (ctx: { req: VercelRequest; corpo: Corpo; admin: AdminVerificado }) => Promise<object>) {
  return async (req: VercelRequest, res: VercelResponse) => {
    if (req.method !== 'POST') {
      res.status(405).json({ ok: false, error: 'Método não permitido.' })
      return
    }
    const corpo = (req.body ?? {}) as Corpo
    const empresaId = String(corpo.empresaId ?? '')
    if (!empresaId) {
      res.status(400).json({ ok: false, error: 'empresaId é obrigatório.' })
      return
    }
    try {
      const admin = await requireAdminVerificado(req, empresaId)
      if (typeof admin === 'string') {
        res.status(401).json({ ok: false, error: admin })
        return
      }
      assertAsaasConfigured()
      res.status(200).json({ ok: true, ...(await executar({ req, corpo, admin })) })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('[plano-anual]', req.url, empresaId, msg)
      res.status(400).json({ ok: false, error: msg })
    }
  }
}

export function lerPlanoEForma(corpo: Corpo): { planoId: PlanoId; forma: FormaPagamentoAnual } {
  const { planoId, forma } = corpo
  if (planoId !== 'basic' && planoId !== 'pro' && planoId !== 'ultra') throw new Error('Plano inválido.')
  if (forma !== 'pix' && forma !== 'cartao') throw new Error('Forma de pagamento inválida.')
  return { planoId, forma }
}

export function ipDaRequisicao(req: VercelRequest): string | null {
  // Na Vercel os dois são definidos pela borda, não pelo navegador.
  const ip = req.headers['x-real-ip'] ?? req.headers['x-forwarded-for']
  return String(Array.isArray(ip) ? ip[0] : ip ?? '').split(',')[0].trim() || null
}
