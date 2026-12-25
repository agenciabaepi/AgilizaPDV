import type { VercelRequest, VercelResponse } from '@vercel/node'
import { requireSaasAdmin } from '../_lib/auth'
import {
  acessoAposCancelar,
  concluirRevisao,
  contratoPorId,
  encerrarContrato,
  simularCancelamento,
} from '../../assinaturas/_lib/anual'
import { getSupabaseAdmin } from '../../assinaturas/_lib/supabase'

/** acao: simular | cancelar | concluir-revisao | termos */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Método não permitido.' })
    return
  }
  if (!requireSaasAdmin(req)) {
    res.status(401).json({ ok: false, error: 'Token de administrador SaaS inválido.' })
    return
  }
  const { contratoId, acao, totalDevido, valorACobrar } = req.body ?? {}
  try {
    const contrato = await contratoPorId(String(contratoId ?? ''))
    if (!contrato) {
      res.status(404).json({ ok: false, error: 'Contrato não encontrado.' })
      return
    }
    if (acao === 'simular') {
      const calculo = await simularCancelamento(contrato)
      res.status(200).json({ ok: true, calculo, acessoAte: acessoAposCancelar(contrato, calculo) })
      return
    }
    if (acao === 'cancelar') {
      if (!Number.isFinite(totalDevido) || !Number.isFinite(valorACobrar)) {
        throw new Error('Faça a simulação antes de confirmar o cancelamento.')
      }
      const r = await encerrarContrato(contrato, {
        status: 'cancelado',
        por: 'admin SaaS',
        totalEsperado: totalDevido,
        cobrarEsperado: valorACobrar,
      })
      res.status(200).json({ ok: true, calculo: r.calculo, multaUrl: r.multaUrl, pendencia: r.pendencia })
      return
    }
    if (acao === 'concluir-revisao') {
      await concluirRevisao(contrato)
      res.status(200).json({ ok: true })
      return
    }
    if (acao === 'termos') {
      const { data, error } = await getSupabaseAdmin()
        .from('assinatura_contratos_anuais')
        .select('termos_texto, termos_hash, termos_versao, aceite_em, aceite_ip, aceite_user_agent, aceite_usuario_id, aceite_usuario_nome')
        .eq('id', contrato.id)
        .single()
      if (error) throw new Error(error.message)
      res.status(200).json({ ok: true, aceite: data })
      return
    }
    res.status(400).json({ ok: false, error: 'Ação inválida.' })
  } catch (err) {
    res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}
