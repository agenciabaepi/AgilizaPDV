/** Parcelas da venda a prazo. As mesmas contas são refeitas no banco (web/sql/supabase-venda-prazo-parcelas.sql). */

export type PrimeiraParcela = 'neste_mes' | 'mes_seguinte'

export type VendaPrazoConfig = {
  usar_limite_credito: boolean
  bloquear_inadimplente: boolean
  max_parcelas: number
  primeira_parcela: PrimeiraParcela
  /** 0 = não cobra juros. */
  juros_pct: number
  juros_periodo: 'mes' | 'dia'
  somar_atrasada: boolean
  abater_excedente: boolean
  /** false = o banco ainda não recebeu o SQL das parcelas: só uma parcela e sem juros. */
  parcelas_disponiveis: boolean
}

export const VENDA_PRAZO_PADRAO: VendaPrazoConfig = {
  usar_limite_credito: false,
  bloquear_inadimplente: false,
  max_parcelas: 12,
  primeira_parcela: 'mes_seguinte',
  juros_pct: 0,
  juros_periodo: 'mes',
  somar_atrasada: false,
  abater_excedente: false,
  parcelas_disponiveis: false,
}

export type Parcela = { valor: number; vencimento: string }

export type ContaParcela = {
  id: string
  venda_id: string
  cliente_id: string
  valor: number
  vencimento: string
  status: string
  parcela_numero?: number | null
}

const doisDigitos = (n: number) => String(n).padStart(2, '0')
const cent = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Dia de hoje no relógio do aparelho (o toISOString vira o dia às 21h no Brasil). */
export function hojeLocal(d = new Date()): string {
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`
}

/** Soma meses mantendo o dia (31/01 + 1 mês = 28/02). */
export function maisMeses(iso: string, n: number): string {
  const [a, m, d] = iso.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m + n, 0)).getUTCDate()
  return new Date(Date.UTC(a, m - 1 + n, Math.min(d, ultimo))).toISOString().slice(0, 10)
}

export function fimDoMes(iso: string): string {
  const [a, m] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
}

export function dataPrimeiraParcela(quando: PrimeiraParcela, hoje = hojeLocal()): string {
  return quando === 'neste_mes' ? fimDoMes(hoje) : maisMeses(hoje, 1)
}

/** Divide em centavos; a diferença do arredondamento vai na última parcela. */
export function gerarParcelas(total: number, quantidade: number, primeira: string): Parcela[] {
  const n = Math.max(1, Math.floor(quantidade) || 1)
  const centavos = Math.round(total * 100)
  const base = Math.floor(centavos / n)
  return Array.from({ length: n }, (_, i) => ({
    valor: (i === n - 1 ? centavos - base * (n - 1) : base) / 100,
    vencimento: maisMeses(primeira, i),
  }))
}

export function diasDeAtraso(vencimento: string, hoje = hojeLocal()): number {
  return Math.max(0, Math.round((Date.parse(hoje) - Date.parse(vencimento)) / 86_400_000))
}

/** Juros simples, proporcionais aos dias de atraso (mês = 30 dias). */
export function jurosDoAtraso(
  conta: { valor: number; vencimento: string },
  cfg: Pick<VendaPrazoConfig, 'juros_pct' | 'juros_periodo'>,
  hoje = hojeLocal()
): number {
  const dias = diasDeAtraso(conta.vencimento, hoje)
  if (!dias || !(cfg.juros_pct > 0)) return 0
  return cent((conta.valor * cfg.juros_pct * dias) / (cfg.juros_periodo === 'dia' ? 100 : 3000))
}

const mesmaCompra = (a: ContaParcela, b: ContaParcela) => a.cliente_id === b.cliente_id && a.venda_id === b.venda_id

/** Parcelas anteriores da mesma compra, vencidas e em aberto. */
export function atrasadasAntesDe<T extends ContaParcela>(contas: T[], conta: T, hoje = hojeLocal()): T[] {
  return contas
    .filter(
      (c) =>
        c.id !== conta.id &&
        c.status === 'PENDENTE' &&
        mesmaCompra(c, conta) &&
        c.vencimento < hoje &&
        c.vencimento < conta.vencimento
    )
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
}

/** Para onde vai o que foi pago a mais: a próxima da mesma compra e, depois dela, outras contas do cliente. */
export function simularAbatimento<T extends ContaParcela>(
  contas: T[],
  conta: T,
  recebidas: string[],
  excedente: number
): { itens: { conta: T; abatido: number; restante: number }[]; sobra: number } {
  const fila = contas
    .filter((c) => c.status === 'PENDENTE' && c.cliente_id === conta.cliente_id && !recebidas.includes(c.id))
    .sort(
      (a, b) =>
        Number(mesmaCompra(b, conta)) - Number(mesmaCompra(a, conta)) ||
        a.vencimento.localeCompare(b.vencimento) ||
        (a.parcela_numero ?? 999) - (b.parcela_numero ?? 999) ||
        (a.id < b.id ? -1 : 1)
    )
  const itens: { conta: T; abatido: number; restante: number }[] = []
  let sobra = cent(excedente)
  for (const c of fila) {
    if (sobra <= 0) break
    const abatido = Math.min(sobra, cent(c.valor))
    sobra = cent(sobra - abatido)
    itens.push({ conta: c, abatido, restante: cent(c.valor - abatido) })
  }
  return { itens, sobra }
}
