import type { VercelRequest, VercelResponse } from '@vercel/node'
import { requireSaasAdmin } from '../_lib/auth'
import { COLUNAS_CONTRATO, tabelaAnualAusente } from '../../assinaturas/_lib/anual'
import { getSupabaseAdmin } from '../../assinaturas/_lib/supabase'

/** Assinaturas anuais com empresa, contato e avisos enviados. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Método não permitido.' })
    return
  }
  if (!requireSaasAdmin(req)) {
    res.status(401).json({ ok: false, error: 'Token de administrador SaaS inválido.' })
    return
  }
  const { data, error } = await getSupabaseAdmin()
    .from('assinatura_contratos_anuais')
    .select(`${COLUNAS_CONTRATO}, aceite_ip, empresas(nome, cnpj), assinatura_avisos(tipo, enviado_em, erro)`)
    .neq('status', 'expirado')
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) {
    const msg = tabelaAnualAusente(error)
      ? 'Plano anual ainda não instalado no banco (rodar web/sql/supabase-plano-anual.sql).'
      : error.message
    res.status(500).json({ ok: false, error: msg })
    return
  }
  const contratos = (data ?? []) as unknown as Array<Record<string, unknown> & { empresa_id: string }>
  const ids = [...new Set(contratos.map((c) => c.empresa_id))]
  const { data: configs } = ids.length
    ? await getSupabaseAdmin().from('empresas_config').select('empresa_id, email, telefone').in('empresa_id', ids)
    : { data: [] }
  const contato = new Map((configs ?? []).map((c) => [c.empresa_id, c]))
  res.status(200).json({
    ok: true,
    contratos: contratos.map((c) => ({
      ...c,
      email: contato.get(c.empresa_id)?.email ?? null,
      telefone: contato.get(c.empresa_id)?.telefone ?? null,
    })),
  })
}
