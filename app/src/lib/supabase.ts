import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import { renovarSePreciso, tokenAtual } from './session';

/**
 * As consultas vão ao Supabase com o token do login no servidor (role authenticated, empresa no token),
 * igual ao painel web. Sem sessão, usa a chave anon (só a tela de login roda assim).
 */
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  accessToken: async () => {
    void renovarSePreciso();
    return tokenAtual() ?? SUPABASE_ANON_KEY;
  },
});
