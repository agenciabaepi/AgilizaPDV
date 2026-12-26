/**
 * "Ver como a loja vê": abre o painel de uma empresa em outra aba, só para consulta.
 *
 * Aberta em `/?ver_loja=<id>#/dashboard` pelo painel SaaS. Antes de qualquer tela carregar:
 *  - o localStorage vira uma cópia em memória, para não misturar com um login de loja deste navegador;
 *  - fetch, XHR e sendBeacon só deixam passar consultas. No banco, consulta (GET) roda em transação somente leitura.
 * Se alguma dessas travas não puder ser instalada, a página não abre.
 */
import { readSaasSession } from './saas-session'

export const MSG_VISUALIZACAO = 'Visualização do administrador: somente leitura. Nada pode ser alterado aqui.'

const PARAM = 'ver_loja'

export function linkVerLoja(empresaId: string): string {
  return `/?${PARAM}=${encodeURIComponent(empresaId)}#/dashboard`
}

export function empresaEmVisualizacao(): string | null {
  if (typeof window === 'undefined') return null
  return new URLSearchParams(window.location.search).get(PARAM)?.trim() || null
}

/** Assinar um arquivo para baixar e listar pasta são consultas, mas usam POST. */
const STORAGE_LEITURA = /\/storage\/v1\/object\/(sign|list|info)\b/

export function requisicaoPermitida(metodo: string, url: string, origem: string): boolean {
  const u = new URL(url, origem)
  if (metodo === 'POST') return STORAGE_LEITURA.test(u.pathname)
  if (metodo !== 'GET' && metodo !== 'HEAD') return false
  // As rotas /api podem gravar mesmo em GET; só a lista de planos é necessária aqui. RPC também pode gravar.
  if (u.origin === origem && u.pathname.startsWith('/api/')) return u.pathname === '/api/assinaturas/planos'
  return !u.pathname.includes('/rest/v1/rpc/')
}

class MemoriaLocal implements Storage {
  private itens = new Map<string, string>()
  get length() {
    return this.itens.size
  }
  clear() {
    this.itens.clear()
  }
  getItem(k: string) {
    return this.itens.get(String(k)) ?? null
  }
  key(i: number) {
    return [...this.itens.keys()][i] ?? null
  }
  removeItem(k: string) {
    this.itens.delete(String(k))
  }
  setItem(k: string, v: string) {
    this.itens.set(String(k), String(v))
  }
}

function negada(): Response {
  return new Response(
    JSON.stringify({ ok: false, code: 'somente_leitura', message: MSG_VISUALIZACAO, error: MSG_VISUALIZACAO }),
    { status: 403, headers: { 'Content-Type': 'application/json' } }
  )
}

function instalarTravas(): void {
  const memoria = new MemoriaLocal()
  Object.defineProperty(window, 'localStorage', { value: memoria, configurable: true })

  const fetchOriginal = window.fetch.bind(window)
  const fetchLeitura = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const metodo = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const url = input instanceof Request ? input.url : String(input)
    return requisicaoPermitida(metodo, url, window.location.origin) ? fetchOriginal(input, init) : negada()
  }
  window.fetch = fetchLeitura

  const abrirOriginal = XMLHttpRequest.prototype.open
  const abrirLeitura = function (this: XMLHttpRequest, metodo: string, url: string | URL, ...resto: unknown[]) {
    if (!requisicaoPermitida(metodo.toUpperCase(), String(url), window.location.origin)) throw new Error(MSG_VISUALIZACAO)
    return (abrirOriginal as (...a: unknown[]) => void).call(this, metodo, url, ...resto)
  }
  XMLHttpRequest.prototype.open = abrirLeitura as typeof abrirOriginal
  navigator.sendBeacon = () => false

  if (window.localStorage !== memoria || window.fetch !== fetchLeitura || XMLHttpRequest.prototype.open !== abrirLeitura) {
    throw new Error('Este navegador não permite abrir a visualização com segurança.')
  }
}

function mostrarFaixa(empresa: string): void {
  const faixa = document.createElement('div')
  faixa.className = 'faixa-visualizacao'
  faixa.setAttribute('role', 'status')
  const texto = document.createElement('span')
  texto.textContent = `Vendo como ${empresa} · somente leitura`
  const fechar = document.createElement('button')
  fechar.type = 'button'
  fechar.textContent = 'Fechar'
  fechar.addEventListener('click', () => {
    window.close()
    // O navegador só fecha abas abertas por outra página; senão, volta para o painel.
    window.location.href = '/saas'
  })
  faixa.append(texto, fechar)
  document.body.prepend(faixa)
  document.body.classList.add('em-visualizacao')
}

/** Prepara a aba e devolve quando o painel já pode carregar. Lança erro se não puder abrir. */
export async function prepararVisualizacao(empresaId: string): Promise<void> {
  const admin = readSaasSession()
  if (!admin) throw new Error('Entre no painel SaaS (/saas) para ver esta loja.')
  const res = await fetch('/api/saas/ver-loja', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Saas-Admin-Token': admin.token },
    body: JSON.stringify({ empresaId }),
  })
  const dados = (await res.json().catch(() => null)) as {
    ok: boolean
    empresa?: string
    sessao?: Record<string, unknown>
    error?: string
  } | null
  if (!dados?.ok || !dados.sessao) throw new Error(dados?.error ?? 'Não foi possível abrir a visualização.')

  instalarTravas()
  const [{ WEB_SESSION_KEY }, { definirTokenSessao }, { salvarEscolhaCookies }] = await Promise.all([
    import('./auth-session'),
    import('./supabase'),
    import('./consentimento-cookies'),
  ])
  // Descarta um token de loja que este navegador já tivesse carregado.
  definirTokenSessao(null)
  // Sem aviso de cookies nem Meta Pixel nesta aba.
  salvarEscolhaCookies('recusado')
  localStorage.setItem(WEB_SESSION_KEY, JSON.stringify(dados.sessao))
  mostrarFaixa(dados.empresa ?? 'loja')
}
