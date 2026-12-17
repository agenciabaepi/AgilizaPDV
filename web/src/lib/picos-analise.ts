/**
 * Análise dos picos de movimento da loja a partir das vendas concluídas.
 * Tudo é calculado no fuso de Brasília (America/Sao_Paulo), independente do fuso do navegador.
 */

export type VendaPico = { created_at: string; total: number; status: string }

export const TZ_LOJA = 'America/Sao_Paulo'
export const DIAS_SEMANA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const
const DIAS_SEMANA_LONGO = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
/** Abaixo disso, avisamos que a amostra é pequena. */
export const MIN_DIAS_AMOSTRA = 20

const fmtPartes = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ_LOJA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export type PartesLoja = { data: string; hora: number; minuto: number; diaSemana: number }

export function partesNaLoja(iso: string): PartesLoja | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const p: Record<string, string> = {}
  for (const x of fmtPartes.formatToParts(d)) p[x.type] = x.value
  const data = `${p.year}-${p.month}-${p.day}`
  return { data, hora: Number(p.hour), minuto: Number(p.minute), diaSemana: diaSemanaDeData(data) }
}

export function diaSemanaDeData(data: string): number {
  const [y, m, d] = data.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function hojeNaLoja(): string {
  return partesNaLoja(new Date().toISOString())!.data
}

export function somarDias(data: string, n: number): string {
  const [y, m, d] = data.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

export function listarDatas(inicio: string, fim: string): string[] {
  const out: string[] = []
  for (let d = inicio; d <= fim && out.length < 800; d = somarDias(d, 1)) out.push(d)
  return out
}

export function formatarDataCurta(data: string): string {
  const [, m, d] = data.split('-')
  return `${d}/${m}`
}

export type PeriodoPicos = '7d' | '15d' | 'mes' | 'mes-passado' | 'custom'

export const PERIODOS_PICOS: { id: PeriodoPicos; label: string }[] = [
  { id: '7d', label: '7 dias' },
  { id: '15d', label: '15 dias' },
  { id: 'mes', label: 'Mês atual' },
  { id: 'mes-passado', label: 'Mês passado' },
  { id: 'custom', label: 'Personalizado' },
]

export function intervaloDoPeriodo(
  periodo: PeriodoPicos,
  custom?: { inicio: string; fim: string }
): { inicio: string; fim: string } {
  const hoje = hojeNaLoja()
  if (periodo === '7d') return { inicio: somarDias(hoje, -6), fim: hoje }
  if (periodo === '15d') return { inicio: somarDias(hoje, -14), fim: hoje }
  if (periodo === 'mes') return { inicio: `${hoje.slice(0, 8)}01`, fim: hoje }
  if (periodo === 'mes-passado') {
    const fim = somarDias(`${hoje.slice(0, 8)}01`, -1)
    return { inicio: `${fim.slice(0, 8)}01`, fim }
  }
  const ini = custom?.inicio || hoje
  const fim = custom?.fim || hoje
  return ini <= fim ? { inicio: ini, fim: fim > hoje ? hoje : fim } : { inicio: fim, fim: ini }
}

/** Limites ISO (Brasília não tem horário de verão desde 2019: UTC-3 fixo). */
export function limitesIso(inicio: string, fim: string): { dataInicio: string; dataFim: string } {
  return { dataInicio: `${inicio}T00:00:00-03:00`, dataFim: `${fim}T23:59:59.999-03:00` }
}

export function formatarHora(minutos: number): string {
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}

export type PontoHora = { hora: number; label: string; total: number; vendas: number; ticket: number; nivel: 'pico' | 'alto' | 'normal' }
export type PontoSemana = {
  dia: number
  label: string
  total: number
  porHoraAberta: number
  horasAbertas: number
  diasAbertos: number
  aberto: boolean
  melhor: boolean
}
export type PontoDia = { data: string; label: string; total: number; vendas: number; bateuMeta: boolean | null }

export type AnalisePicos = {
  totalVendas: number
  receita: number
  ticketMedio: number
  diasComVenda: number
  diasNoPeriodo: number
  horas: PontoHora[]
  tituloHoras: string
  insightHoras: string | null
  semana: PontoSemana[]
  insightSemana: string | null
  dias: PontoDia[]
  tituloDias: string
  insightDias: string | null
  metaDiaria: number | null
  diasMetaBatida: number
  diasAbertos: number
  /** Dias da semana sem nenhuma venda no período (ex.: domingos). */
  diasFechados: number[]
  horarioEstimado: string
  avisos: string[]
  poucaAmostra: boolean
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const brlInteiro = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`
const pct = (v: number) => `${Math.round(v * 100)}%`

export function analisarPicos(
  vendasBrutas: VendaPico[],
  intervalo: { inicio: string; fim: string },
  metaDiaria: number | null
): AnalisePicos {
  const hoje = hojeNaLoja()
  const fimEfetivo = intervalo.fim > hoje ? hoje : intervalo.fim
  const datas = listarDatas(intervalo.inicio, fimEfetivo)

  // Só vendas concluídas (canceladas/devolvidas ficam de fora).
  type V = { data: string; hora: number; minutos: number; dow: number; total: number }
  const vendas: V[] = []
  for (const v of vendasBrutas) {
    if (v.status !== 'CONCLUIDA') continue
    const p = partesNaLoja(v.created_at)
    if (!p || p.data < intervalo.inicio || p.data > fimEfetivo) continue
    vendas.push({ data: p.data, hora: p.hora, minutos: p.hora * 60 + p.minuto, dow: p.diaSemana, total: Number(v.total) || 0 })
  }

  const receita = vendas.reduce((s, v) => s + v.total, 0)
  const porData = new Map<string, { total: number; vendas: number; primeira: number; ultima: number }>()
  for (const v of vendas) {
    const e = porData.get(v.data) ?? { total: 0, vendas: 0, primeira: v.minutos, ultima: v.minutos }
    e.total += v.total
    e.vendas += 1
    e.primeira = Math.min(e.primeira, v.minutos)
    e.ultima = Math.max(e.ultima, v.minutos)
    porData.set(v.data, e)
  }
  const diasComVenda = porData.size

  // Dia da semana em que a loja nunca vendeu no período => considerado fechado.
  const vendeuNoDow = new Set(vendas.map((v) => v.dow))
  const diasFechados = [0, 1, 2, 3, 4, 5, 6].filter((d) => !vendeuNoDow.has(d) && datas.some((x) => diaSemanaDeData(x) === d))
  const aberto = (data: string) => vendeuNoDow.has(diaSemanaDeData(data))

  // ---- Horas ----
  const porHora = new Map<number, { total: number; vendas: number }>()
  for (const v of vendas) {
    const e = porHora.get(v.hora) ?? { total: 0, vendas: 0 }
    e.total += v.total
    e.vendas += 1
    porHora.set(v.hora, e)
  }
  const horasComVenda = [...porHora.keys()].sort((a, b) => a - b)
  const hMin = horasComVenda[0] ?? 0
  const hMax = horasComVenda[horasComVenda.length - 1] ?? 0
  const horas: PontoHora[] = []
  if (horasComVenda.length > 0) {
    for (let h = hMin; h <= hMax; h++) {
      const e = porHora.get(h) ?? { total: 0, vendas: 0 }
      horas.push({ hora: h, label: `${h}h`, total: e.total, vendas: e.vendas, ticket: e.vendas ? e.total / e.vendas : 0, nivel: 'normal' })
    }
  }

  let tituloHoras = 'Faturamento por hora'
  let insightHoras: string | null = null
  if (horas.length > 0 && receita > 0) {
    // Melhor par de horas seguidas (ou a hora sozinha, se só houver uma).
    const tam = horas.length >= 2 ? 2 : 1
    let melhorIni = 0
    let melhorSoma = -1
    for (let i = 0; i + tam <= horas.length; i++) {
      const soma = horas.slice(i, i + tam).reduce((s, h) => s + h.total, 0)
      if (soma > melhorSoma) {
        melhorSoma = soma
        melhorIni = i
      }
    }
    const pico = horas.slice(melhorIni, melhorIni + tam)
    for (const h of pico) h.nivel = 'pico'
    const restantes = horas.filter((h) => h.nivel !== 'pico').sort((a, b) => b.total - a.total)
    if (restantes[0] && restantes[0].total > 0) restantes[0].nivel = 'alto'
    const faixa = tam === 2 ? `${pico[0].hora}h–${pico[1].hora}h` : `${pico[0].hora}h`
    tituloHoras = `Faturamento por hora — ${faixa} concentra ${pct(melhorSoma / receita)} do dinheiro`

    const melhorTicket = horas.filter((h) => h.vendas >= 3).sort((a, b) => b.ticket - a.ticket)[0]
    const maisVendas = [...horas].sort((a, b) => b.vendas - a.vendas)[0]
    const partes: string[] = []
    if (melhorTicket) partes.push(`${melhorTicket.hora}h: melhor ticket do dia (${brl(melhorTicket.ticket)})`)
    if (maisVendas && maisVendas.vendas > 0) partes.push(`${maisVendas.hora}h: mais vendas (${maisVendas.vendas})`)
    insightHoras = partes.join(' · ') || null
  }

  // ---- Horário de funcionamento estimado pelas vendas (por dia da semana) ----
  // Abre na hora cheia da venda mais cedo; fecha na meia hora seguinte à venda mais tarde.
  const janela = new Map<number, { abre: number; fecha: number }>()
  for (const [data, e] of porData) {
    const dow = diaSemanaDeData(data)
    const abre = Math.floor(e.primeira / 60) * 60
    const fecha = Math.ceil((e.ultima + 1) / 30) * 30
    const j = janela.get(dow)
    janela.set(dow, { abre: j ? Math.min(j.abre, abre) : abre, fecha: j ? Math.max(j.fecha, fecha) : fecha })
  }

  // ---- Dia da semana, normalizado por hora de loja aberta ----
  const semana: PontoSemana[] = []
  const detalheDow = new Map<number, { data: string; total: number }[]>()
  for (let dow = 0; dow < 7; dow++) {
    const dsAberto = datas.filter((d) => diaSemanaDeData(d) === dow && aberto(d))
    const j = janela.get(dow)
    const horasDia = j ? (j.fecha - j.abre) / 60 : 0
    const total = dsAberto.reduce((s, d) => s + (porData.get(d)?.total ?? 0), 0)
    const horasAbertas = horasDia * dsAberto.length
    detalheDow.set(dow, dsAberto.map((d) => ({ data: d, total: porData.get(d)?.total ?? 0 })))
    semana.push({
      dia: dow,
      label: DIAS_SEMANA_CURTO[dow],
      total,
      horasAbertas,
      diasAbertos: dsAberto.length,
      porHoraAberta: horasAbertas > 0 ? total / horasAbertas : 0,
      aberto: dsAberto.length > 0,
      melhor: false,
    })
  }
  const ordenada = semana.filter((s) => s.aberto).sort((a, b) => b.porHoraAberta - a.porHoraAberta)
  const lider = ordenada[0]
  if (lider && lider.porHoraAberta > 0) lider.melhor = true

  let insightSemana: string | null = null
  if (lider && lider.porHoraAberta > 0) {
    const ds = (detalheDow.get(lider.dia) ?? []).slice().sort((a, b) => b.total - a.total)
    const nome = DIAS_SEMANA_LONGO[lider.dia]
    const fem = lider.dia !== 0 && lider.dia !== 6
    let distorce = false
    if (ds.length >= 2 && ordenada[1]) {
      const resto = ds.slice(1)
      const mediaResto = resto.reduce((s, d) => s + d.total, 0) / resto.length
      const j = janela.get(lider.dia)
      const horasDia = j ? (j.fecha - j.abre) / 60 : 0
      const semMelhor = horasDia > 0 ? mediaResto / horasDia : 0
      // Sem o melhor dia ele deixaria de liderar, ou o melhor dia vale mais que o dobro dos demais.
      distorce = semMelhor < ordenada[1].porHoraAberta || ds[0].total > mediaResto * 2
      if (distorce) {
        const outras =
          resto.length === 1
            ? `${fem ? 'a outra' : 'o outro'} ${nome.toLowerCase()} fez ${brlInteiro(resto[0].total)}`
            : `${fem ? 'as outras' : 'os outros'} fizeram em média ${brlInteiro(mediaResto)}`
        insightSemana = `${nome} lidera por causa do dia ${formatarDataCurta(ds[0].data)} (${brlInteiro(ds[0].total)}) — ${outras}`
      }
    }
    if (!distorce) {
      insightSemana = `${nome} rende mais por hora aberta (${brlInteiro(lider.porHoraAberta)}/h)`
      const pior = ordenada[ordenada.length - 1]
      if (pior && pior !== lider) insightSemana += ` · ${DIAS_SEMANA_LONGO[pior.dia].toLowerCase()} é o mais fraco (${brlInteiro(pior.porHoraAberta)}/h)`
    }
  }

  // ---- Dias ----
  const dias: PontoDia[] = datas.filter(aberto).map((data) => {
    const e = porData.get(data)
    const total = e?.total ?? 0
    return { data, label: data.slice(8), total, vendas: e?.vendas ?? 0, bateuMeta: metaDiaria ? total >= metaDiaria : null }
  })
  const diasMetaBatida = metaDiaria ? dias.filter((d) => d.bateuMeta).length : 0
  const tituloDias = metaDiaria
    ? `Faturamento por dia — meta batida em ${diasMetaBatida} de ${dias.length} dia${dias.length === 1 ? '' : 's'}`
    : 'Faturamento por dia'

  let insightDias: string | null = null
  const diasComTotal = dias.filter((d) => d.total > 0)
  if (diasComTotal.length > 0) {
    const ord = [...diasComTotal].sort((a, b) => b.total - a.total)
    const melhor = ord[0]
    const pior = ord[ord.length - 1]
    const partes = [`Melhor dia: ${formatarDataCurta(melhor.data)} (${brl(melhor.total)})`]
    if (pior !== melhor) partes.push(`mais fraco: ${formatarDataCurta(pior.data)} (${brl(pior.total)})`)
    const semVenda = dias.filter((d) => d.total === 0).length
    if (semVenda) partes.push(`${semVenda} dia${semVenda === 1 ? '' : 's'} aberto${semVenda === 1 ? '' : 's'} sem venda`)
    insightDias = partes.join(' · ')
  }

  // ---- Horário estimado e avisos ----
  const grupos = new Map<string, number[]>()
  for (const [dow, j] of janela) {
    const k = `${formatarHora(j.abre)} às ${formatarHora(j.fecha)}`
    grupos.set(k, [...(grupos.get(k) ?? []), dow])
  }
  const horarioEstimado = [...grupos.entries()]
    .map(([k, ds]) => ({ k, ds: ds.sort((a, b) => a - b) }))
    .sort((a, b) => a.ds[0] - b.ds[0])
    .map(({ k, ds }) => `${ds.map((d) => DIAS_SEMANA_CURTO[d]).join('/')} ${k}`)
    .join(' · ')

  const avisos: string[] = ['Horário de Brasília.']
  if (horarioEstimado) avisos.push(`Funcionamento estimado pelas próprias vendas: ${horarioEstimado}.`)
  const poucaAmostra = diasComVenda > 0 && diasComVenda < MIN_DIAS_AMOSTRA
  if (poucaAmostra) {
    avisos.push(`É pouco dado ainda (${diasComVenda} dia${diasComVenda === 1 ? '' : 's'} com venda) — serve como noção, não como regra fixa.`)
  }

  return {
    totalVendas: vendas.length,
    receita,
    ticketMedio: vendas.length ? receita / vendas.length : 0,
    diasComVenda,
    diasNoPeriodo: datas.length,
    horas,
    tituloHoras,
    insightHoras,
    semana,
    insightSemana,
    dias,
    tituloDias,
    insightDias,
    metaDiaria,
    diasMetaBatida,
    diasAbertos: dias.length,
    diasFechados,
    horarioEstimado,
    avisos,
    poucaAmostra,
  }
}
