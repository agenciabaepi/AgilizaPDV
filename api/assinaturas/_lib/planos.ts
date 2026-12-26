export type PlanoId = 'basic' | 'pro' | 'ultra'

export type PlanoDef = {
  id: PlanoId
  nome: string
  valor: number
  notasFiscais: boolean
  lojaOnline: boolean
}

/**
 * Valores usados até a tabela saas_planos carregar (ou se ela falhar). Ao mudar um preço no painel SaaS,
 * mude também aqui e em web/src/lib/planos.ts: senão o preço antigo aparece por um instante no site.
 */
export const PLANOS: Record<PlanoId, PlanoDef> = {
  basic: { id: 'basic', nome: 'Basic', valor: 89.9, notasFiscais: false, lojaOnline: false },
  pro: { id: 'pro', nome: 'Pro', valor: 149.9, notasFiscais: true, lojaOnline: false },
  ultra: { id: 'ultra', nome: 'Ultra', valor: 297, notasFiscais: true, lojaOnline: true },
}

export const PLANO_DEFAULT: PlanoId = 'basic'

/** Plano liberado durante o teste gratuito de 7 dias. */
export const PLANO_TRIAL: PlanoId = 'ultra'

export function normalizePlanoId(raw: string | null | undefined): PlanoId {
  if (raw === 'pro' || raw === 'ultra' || raw === 'basic') return raw
  return PLANO_DEFAULT
}

export function getPlano(planoId: string | null | undefined): PlanoDef {
  return PLANOS[normalizePlanoId(planoId)]
}
