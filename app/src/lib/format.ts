const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });

export const money = (v: number | null | undefined) => brl.format(Number(v) || 0);
export const qty = (v: number | null | undefined) => num.format(Number(v) || 0);

/** Valor curto para gráficos: R$ 1,2 mil. */
export function moneyShort(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `R$ ${(v / 1_000_000).toFixed(1).replace('.', ',')} mi`;
  if (Math.abs(v) >= 1_000) return `R$ ${(v / 1_000).toFixed(1).replace('.', ',')} mil`;
  return brl.format(v);
}

/** "12,50" ou "12.50" → 12.5; vazio/inválido → null. */
export function parseDecimal(s: string): number | null {
  const t = s.trim().replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const toInput = (v: number | null | undefined) => (v == null ? '' : String(Number(v).toFixed(2)).replace('.', ','));

export function hora(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function dataHora(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')} · ${hora(iso)}`;
}

/** Datas "AAAA-MM-DD" do banco (sem fuso): monta no horário local para não voltar um dia. */
export function parseDia(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function diaCurto(s: string) {
  return parseDia(s).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
}

export function isoDia(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function hojeIso() {
  return isoDia(new Date());
}

/** Diferença em dias entre a data (AAAA-MM-DD) e hoje: negativo = vencida. */
export function diasAte(s: string) {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return Math.round((parseDia(s).getTime() - hoje.getTime()) / 86_400_000);
}

export function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export const FORMAS: Record<string, string> = {
  DINHEIRO: 'Dinheiro',
  DEBITO: 'Débito',
  CREDITO: 'Crédito',
  PIX: 'PIX',
  A_PRAZO: 'A prazo',
  CASHBACK: 'Cashback',
  OUTROS: 'Outros',
  LOJA_ONLINE: 'Loja online',
};

export const formaLabel = (f: string | null | undefined) => (f ? FORMAS[f.toUpperCase()] ?? f : '—');
