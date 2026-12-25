import { PLATFORM_PRIMARY_DOMAIN } from '../../_lib/plataforma-dominios'

/** Domínio usado para montar o endereço `<slug>.<domínio>` das lojas. */
export const LOJA_ONLINE_DOMAIN = process.env.VITE_LOJA_ONLINE_DOMAIN?.trim() || PLATFORM_PRIMARY_DOMAIN
