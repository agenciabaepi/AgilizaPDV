import type { VercelRequest, VercelResponse } from '@vercel/node'
import { requireAdminVerificado } from '../../assinaturas/_lib/auth'
import { assertSupabaseConfigured } from '../_lib/supabase'
import {
  addVercelProjectDomain,
  dominioUsadoPorOutraEmpresa,
  emitirComprovanteDominio,
  getEmpresaCustomDomain,
  getVercelDomainStatus,
  inspectCustomDomainDns,
  lerComprovanteDominio,
  normalizeLojaOnlineCustomDomain,
  removeVercelProjectDomain,
  vercelProvisioningEnabled,
} from '../_lib/dominio'

function readDomain(req: VercelRequest): string | null {
  const fromQuery = Array.isArray(req.query.domain) ? req.query.domain[0] : req.query.domain
  const body = (req.body ?? {}) as { domain?: string }
  return normalizeLojaOnlineCustomDomain(fromQuery || body.domain)
}

/**
 * Domínio próprio da loja. Exige o token do login (Authorization), de administrador ou gerente da empresa: o
 * cabeçalho X-Agiliza-Session não serve aqui, porque o navegador pode montá-lo com qualquer empresa.
 * GET  ?empresaId&domain → situação do DNS e do HTTPS.
 * POST { empresaId, acao: 'comprovar' } → antes de salvar: comprovante do domínio gravado.
 * POST { empresaId, comprovante? } → depois de salvar: ativa o domínio gravado e remove o comprovado.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Método não permitido.' })
    return
  }

  try {
    assertSupabaseConfigured()

    const body = (req.body ?? {}) as { empresaId?: string; acao?: string; comprovante?: string | null }
    const empresaId = String((req.method === 'GET' ? req.query.empresaId : body.empresaId) ?? '').trim()
    if (!empresaId) {
      res.status(400).json({ ok: false, error: 'empresaId é obrigatório.' })
      return
    }
    const admin = await requireAdminVerificado(req, empresaId)
    if (typeof admin === 'string') {
      res.status(401).json({ ok: false, error: admin })
      return
    }

    if (req.method === 'GET') {
      const domain = readDomain(req)
      if (!domain) {
        res.status(400).json({ ok: false, error: 'Informe o domínio.' })
        return
      }
      const [dnsInfo, vercel] = await Promise.all([
        inspectCustomDomainDns(domain),
        getVercelDomainStatus(domain),
      ])
      const ready = (vercel.assigned && vercel.verified && vercel.misconfigured === false) || dnsInfo.pointsToPlatform
      res.status(200).json({
        ok: true,
        domain,
        ready,
        dns: dnsInfo,
        vercel: {
          enabled: vercelProvisioningEnabled(),
          ...vercel,
        },
        cnameTarget: 'cname.vercel-dns.com',
        apexARecord: '76.76.21.21',
      })
      return
    }

    const current = await getEmpresaCustomDomain(empresaId)
    if (body.acao === 'comprovar') {
      res.status(200).json({ ok: true, comprovante: current ? emitirComprovanteDominio(empresaId, current) : null })
      return
    }

    const previous = lerComprovanteDominio(empresaId, body.comprovante)
    const provisioned: string[] = []
    const removed: string[] = []
    const errors: string[] = []

    if (previous && previous !== current && !(await dominioUsadoPorOutraEmpresa(previous, empresaId))) {
      await removeVercelProjectDomain(previous)
      const previousWww = previous.startsWith('www.') ? previous.slice(4) : `www.${previous}`
      if (previousWww !== current) await removeVercelProjectDomain(previousWww)
      removed.push(previous)
    }

    if (current) {
      const add = await addVercelProjectDomain(current)
      if (add.ok) provisioned.push(current)
      else if (add.error && add.error !== 'vercel_not_configured') errors.push(add.error)
      const [dnsInfo, vercel] = await Promise.all([
        inspectCustomDomainDns(current),
        getVercelDomainStatus(current),
      ])
      res.status(200).json({
        ok: errors.length === 0,
        domain: current,
        provisioned,
        removed,
        ready: (vercel.assigned && vercel.verified && vercel.misconfigured === false) || dnsInfo.pointsToPlatform,
        dns: dnsInfo,
        vercel: {
          enabled: vercelProvisioningEnabled(),
          ...vercel,
        },
        error: errors[0],
        hint: vercelProvisioningEnabled()
          ? undefined
          : 'Configure VERCEL_TOKEN no servidor para emitir HTTPS automaticamente.',
      })
      return
    }

    res.status(200).json({
      ok: true,
      domain: null,
      provisioned,
      removed,
      ready: false,
      vercel: { enabled: vercelProvisioningEnabled() },
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    res.status(500).json({ ok: false, error: msg })
  }
}
