import { create } from 'zustand';
import { API_URL } from './config';
import { secureStorage } from './storage';

export type Usuario = {
  id: string;
  empresa_id: string;
  nome: string;
  login: string | null;
  email: string | null;
  role: string;
  modulos_json: string | null;
};

export type Sessao = {
  token: string;
  expiresAt: number;
  usuario: Usuario;
};

const KEY = 'agiliza.sessao.v1';
/** Renova quando faltar menos que isso para vencer (o token vale 12 h). */
const RENOVAR_ANTES_MS = 60 * 60 * 1000;

type SessionState = {
  sessao: Sessao | null;
  /** true depois de ler a sessão guardada no aparelho. */
  pronto: boolean;
  carregar: () => Promise<void>;
  entrar: (email: string, senha: string) => Promise<void>;
  sair: () => Promise<void>;
};

async function salvar(s: Sessao | null) {
  if (s) await secureStorage.set(KEY, JSON.stringify(s));
  else await secureStorage.remove(KEY);
}

async function postJson(path: string, body?: unknown, token?: string) {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

export const useSession = create<SessionState>((set, get) => ({
  sessao: null,
  pronto: false,

  carregar: async () => {
    try {
      const raw = await secureStorage.get(KEY);
      const s = raw ? (JSON.parse(raw) as Sessao) : null;
      set({ sessao: s?.token && s.usuario?.empresa_id ? s : null, pronto: true });
      if (s) void renovarSePreciso();
    } catch {
      set({ sessao: null, pronto: true });
    }
  },

  entrar: async (email, senha) => {
    let resp: Awaited<ReturnType<typeof postJson>>;
    try {
      resp = await postJson('/api/auth/login-painel', { email: email.trim(), senha });
    } catch {
      throw new Error('Sem conexão com o servidor. Verifique a internet.');
    }
    const { status, json } = resp;
    if (status !== 200 || !json.token) {
      throw new Error(typeof json.error === 'string' ? json.error : 'Não foi possível entrar.');
    }
    const u = json.usuario as Record<string, unknown>;
    const sessao: Sessao = {
      token: String(json.token),
      expiresAt: Number(json.expiresAt),
      usuario: {
        id: String(u.id),
        empresa_id: String(u.empresa_id),
        nome: String(u.nome ?? ''),
        login: (u.login as string | null) ?? null,
        email: (u.email as string | null) ?? null,
        role: String(u.role ?? ''),
        modulos_json: (u.modulos_json as string | null) ?? null,
      },
    };
    await salvar(sessao);
    set({ sessao });
  },

  sair: async () => {
    await salvar(null);
    set({ sessao: null });
  },
}));

let renovando: Promise<void> | null = null;

/** Troca o token por um novo quando está perto de vencer. 401 = sessão inválida, volta ao login. */
export function renovarSePreciso(): Promise<void> {
  const s = useSession.getState().sessao;
  if (!s || renovando) return renovando ?? Promise.resolve();
  if (s.expiresAt - Date.now() > RENOVAR_ANTES_MS) return Promise.resolve();
  renovando = postJson('/api/auth/renovar', undefined, s.token)
    .then(async ({ status, json }) => {
      if (status === 200 && json.token) {
        const nova = { ...s, token: String(json.token), expiresAt: Number(json.expiresAt) };
        await salvar(nova);
        useSession.setState({ sessao: nova });
      } else if (status === 401) {
        await useSession.getState().sair();
      }
    })
    .catch(() => undefined)
    .finally(() => {
      renovando = null;
    });
  return renovando;
}

export function tokenAtual(): string | null {
  const s = useSession.getState().sessao;
  return s && s.expiresAt > Date.now() ? s.token : null;
}

/** Empresa da sessão; as telas só aparecem logado, então falha alto se faltar. */
export function empresaId(): string {
  const s = useSession.getState().sessao;
  if (!s) throw new Error('Sessão encerrada.');
  return s.usuario.empresa_id;
}

/** Mesma regra do painel: módulos liberados no cadastro do usuário (JSON vazio = tudo liberado). */
export function podeVer(modulo: 'dashboard' | 'vendas' | 'produtos' | 'contas_pagar' | 'contas_receber'): boolean {
  const u = useSession.getState().sessao?.usuario;
  if (!u) return false;
  if (u.role === 'admin') return true;
  if (!u.modulos_json?.trim()) return true;
  try {
    const m = JSON.parse(u.modulos_json) as Record<string, boolean>;
    if (modulo in m) return m[modulo] !== false;
    // JSON antigo: financeiro herdava de "vendas".
    if ((modulo === 'contas_pagar' || modulo === 'contas_receber') && 'vendas' in m) return m.vendas !== false;
    return true;
  } catch {
    return true;
  }
}
