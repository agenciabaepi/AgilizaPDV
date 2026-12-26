import { WEB_SESSION_KEY } from './auth-session'
import { tokenSessaoAtual } from './supabase'
import { empresaEmVisualizacao } from './visualizacao-loja'

const INTERVALO_MS = 30 * 60 * 1000
let ultimo = { empresaId: '', em: 0 }

/** No máximo um aviso a cada 30 minutos. Falha aqui nunca aparece para a loja. */
export function registrarAcessoLoja(empresaId: string): void {
  if (empresaEmVisualizacao()) return
  if (ultimo.empresaId === empresaId && Date.now() - ultimo.em < INTERVALO_MS) return
  ultimo = { empresaId, em: Date.now() }
  try {
    const sessao = localStorage.getItem(WEB_SESSION_KEY)
    const token = tokenSessaoAtual()
    // btoa só aceita Latin-1; vão apenas os ids, não o nome do usuário.
    const { id, empresa_id } = JSON.parse(sessao ?? '{}') as { id?: string; empresa_id?: string }
    void fetch('/api/saas/acesso', {
      method: 'POST',
      headers: {
        'X-Agiliza-Session': btoa(JSON.stringify({ id, empresa_id })),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }).catch(() => undefined)
  } catch {
    // Sem armazenamento ou sessão ilegível: só não registra.
  }
}
