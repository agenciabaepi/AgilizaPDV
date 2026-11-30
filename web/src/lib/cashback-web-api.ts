import { supabase } from './supabase'

export type CashbackConfigRow = {
  ativo: number
  percentual_padrao: number
  modo_validade: string
  dias_validade: number | null
  data_validade_fixa: string | null
  valor_minimo_compra_gerar: number
  valor_minimo_compra_usar: number
  valor_maximo_uso_por_venda: number | null
  permitir_quitar_total: number
  permitir_uso_mesma_compra: number
  calcular_sobre: string
  excluir_itens_com_desconto: number
  excluir_itens_promocionais: number
  gerar_sobre_valor_apos_cashback: number
  modo_lista: string
  arredondamento: string
  dias_alerta_expiracao: number
}

type UpdateCashbackConfigInput = Partial<{
  ativo: boolean
  percentual_padrao: number
  modo_validade: string
  dias_validade: number | null
  data_validade_fixa: string | null
  valor_minimo_compra_gerar: number
  valor_minimo_compra_usar: number
  valor_maximo_uso_por_venda: number | null
  permitir_quitar_total: boolean
  permitir_uso_mesma_compra: boolean
  calcular_sobre: string
  excluir_itens_com_desconto: boolean
  excluir_itens_promocionais: boolean
  gerar_sobre_valor_apos_cashback: boolean
  modo_lista: string
  arredondamento: string
  dias_alerta_expiracao: number
}>

function boolToInt(v: boolean | undefined, fallback: number): number {
  if (v === undefined) return fallback
  return v ? 1 : 0
}

function mapConfig(r: Record<string, unknown>): CashbackConfigRow {
  return {
    ativo: Number(r.ativo) || 0,
    percentual_padrao: Number(r.percentual_padrao) || 0,
    modo_validade: (r.modo_validade as string) || 'NUNCA',
    dias_validade: r.dias_validade != null ? Number(r.dias_validade) : null,
    data_validade_fixa: (r.data_validade_fixa as string) ?? null,
    valor_minimo_compra_gerar: Number(r.valor_minimo_compra_gerar) || 0,
    valor_minimo_compra_usar: Number(r.valor_minimo_compra_usar) || 0,
    valor_maximo_uso_por_venda:
      r.valor_maximo_uso_por_venda != null ? Number(r.valor_maximo_uso_por_venda) : null,
    permitir_quitar_total: Number(r.permitir_quitar_total) !== 0 ? 1 : 0,
    permitir_uso_mesma_compra: Number(r.permitir_uso_mesma_compra) !== 0 ? 1 : 0,
    calcular_sobre: (r.calcular_sobre as string) || 'LIQUIDO',
    excluir_itens_com_desconto: Number(r.excluir_itens_com_desconto) || 0,
    excluir_itens_promocionais: Number(r.excluir_itens_promocionais) || 0,
    gerar_sobre_valor_apos_cashback: Number(r.gerar_sobre_valor_apos_cashback) || 0,
    modo_lista: (r.modo_lista as string) || 'TODOS_EXCETO_EXCLUIDOS',
    arredondamento: (r.arredondamento as string) || 'PADRAO',
    dias_alerta_expiracao: Number(r.dias_alerta_expiracao) || 7,
  }
}

export async function getCashbackConfig(empresaId: string): Promise<CashbackConfigRow> {
  const { data, error } = await supabase
    .from('cashback_configuracoes')
    .select('*')
    .eq('empresa_id', empresaId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (data) return mapConfig(data as Record<string, unknown>)

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const { data: inserted, error: insertErr } = await supabase
    .from('cashback_configuracoes')
    .insert({
      id,
      empresa_id: empresaId,
      ativo: 0,
      percentual_padrao: 0,
      modo_validade: 'NUNCA',
      valor_minimo_compra_gerar: 0,
      valor_minimo_compra_usar: 0,
      permitir_quitar_total: 1,
      permitir_uso_mesma_compra: 1,
      calcular_sobre: 'LIQUIDO',
      excluir_itens_com_desconto: 0,
      excluir_itens_promocionais: 0,
      gerar_sobre_valor_apos_cashback: 0,
      modo_lista: 'TODOS_EXCETO_EXCLUIDOS',
      arredondamento: 'PADRAO',
      dias_alerta_expiracao: 7,
      updated_at: now,
    })
    .select('*')
    .single()
  if (insertErr) {
    // Outra aba/request pode ter criado a linha no meio do caminho.
    if (insertErr.code === '23505') {
      const { data: again, error: againErr } = await supabase
        .from('cashback_configuracoes')
        .select('*')
        .eq('empresa_id', empresaId)
        .single()
      if (againErr) throw new Error(againErr.message)
      return mapConfig(again as Record<string, unknown>)
    }
    throw new Error(insertErr.message)
  }
  return mapConfig(inserted as Record<string, unknown>)
}

export async function updateCashbackConfig(
  empresaId: string,
  data: UpdateCashbackConfigInput
): Promise<CashbackConfigRow> {
  const cur = await getCashbackConfig(empresaId)
  const next = {
    ativo: boolToInt(data.ativo, cur.ativo),
    percentual_padrao: data.percentual_padrao ?? cur.percentual_padrao,
    modo_validade: data.modo_validade ?? cur.modo_validade,
    dias_validade: data.dias_validade !== undefined ? data.dias_validade : cur.dias_validade,
    data_validade_fixa:
      data.data_validade_fixa !== undefined ? data.data_validade_fixa : cur.data_validade_fixa,
    valor_minimo_compra_gerar: data.valor_minimo_compra_gerar ?? cur.valor_minimo_compra_gerar,
    valor_minimo_compra_usar: data.valor_minimo_compra_usar ?? cur.valor_minimo_compra_usar,
    valor_maximo_uso_por_venda:
      data.valor_maximo_uso_por_venda !== undefined
        ? data.valor_maximo_uso_por_venda
        : cur.valor_maximo_uso_por_venda,
    permitir_quitar_total: boolToInt(data.permitir_quitar_total, cur.permitir_quitar_total),
    permitir_uso_mesma_compra: boolToInt(data.permitir_uso_mesma_compra, cur.permitir_uso_mesma_compra),
    calcular_sobre: data.calcular_sobre ?? cur.calcular_sobre,
    excluir_itens_com_desconto: boolToInt(
      data.excluir_itens_com_desconto,
      cur.excluir_itens_com_desconto
    ),
    excluir_itens_promocionais: boolToInt(
      data.excluir_itens_promocionais,
      cur.excluir_itens_promocionais
    ),
    gerar_sobre_valor_apos_cashback: boolToInt(
      data.gerar_sobre_valor_apos_cashback,
      cur.gerar_sobre_valor_apos_cashback
    ),
    modo_lista: data.modo_lista ?? cur.modo_lista,
    arredondamento: data.arredondamento ?? cur.arredondamento,
    dias_alerta_expiracao: data.dias_alerta_expiracao ?? cur.dias_alerta_expiracao,
    updated_at: new Date().toISOString(),
  }

  const { data: updated, error } = await supabase
    .from('cashback_configuracoes')
    .update(next)
    .eq('empresa_id', empresaId)
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  return mapConfig(updated as Record<string, unknown>)
}

// ── Leitura de saldos/extrato (painel web) ──────────────────────────────────
// No PDV desktop esses dados vêm do banco local; no painel web, do Supabase.

export type CashbackClienteWebRow = {
  cliente_id: string
  nome: string
  cpf_cnpj: string | null
  telefone: string | null
  saldo_disponivel: number
  saldo_expirado_acumulado: number
  total_gerado: number
  total_utilizado: number
  bloqueado: number
  ultima_mov: string | null
}

function onlyDocDigits(v: string | null | undefined): string {
  return (v ?? '').replace(/\D/g, '')
}

export async function listCashbackClientesWeb(
  empresaId: string,
  opts: { q?: string; filtro?: 'com_saldo' | 'sem_saldo' | 'todos'; ordem?: 'saldo_desc' | 'mov_desc' | 'nome' | 'cpf' } = {}
): Promise<CashbackClienteWebRow[]> {
  const [{ data: clientes, error: cErr }, { data: saldos, error: sErr }, { data: movs, error: mErr }] =
    await Promise.all([
      supabase.from('clientes').select('id, nome, cpf_cnpj, telefone').eq('empresa_id', empresaId),
      supabase.from('cashback_saldos').select('*').eq('empresa_id', empresaId),
      supabase
        .from('cashback_movimentacoes')
        .select('cliente_id, created_at')
        .eq('empresa_id', empresaId)
        .order('created_at', { ascending: false })
        .limit(1000),
    ])
  if (cErr) throw cErr
  if (sErr) throw sErr
  if (mErr) throw mErr

  const saldoByCliente = new Map((saldos ?? []).map((s) => [String(s.cliente_id), s]))
  const ultimaByCliente = new Map<string, string>()
  for (const m of movs ?? []) {
    const id = String(m.cliente_id)
    if (!ultimaByCliente.has(id)) ultimaByCliente.set(id, String(m.created_at))
  }

  let rows: CashbackClienteWebRow[] = (clientes ?? []).map((c) => {
    const s = saldoByCliente.get(String(c.id))
    return {
      cliente_id: String(c.id),
      nome: String(c.nome ?? ''),
      cpf_cnpj: (c.cpf_cnpj as string | null) ?? null,
      telefone: (c.telefone as string | null) ?? null,
      saldo_disponivel: Number(s?.saldo_disponivel) || 0,
      saldo_expirado_acumulado: Number(s?.saldo_expirado_acumulado) || 0,
      total_gerado: Number(s?.total_gerado) || 0,
      total_utilizado: Number(s?.total_utilizado) || 0,
      bloqueado: Number(s?.bloqueado) || 0,
      ultima_mov: ultimaByCliente.get(String(c.id)) ?? null,
    }
  })

  const q = opts.q?.trim().toLowerCase() ?? ''
  if (q) {
    const qDigits = q.replace(/\D/g, '')
    rows = rows.filter(
      (r) =>
        r.nome.toLowerCase().includes(q) ||
        (qDigits && onlyDocDigits(r.cpf_cnpj).includes(qDigits)) ||
        (r.telefone ?? '').toLowerCase().includes(q)
    )
  }
  if (opts.filtro === 'com_saldo') rows = rows.filter((r) => r.saldo_disponivel > 0.001)
  if (opts.filtro === 'sem_saldo') rows = rows.filter((r) => r.saldo_disponivel <= 0.001)

  const byNome = (a: CashbackClienteWebRow, b: CashbackClienteWebRow) => a.nome.localeCompare(b.nome, 'pt-BR')
  const ordem = opts.ordem ?? 'nome'
  rows.sort((a, b) => {
    if (ordem === 'saldo_desc') return b.saldo_disponivel - a.saldo_disponivel || byNome(a, b)
    if (ordem === 'mov_desc') return (b.ultima_mov ?? '').localeCompare(a.ultima_mov ?? '') || byNome(a, b)
    if (ordem === 'cpf') return (a.cpf_cnpj ?? '').localeCompare(b.cpf_cnpj ?? '') || byNome(a, b)
    return byNome(a, b)
  })
  return rows.slice(0, 300)
}

export async function getSaldoCashbackClienteWeb(empresaId: string, clienteId: string) {
  const [{ data: s, error }, { data: creditos, error: crErr }, cfg] = await Promise.all([
    supabase.from('cashback_saldos').select('*').eq('empresa_id', empresaId).eq('cliente_id', clienteId).maybeSingle(),
    supabase
      .from('cashback_creditos')
      .select('valor_restante, expira_em, status')
      .eq('empresa_id', empresaId)
      .eq('cliente_id', clienteId)
      .eq('status', 'ATIVO')
      .gt('valor_restante', 0),
    getCashbackConfig(empresaId).catch(() => null),
  ])
  if (error) throw error
  if (crErr) throw crErr

  const agora = Date.now()
  const alertaMs = (cfg?.dias_alerta_expiracao || 7) * 86_400_000
  let prestes = 0
  let proxima: string | null = null
  for (const c of creditos ?? []) {
    if (!c.expira_em) continue
    const t = new Date(String(c.expira_em)).getTime()
    if (t <= agora) continue
    if (t <= agora + alertaMs) prestes += Number(c.valor_restante) || 0
    if (!proxima || t < new Date(proxima).getTime()) proxima = String(c.expira_em)
  }

  return {
    saldo_disponivel: Number(s?.saldo_disponivel) || 0,
    saldo_expirado_acumulado: Number(s?.saldo_expirado_acumulado) || 0,
    total_gerado: Number(s?.total_gerado) || 0,
    total_utilizado: Number(s?.total_utilizado) || 0,
    bloqueado: Number(s?.bloqueado) === 1,
    prestes_expirar: Math.round(prestes * 100) / 100,
    proxima_expiracao: proxima,
  }
}

export async function listCashbackMovimentacoesWeb(empresaId: string, clienteId: string, limit = 200) {
  const { data, error } = await supabase
    .from('cashback_movimentacoes')
    .select('id, tipo, origem, venda_id, valor, saldo_disponivel_apos, observacao, created_at')
    .eq('empresa_id', empresaId)
    .eq('cliente_id', clienteId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []).map((m) => ({
    ...m,
    valor: Number(m.valor) || 0,
    saldo_disponivel_apos: m.saldo_disponivel_apos != null ? Number(m.saldo_disponivel_apos) : null,
  }))
}

export async function listCashbackCreditosClienteWeb(empresaId: string, clienteId: string, limit = 300) {
  const { data, error } = await supabase
    .from('cashback_creditos')
    .select('id, venda_id_origem, valor_inicial, valor_restante, expira_em, status, created_at')
    .eq('empresa_id', empresaId)
    .eq('cliente_id', clienteId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []).map((c) => ({
    ...c,
    valor_inicial: Number(c.valor_inicial) || 0,
    valor_restante: Number(c.valor_restante) || 0,
  }))
}

export async function relatorioCashbackWeb(empresaId: string) {
  const { data, error } = await supabase
    .from('cashback_movimentacoes')
    .select('tipo, valor')
    .eq('empresa_id', empresaId)
  if (error) throw error
  const soma = (tipo: string) =>
    Math.round((data ?? []).filter((m) => m.tipo === tipo).reduce((s, m) => s + (Number(m.valor) || 0), 0) * 100) / 100
  return {
    total_gerado: soma('CREDITO_VENDA'),
    total_usado: soma('DEBITO_USO'),
    total_expirado: soma('EXPIRACAO'),
    total_ajuste_credito: soma('AJUSTE_CREDITO'),
    total_ajuste_debito: soma('AJUSTE_DEBITO'),
  }
}

/** Bloco "Programa de cashback" do cupom no painel web (mesma regra de `getCashbackCupomExtras` no desktop). */
export async function getCashbackCupomExtrasWeb(
  empresaId: string,
  venda: { id: string; cliente_id: string | null; cashback_gerado: number; cashback_usado: number; total?: number }
): Promise<{
  cliente_nome: string
  gerado: number
  usado: number
  saldo_disponivel: number | null
  validade_credito_iso: string | null
  motivo_nao_gerado?: string
} | null> {
  if (!venda.cliente_id) return null
  const gerado = Number(venda.cashback_gerado) || 0
  const usado = Number(venda.cashback_usado) || 0

  const [{ data: cliente }, { data: saldo }, { data: credito }, cfg] = await Promise.all([
    supabase.from('clientes').select('nome, cpf_cnpj, empresa_id').eq('id', venda.cliente_id).maybeSingle(),
    supabase
      .from('cashback_saldos')
      .select('saldo_disponivel')
      .eq('empresa_id', empresaId)
      .eq('cliente_id', venda.cliente_id)
      .maybeSingle(),
    gerado > 0
      ? supabase
          .from('cashback_creditos')
          .select('expira_em')
          .eq('venda_id_origem', venda.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    getCashbackConfig(empresaId).catch(() => null),
  ])
  if (!cliente || String(cliente.empresa_id) !== empresaId) return null

  let motivo: string | undefined
  if (gerado <= 0 && usado <= 0) {
    const doc = onlyDocDigits(cliente.cpf_cnpj as string | null)
    const minimo = Number(cfg?.valor_minimo_compra_gerar) || 0
    if (!cfg || !Number(cfg.ativo)) motivo = 'Programa de cashback desativado no painel administrativo.'
    else if ((Number(cfg.percentual_padrao) || 0) <= 0) motivo = 'Percentual de cashback está zerado nas configurações.'
    else if (doc.length !== 11 && doc.length !== 14) motivo = 'Cliente sem CPF/CNPJ válido (11 ou 14 dígitos).'
    else if (minimo > 0 && (venda.total ?? 0) < minimo) {
      motivo = `Compra abaixo do mínimo para gerar cashback (R$ ${minimo.toFixed(2)}).`
    }
  }

  return {
    cliente_nome: String(cliente.nome ?? ''),
    gerado,
    usado,
    saldo_disponivel: saldo ? Number(saldo.saldo_disponivel) || 0 : null,
    validade_credito_iso: (credito?.expira_em as string | null | undefined) ?? null,
    motivo_nao_gerado: motivo,
  }
}
