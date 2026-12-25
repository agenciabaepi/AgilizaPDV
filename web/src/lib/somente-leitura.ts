/**
 * Plano anual suspenso: o painel abre, mas nada é gravado.
 * O bloqueio fica no ponto único por onde o painel fala com o banco (ver supabase.ts), e não em cada tela.
 */
export const MSG_SOMENTE_LEITURA =
  'Acesso suspenso (somente leitura). Regularize o plano anual em Assinatura para voltar a gravar.'

let ativo = false

export function definirSomenteLeitura(valor: boolean): void {
  ativo = valor
}

export function somenteLeituraAtivo(): boolean {
  return ativo
}

/** Leituras que usam POST no Storage. */
const STORAGE_LEITURA = /\/storage\/v1\/object\/(sign|list|info)\b/

export async function fetchComSomenteLeitura(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const metodo = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (ativo && metodo !== 'GET' && metodo !== 'HEAD') {
    const url = input instanceof Request ? input.url : String(input)
    const grava =
      (url.includes('/rest/v1/') && !url.includes('/rest/v1/empresa_assinaturas')) ||
      (url.includes('/storage/v1/') && !STORAGE_LEITURA.test(url))
    if (grava) {
      return new Response(JSON.stringify({ code: 'somente_leitura', message: MSG_SOMENTE_LEITURA, error: MSG_SOMENTE_LEITURA }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  }
  return fetch(input, init)
}
