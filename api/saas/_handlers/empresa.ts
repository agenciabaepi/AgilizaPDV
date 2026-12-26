import type { VercelRequest, VercelResponse } from '@vercel/node'
import { requireSaasAdmin } from '../_lib/auth'
import { getSupabaseAdmin } from '../../assinaturas/_lib/supabase'
import { COLUNAS_CONTRATO } from '../../assinaturas/_lib/anual'
import { carregarPainel, estruturaAusente } from '../_lib/carregar-painel'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Método não permitido.' })
    return
  }

  if (!requireSaasAdmin(req)) {
    res.status(401).json({ ok: false, error: 'Token de administrador SaaS inválido.' })
    return
  }

  const { empresaId } = req.body ?? {}
  if (!empresaId) {
    res.status(400).json({ ok: false, error: 'empresaId é obrigatório.' })
    return
  }

  const supabase = getSupabaseAdmin()
  const id = String(empresaId)

  const painel = await carregarPainel(id).catch((err: { message?: string }) => String(err?.message ?? err))
  if (typeof painel === 'string') {
    res.status(500).json({ ok: false, error: painel })
    return
  }
  const empresa = painel.empresas[0]
  if (!empresa) {
    res.status(404).json({ ok: false, error: 'Empresa não encontrada.' })
    return
  }

  const { data: usuarios, error: usuariosErr } = await supabase
    .from('usuarios')
    .select('id, nome, login, email, role, created_at')
    .eq('empresa_id', id)
    .order('created_at', { ascending: true })

  if (usuariosErr) {
    res.status(500).json({ ok: false, error: usuariosErr.message })
    return
  }

  const { data: pagamentos, error: pagamentosErr } = await supabase
    .from('assinatura_pagamentos')
    .select('id, asaas_payment_id, valor, status, pago_em, created_at')
    .eq('empresa_id', id)
    .order('created_at', { ascending: false })
    .limit(30)

  if (pagamentosErr && !pagamentosErr.message.includes('does not exist')) {
    res.status(500).json({ ok: false, error: pagamentosErr.message })
    return
  }

  const { data: certificado } = await supabase
    .from('empresa_certificado')
    .select('updated_at')
    .eq('empresa_id', id)
    .maybeSingle()

  const { data: cadastro } = await supabase
    .from('empresas_config')
    .select('razao_social, endereco, telefone, email, loja_online_whatsapp, loja_online_slug, uf_emitente, ie_emitente')
    .eq('empresa_id', id)
    .maybeSingle()

  const { data: contratos, error: contratosErr } = await supabase
    .from('assinatura_contratos_anuais')
    .select(COLUNAS_CONTRATO)
    .eq('empresa_id', id)
    .neq('status', 'expirado')
    .order('created_at', { ascending: false })
  if (contratosErr && !estruturaAusente(contratosErr)) {
    res.status(500).json({ ok: false, error: contratosErr.message })
    return
  }

  const { data: historico, error: historicoErr } = await supabase
    .from('empresa_assinatura_historico')
    .select('id, status, plano, formato, valor_mensal, trial_fim, periodo_fim, status_anterior, plano_anterior, registrado_em')
    .eq('empresa_id', id)
    .order('registrado_em', { ascending: false })
    .limit(50)
  if (historicoErr && !estruturaAusente(historicoErr)) {
    res.status(500).json({ ok: false, error: historicoErr.message })
    return
  }

  res.status(200).json({
    ok: true,
    empresa,
    alertas: painel.alertas,
    pendencia: painel.financeiro.pendencias[0] ?? null,
    cadastro: cadastro ?? null,
    contratos: contratos ?? [],
    historico: historico ?? [],
    migracaoPendente: painel.migracaoPendente || !!historicoErr,
    usuarios: usuarios ?? [],
    pagamentos: pagamentos ?? [],
    certificado: certificado ? { configurado: true, updated_at: certificado.updated_at } : { configurado: false },
  })
}
