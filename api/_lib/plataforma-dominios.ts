/**
 * Domínios da plataforma: fonte única, usada pelo painel (web/), pelo script de abertura do
 * web/index.html (injetado no build) e pelas funções da API.
 *
 * Os endereços desta lista abrem o Agiliza (landing, login, cadastro, painel e API); `<loja>.<raiz>` abre a
 * vitrine da loja; qualquer outro domínio é tratado como domínio próprio de loja.
 * Para um domínio novo, acrescente a raiz e o www aqui.
 *
 * Sem imports nem variáveis de ambiente: o arquivo roda no navegador, no Vite, na Vercel e no `node --test`.
 */
export const PLATFORM_DOMAINS: readonly string[] = [
  'agilizapdv.app',
  'www.agilizapdv.app',
  'agilizaloja.com.br',
  'www.agilizaloja.com.br',
]

/** Domínio principal: endereços de loja gerados (`<slug>.<domínio>`), e-mails e webhooks sem requisição. */
export const PLATFORM_PRIMARY_DOMAIN = 'agilizapdv.app'

/**
 * Domínio dos callbacks OAuth cadastrados nos painéis da Meta e do Melhor Envio. Só mude junto com o cadastro lá:
 * o callback devolve a pessoa ao domínio em que ela iniciou a conexão.
 */
export const PLATFORM_OAUTH_DOMAIN = 'agilizapdv.app'

/** Subdomínios que não podem ser endereço de loja. */
export const PLATFORM_RESERVED_SUBDOMAINS: readonly string[] = [
  'www',
  'app',
  'api',
  'admin',
  'suporte',
  'login',
  'cadastro',
  'loja',
  'dashboard',
  'pdv',
  'static',
  'assets',
]

/** Domínios sem o www: a base dos subdomínios de loja. */
export const PLATFORM_ROOT_DOMAINS: readonly string[] = PLATFORM_DOMAINS.filter((d) => !d.startsWith('www.'))

/** Minúsculas, sem porta nem ponto final. */
export function normalizarHost(host: string | null | undefined): string {
  return (host ?? '').trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '')
}

/** O endereço é um dos domínios principais (não conta subdomínio de loja). */
export function ehDominioPlataforma(host: string | null | undefined): boolean {
  return PLATFORM_DOMAINS.includes(normalizarHost(host))
}

/** Raiz da plataforma a que o endereço pertence (`neo.agilizaloja.com.br` → `agilizaloja.com.br`), ou null. */
export function raizDaPlataforma(host: string | null | undefined): string | null {
  const h = normalizarHost(host)
  return PLATFORM_ROOT_DOMAINS.find((raiz) => h === raiz || h.endsWith(`.${raiz}`)) ?? null
}

/** Slug da loja em `<slug>.<raiz>`; null nos domínios principais, em subdomínio reservado e fora da plataforma. */
export function slugDoSubdominio(host: string | null | undefined): string | null {
  const h = normalizarHost(host)
  const raiz = raizDaPlataforma(h)
  if (!raiz || h === raiz) return null
  const sub = h.slice(0, -(raiz.length + 1)).split('.')[0]
  return sub && !PLATFORM_RESERVED_SUBDOMAINS.includes(sub) ? sub : null
}
