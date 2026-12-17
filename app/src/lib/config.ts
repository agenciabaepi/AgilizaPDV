/** Valores públicos do Agiliza PDV (os mesmos que vão no bundle do painel web). */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://xyflyetsvsoanhslaxyd.supabase.co';
export const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh5Zmx5ZXRzdnNvYW5oc2xheHlkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI2MzMwODAsImV4cCI6MjA4ODIwOTA4MH0.cjNELwkashKJI52Mt0IZaHkgiP2kcbFo-Rc_tyqY_wo';
/** Onde ficam as rotas /api (login e renovação do token). */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://agilizapdv.app').replace(/\/$/, '');
