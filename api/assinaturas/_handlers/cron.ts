import type { VercelRequest, VercelResponse } from '@vercel/node'
import { executarJobDiario } from '../_lib/anual'

/** Job diário (vercel.json): régua de inadimplência, avisos de renovação e virada para mensal. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const segredo = process.env.CRON_SECRET?.trim()
  // O job rescinde contrato e gera cobrança: sem segredo configurado, não roda.
  if (!segredo || req.headers.authorization !== `Bearer ${segredo}`) {
    if (!segredo) console.error('[plano-anual/cron] CRON_SECRET não configurado: job não executado.')
    res.status(401).json({ ok: false, error: 'Não autorizado.' })
    return
  }
  try {
    const resumo = await executarJobDiario()
    if (resumo.erros.length) console.error('[plano-anual/cron]', resumo.erros)
    res.status(200).json({ ok: true, ...resumo })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[plano-anual/cron]', msg)
    res.status(500).json({ ok: false, error: msg })
  }
}
