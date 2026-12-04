import { randomUUID } from 'expo-crypto';
import { hojeIso, isoDia } from './format';
import { empresaId, useSession } from './session';
import { supabase } from './supabase';

/* Mesmas tabelas e regras do painel web (web/src/lib/web-electron-api.ts, contas-pagar-api.ts). */

const IN_CHUNK = 200;
const PAGE = 1000;

function usuarioId(): string | null {
  return useSession.getState().sessao?.usuario.id ?? null;
}

function nomeDoJoin(v: unknown): string | null {
  if (v == null) return null;
  const o = (Array.isArray(v) ? v[0] : v) as { nome?: string; numero?: number } | undefined;
  return o?.nome?.trim() || null;
}

async function inChunks<T>(table: string, select: string, column: string, ids: string[]): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const { data, error } = await supabase.from(table).select(select).in(column, ids.slice(i, i + IN_CHUNK));
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

function inicioDoDia(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDias(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/* ───────────────────────── Empresa / caixa ───────────────────────── */

export async function getEmpresa() {
  const { data, error } = await supabase.from('empresas').select('id, nome').eq('id', empresaId()).maybeSingle();
  if (error) throw error;
  return { id: String(data?.id ?? ''), nome: String(data?.nome ?? 'Minha empresa') };
}

export type CaixaAberto = { id: string; aberto_em: string; valor_inicial: number } | null;

export async function getCaixaAberto(): Promise<CaixaAberto> {
  const { data, error } = await supabase
    .from('caixas')
    .select('id, aberto_em, valor_inicial')
    .eq('empresa_id', empresaId())
    .eq('status', 'ABERTO')
    .order('aberto_em', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? { id: String(data.id), aberto_em: String(data.aberto_em), valor_inicial: Number(data.valor_inicial) || 0 } : null;
}

/* ───────────────────────── Vendas ───────────────────────── */

export type VendaResumo = {
  id: string;
  numero: number;
  status: string;
  total: number;
  created_at: string;
  venda_online: boolean;
  cliente_nome: string | null;
};

const VENDA_SELECT = 'id, numero, status, total, created_at, venda_online, clientes(nome)';

function rowToVenda(r: Record<string, unknown>): VendaResumo {
  return {
    id: String(r.id),
    numero: Number(r.numero) || 0,
    status: String(r.status ?? ''),
    total: Number(r.total) || 0,
    created_at: String(r.created_at),
    venda_online: Number(r.venda_online) === 1,
    cliente_nome: nomeDoJoin(r.clientes),
  };
}

async function listVendasDesde(inicio: Date, fim?: Date): Promise<VendaResumo[]> {
  const out: VendaResumo[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase
      .from('vendas')
      .select(VENDA_SELECT)
      .eq('empresa_id', empresaId())
      .gte('created_at', inicio.toISOString())
      .order('created_at', { ascending: false })
      .range(from, from + PAGE - 1);
    if (fim) q = q.lt('created_at', fim.toISOString());
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data ?? []).map((r) => rowToVenda(r as Record<string, unknown>)));
    if (!data || data.length < PAGE || out.length >= 20_000) break;
  }
  return out;
}

export type Periodo = 'hoje' | 'ontem' | '7d' | 'mes';

export function rangePeriodo(p: Periodo): { inicio: Date; fim?: Date } {
  const hoje = inicioDoDia();
  if (p === 'ontem') return { inicio: addDias(hoje, -1), fim: hoje };
  if (p === '7d') return { inicio: addDias(hoje, -6) };
  if (p === 'mes') return { inicio: new Date(hoje.getFullYear(), hoje.getMonth(), 1) };
  return { inicio: hoje };
}

export async function listVendas(p: Periodo) {
  const { inicio, fim } = rangePeriodo(p);
  const vendas = await listVendasDesde(inicio, fim);
  const ok = vendas.filter((v) => v.status === 'CONCLUIDA');
  return {
    vendas,
    total: ok.reduce((s, v) => s + v.total, 0),
    quantidade: ok.length,
  };
}

export type VendaDetalhe = {
  venda: VendaResumo & { subtotal: number; desconto_total: number; troco: number; cashback_usado: number };
  itens: { descricao: string; quantidade: number; preco_unitario: number; desconto: number; total: number; produto_id: string | null }[];
  pagamentos: { forma: string; valor: number }[];
  vendedor: string | null;
};

export async function getVenda(id: string): Promise<VendaDetalhe> {
  const { data: v, error } = await supabase
    .from('vendas')
    .select('*, clientes(nome)')
    .eq('id', id)
    .eq('empresa_id', empresaId())
    .maybeSingle();
  if (error) throw error;
  if (!v) throw new Error('Venda não encontrada.');
  const [itens, pags, vend] = await Promise.all([
    supabase.from('venda_itens').select('produto_id, descricao, preco_unitario, quantidade, desconto, total').eq('venda_id', id),
    supabase.from('pagamentos').select('forma, valor').eq('venda_id', id),
    v.usuario_id ? supabase.from('usuarios').select('nome').eq('id', v.usuario_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (itens.error) throw itens.error;
  return {
    venda: {
      ...rowToVenda(v as Record<string, unknown>),
      subtotal: Number(v.subtotal) || 0,
      desconto_total: Number(v.desconto_total) || 0,
      troco: Number(v.troco) || 0,
      cashback_usado: Number(v.cashback_usado) || 0,
    },
    itens: (itens.data ?? []).map((i) => ({
      produto_id: i.produto_id != null ? String(i.produto_id) : null,
      descricao: String(i.descricao ?? ''),
      preco_unitario: Number(i.preco_unitario) || 0,
      quantidade: Number(i.quantidade) || 0,
      desconto: Number(i.desconto) || 0,
      total: Number(i.total) || 0,
    })),
    pagamentos: (pags.data ?? []).map((p) => ({ forma: String(p.forma), valor: Number(p.valor) || 0 })),
    vendedor: (vend.data as { nome?: string } | null)?.nome?.trim() || null,
  };
}

/* ───────────────────────── Dashboard ───────────────────────── */

export type Dashboard = {
  hoje: { receita: number; vendas: number; ticket: number; canceladas: number };
  ontem: { receita: number; vendas: number };
  mes: { receita: number; vendas: number };
  serie: { dia: string; total: number }[];
  formas: { forma: string; valor: number }[];
  top: { nome: string; quantidade: number; total: number }[];
  ultimas: VendaResumo[];
  caixa: CaixaAberto;
  contas: { pagarHoje: number; pagarVencidas: number; receberVencidas: number; qtdPagar: number; qtdReceber: number };
};

export async function getDashboard(): Promise<Dashboard> {
  const hoje = inicioDoDia();
  const ontem = addDias(hoje, -1);
  const seteDias = addDias(hoje, -6);
  const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const desde = seteDias < inicioMes ? seteDias : inicioMes;
  const hojeStr = hojeIso();
  const emp = empresaId();

  const [vendas, caixa, pagar, receber] = await Promise.all([
    listVendasDesde(desde < ontem ? desde : ontem),
    getCaixaAberto(),
    supabase.from('contas_pagar').select('valor, vencimento').eq('empresa_id', emp).eq('status', 'PENDENTE').lte('vencimento', hojeStr).limit(2000),
    supabase.from('contas_receber').select('valor, vencimento').eq('empresa_id', emp).eq('status', 'PENDENTE').lt('vencimento', hojeStr).limit(2000),
  ]);

  const ok = vendas.filter((v) => v.status === 'CONCLUIDA');
  const t = (d: string) => new Date(d).getTime();
  const deHoje = ok.filter((v) => t(v.created_at) >= hoje.getTime());
  const deOntem = ok.filter((v) => t(v.created_at) >= ontem.getTime() && t(v.created_at) < hoje.getTime());
  const doMes = ok.filter((v) => t(v.created_at) >= inicioMes.getTime());
  const soma = (l: VendaResumo[]) => l.reduce((s, v) => s + v.total, 0);

  const serieMap = new Map<string, number>();
  for (let i = 0; i < 7; i++) serieMap.set(isoDia(addDias(seteDias, i)), 0);
  for (const v of ok) {
    const k = isoDia(new Date(v.created_at));
    if (serieMap.has(k)) serieMap.set(k, (serieMap.get(k) ?? 0) + v.total);
  }

  const idsHoje = deHoje.map((v) => v.id);
  const [pags, itens] = await Promise.all([
    inChunks<{ forma: string; valor: number }>('pagamentos', 'forma, valor', 'venda_id', idsHoje),
    inChunks<{ descricao: string; produto_id: string | null; quantidade: number; total: number }>(
      'venda_itens',
      'descricao, produto_id, quantidade, total',
      'venda_id',
      idsHoje
    ),
  ]);

  const formas = new Map<string, number>();
  for (const p of pags) {
    if (p.forma === 'A_PRAZO') continue;
    formas.set(p.forma, (formas.get(p.forma) ?? 0) + Number(p.valor));
  }
  const top = new Map<string, { nome: string; quantidade: number; total: number }>();
  for (const i of itens) {
    const k = i.produto_id ?? i.descricao;
    const e = top.get(k) ?? { nome: i.descricao, quantidade: 0, total: 0 };
    e.quantidade += Number(i.quantidade) || 0;
    e.total += Number(i.total) || 0;
    top.set(k, e);
  }

  const pagarRows = (pagar.data ?? []) as { valor: number; vencimento: string }[];
  const receberRows = (receber.data ?? []) as { valor: number }[];

  return {
    hoje: {
      receita: soma(deHoje),
      vendas: deHoje.length,
      ticket: deHoje.length ? soma(deHoje) / deHoje.length : 0,
      canceladas: vendas.filter((v) => v.status === 'CANCELADA' && t(v.created_at) >= hoje.getTime()).length,
    },
    ontem: { receita: soma(deOntem), vendas: deOntem.length },
    mes: { receita: soma(doMes), vendas: doMes.length },
    serie: [...serieMap.entries()].map(([dia, total]) => ({ dia, total })),
    formas: [...formas.entries()].map(([forma, valor]) => ({ forma, valor })).sort((a, b) => b.valor - a.valor),
    top: [...top.values()].sort((a, b) => b.quantidade - a.quantidade).slice(0, 5),
    ultimas: vendas.filter((v) => t(v.created_at) >= hoje.getTime()).slice(0, 5),
    caixa,
    contas: {
      pagarHoje: pagarRows.filter((r) => String(r.vencimento).slice(0, 10) === hojeStr).reduce((s, r) => s + Number(r.valor), 0),
      pagarVencidas: pagarRows.filter((r) => String(r.vencimento).slice(0, 10) < hojeStr).reduce((s, r) => s + Number(r.valor), 0),
      receberVencidas: receberRows.reduce((s, r) => s + Number(r.valor), 0),
      qtdPagar: pagarRows.length,
      qtdReceber: receberRows.length,
    },
  };
}

/* ───────────────────────── Produtos ───────────────────────── */

export type Produto = {
  id: string;
  codigo: number | null;
  nome: string;
  sku: string | null;
  codigo_barras: string | null;
  preco: number;
  custo: number;
  markup: number;
  unidade: string;
  ativo: boolean;
  controla_estoque: boolean;
  estoque_atual: number;
  estoque_minimo: number;
  alerta_estoque_minimo: boolean;
};

const PRODUTO_SELECT =
  'id, codigo, nome, sku, codigo_barras, preco, custo, markup, unidade, ativo, controla_estoque, estoque_atual, estoque_minimo, alerta_estoque_minimo';

function rowToProduto(r: Record<string, unknown>): Produto {
  return {
    id: String(r.id),
    codigo: r.codigo != null ? Number(r.codigo) : null,
    nome: String(r.nome ?? ''),
    sku: (r.sku as string | null) ?? null,
    codigo_barras: (r.codigo_barras as string | null) ?? null,
    preco: Number(r.preco) || 0,
    custo: Number(r.custo) || 0,
    markup: Number(r.markup) || 0,
    unidade: String(r.unidade ?? 'UN'),
    ativo: Number(r.ativo) === 1,
    controla_estoque: Number(r.controla_estoque) === 1,
    estoque_atual: Number(r.estoque_atual) || 0,
    estoque_minimo: Number(r.estoque_minimo) || 0,
    alerta_estoque_minimo: r.alerta_estoque_minimo == null ? true : Number(r.alerta_estoque_minimo) === 1,
  };
}

export const estoqueBaixo = (p: Produto) =>
  p.ativo && p.controla_estoque && p.alerta_estoque_minimo && p.estoque_atual <= p.estoque_minimo;

export type FiltroProduto = 'todos' | 'baixo' | 'inativos';
export const PRODUTOS_PAGE = 40;

export async function listProdutos(busca: string, filtro: FiltroProduto, offset: number): Promise<Produto[]> {
  let q = supabase.from('produtos').select(PRODUTO_SELECT).eq('empresa_id', empresaId());
  // Caracteres que quebram o filtro "or" do PostgREST.
  const termo = busca.trim().replace(/[,()*%\\]/g, ' ').trim();
  if (termo) {
    const partes = [`nome.ilike.%${termo}%`, `sku.ilike.%${termo}%`, `codigo_barras.ilike.%${termo}%`];
    if (/^\d{1,9}$/.test(termo)) partes.push(`codigo.eq.${termo}`);
    q = q.or(partes.join(','));
  } else {
    q = q.is('produto_pai_id', null);
  }
  if (filtro === 'inativos') q = q.eq('ativo', 0);
  else q = q.eq('ativo', 1);

  if (filtro === 'baixo') {
    // Comparação entre colunas não existe no PostgREST: filtra aqui (só produtos com controle de estoque).
    const { data, error } = await q.eq('controla_estoque', 1).order('estoque_atual').limit(3000);
    if (error) throw error;
    return (data ?? []).map((r) => rowToProduto(r as Record<string, unknown>)).filter(estoqueBaixo).slice(offset, offset + PRODUTOS_PAGE);
  }

  const { data, error } = await q.order('nome').range(offset, offset + PRODUTOS_PAGE - 1);
  if (error) throw error;
  return (data ?? []).map((r) => rowToProduto(r as Record<string, unknown>));
}

export async function getProduto(id: string): Promise<Produto> {
  const { data, error } = await supabase.from('produtos').select(PRODUTO_SELECT).eq('id', id).eq('empresa_id', empresaId()).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Produto não encontrado.');
  return rowToProduto(data as Record<string, unknown>);
}

/** Leitor de código: procura pelo código de barras, depois SKU e código interno. */
export async function buscarPorCodigo(codigo: string): Promise<Produto | null> {
  const c = codigo.trim();
  if (!c) return null;
  const emp = empresaId();
  for (const col of ['codigo_barras', 'sku'] as const) {
    const { data, error } = await supabase.from('produtos').select(PRODUTO_SELECT).eq('empresa_id', emp).eq(col, c).limit(1);
    if (error) throw error;
    if (data?.[0]) return rowToProduto(data[0] as Record<string, unknown>);
  }
  if (/^\d{1,9}$/.test(c)) {
    const { data } = await supabase.from('produtos').select(PRODUTO_SELECT).eq('empresa_id', emp).eq('codigo', Number(c)).limit(1);
    if (data?.[0]) return rowToProduto(data[0] as Record<string, unknown>);
  }
  return null;
}

export async function produtoVendasRecentes(produtoId: string) {
  const desde = addDias(inicioDoDia(), -29).toISOString();
  const { data, error } = await supabase
    .from('venda_itens')
    .select('quantidade, total, vendas!inner(status, created_at, empresa_id)')
    .eq('produto_id', produtoId)
    .eq('vendas.empresa_id', empresaId())
    .eq('vendas.status', 'CONCLUIDA')
    .gte('vendas.created_at', desde)
    .limit(5000);
  if (error) return null; // informativo: não derruba a tela se o join não existir
  return (data ?? []).reduce(
    (acc, r) => ({ quantidade: acc.quantidade + (Number(r.quantidade) || 0), total: acc.total + (Number(r.total) || 0) }),
    { quantidade: 0, total: 0 }
  );
}

const arred2 = (n: number) => Math.round(n * 100) / 100;

export type ProdutoPatch = {
  nome: string;
  preco: number;
  custo: number;
  codigo_barras: string | null;
  estoque_minimo: number;
  ativo: boolean;
};

export async function salvarProduto(id: string, patch: ProdutoPatch, novoEstoque: number | null): Promise<void> {
  const emp = empresaId();
  const atual = await getProduto(id);
  // Igual ao cadastro do painel: o markup acompanha preço e custo.
  const markup = patch.custo > 0 ? arred2((patch.preco / patch.custo - 1) * 100) : atual.markup;
  const { error } = await supabase
    .from('produtos')
    .update({
      nome: patch.nome.trim(),
      preco: arred2(patch.preco),
      custo: arred2(patch.custo),
      markup,
      codigo_barras: patch.codigo_barras?.trim() || null,
      estoque_minimo: patch.estoque_minimo,
      ativo: patch.ativo ? 1 : 0,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('empresa_id', emp);
  if (error) throw error;

  const mudou = (a: number, b: number) => Math.abs(a - b) > 0.00005;
  if (mudou(atual.preco, patch.preco) || mudou(atual.custo, patch.custo) || mudou(atual.markup, markup)) {
    const { error: hErr } = await supabase.from('produto_preco_historico').insert({
      id: randomUUID(),
      empresa_id: emp,
      produto_id: id,
      preco_anterior: atual.preco,
      preco_novo: arred2(patch.preco),
      custo_anterior: atual.custo,
      custo_novo: arred2(patch.custo),
      markup_anterior: atual.markup,
      markup_novo: markup,
      origem: 'APP',
      usuario_id: usuarioId(),
      created_at: new Date().toISOString(),
    });
    if (hErr) console.warn('[produto] histórico de preço não registrado:', hErr.message);
  }

  if (novoEstoque != null && atual.controla_estoque) await ajustarEstoquePara(id, novoEstoque);
}

/** Saldo = soma dos movimentos (mesma regra do PDV); o ajuste grava a diferença como AJUSTE. */
async function saldoPorMovimentos(produtoId: string): Promise<number> {
  let acc = 0;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('estoque_movimentos')
      .select('tipo, quantidade')
      .eq('empresa_id', empresaId())
      .eq('produto_id', produtoId)
      .order('created_at')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const r of data ?? []) {
      const q = Number(r.quantidade);
      if (!Number.isFinite(q)) continue;
      if (r.tipo === 'ENTRADA' || r.tipo === 'DEVOLUCAO' || r.tipo === 'AJUSTE') acc += q;
      else if (r.tipo === 'SAIDA') acc -= q;
    }
    if (!data || data.length < PAGE) break;
  }
  return acc;
}

export async function ajustarEstoquePara(produtoId: string, novoSaldo: number): Promise<void> {
  const emp = empresaId();
  const delta = novoSaldo - (await saldoPorMovimentos(produtoId));
  if (Math.abs(delta) > 0.0005) {
    const { error } = await supabase.from('estoque_movimentos').insert({
      id: randomUUID(),
      empresa_id: emp,
      produto_id: produtoId,
      tipo: 'AJUSTE',
      quantidade: delta,
      usuario_id: usuarioId(),
      created_at: new Date().toISOString(),
    });
    if (error) throw error;
  }
  const { error: up } = await supabase.from('produtos').update({ estoque_atual: novoSaldo }).eq('id', produtoId).eq('empresa_id', emp);
  if (up) throw up;
}

/* ───────────────────────── Financeiro ───────────────────────── */

export type Conta = {
  id: string;
  tipo: 'pagar' | 'receber';
  descricao: string;
  detalhe: string | null;
  valor: number;
  vencimento: string;
  status: string;
  pago_em: string | null;
  forma: string | null;
  observacao: string | null;
};

function rowToContaPagar(r: Record<string, unknown>): Conta {
  return {
    id: String(r.id),
    tipo: 'pagar',
    descricao: String(r.descricao ?? ''),
    detalhe: nomeDoJoin(r.categorias_despesa),
    valor: Number(r.valor) || 0,
    vencimento: String(r.vencimento ?? '').slice(0, 10),
    status: String(r.status ?? 'PENDENTE'),
    pago_em: (r.pago_em as string | null) ?? null,
    forma: (r.forma_pagamento as string | null) ?? null,
    observacao: (r.observacao as string | null) ?? null,
  };
}

function rowToContaReceber(r: Record<string, unknown>): Conta {
  const venda = (Array.isArray(r.vendas) ? r.vendas[0] : r.vendas) as { numero?: number } | null;
  return {
    id: String(r.id),
    tipo: 'receber',
    descricao: nomeDoJoin(r.clientes) ?? 'Cliente',
    detalhe: venda?.numero ? `Venda #${venda.numero}` : null,
    valor: Number(r.valor) || 0,
    vencimento: String(r.vencimento ?? '').slice(0, 10),
    status: String(r.status ?? 'PENDENTE'),
    pago_em: (r.recebido_em as string | null) ?? null,
    forma: (r.forma_recebimento as string | null) ?? null,
    observacao: null,
  };
}

export type SituacaoConta = 'aberto' | 'quitadas';

export async function listContas(tipo: 'pagar' | 'receber', situacao: SituacaoConta): Promise<Conta[]> {
  const emp = empresaId();
  if (tipo === 'pagar') {
    let q = supabase.from('contas_pagar').select('*, categorias_despesa(nome)').eq('empresa_id', emp);
    q = situacao === 'aberto'
      ? q.eq('status', 'PENDENTE').order('vencimento', { ascending: true })
      : q.eq('status', 'PAGA').order('pago_em', { ascending: false });
    const { data, error } = await q.limit(situacao === 'aberto' ? 500 : 100);
    if (error) throw error;
    return (data ?? []).map((r) => rowToContaPagar(r as Record<string, unknown>));
  }
  let q = supabase.from('contas_receber').select('*, clientes(nome), vendas(numero)').eq('empresa_id', emp);
  q = situacao === 'aberto'
    ? q.eq('status', 'PENDENTE').order('vencimento', { ascending: true })
    : q.eq('status', 'RECEBIDA').order('recebido_em', { ascending: false });
  const { data, error } = await q.limit(situacao === 'aberto' ? 500 : 100);
  if (error) throw error;
  return (data ?? []).map((r) => rowToContaReceber(r as Record<string, unknown>));
}

export async function getConta(tipo: 'pagar' | 'receber', id: string): Promise<Conta> {
  const emp = empresaId();
  const { data, error } =
    tipo === 'pagar'
      ? await supabase.from('contas_pagar').select('*, categorias_despesa(nome)').eq('id', id).eq('empresa_id', emp).maybeSingle()
      : await supabase.from('contas_receber').select('*, clientes(nome), vendas(numero)').eq('id', id).eq('empresa_id', emp).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Conta não encontrada.');
  return tipo === 'pagar' ? rowToContaPagar(data as Record<string, unknown>) : rowToContaReceber(data as Record<string, unknown>);
}

/** Baixa de conta a pagar; "noCaixa" lança a saída (sangria) no caixa aberto, como no painel. */
export async function pagarConta(id: string, forma: string, noCaixa: boolean): Promise<void> {
  const emp = empresaId();
  const { data: conta, error: cErr } = await supabase.from('contas_pagar').select('*').eq('id', id).eq('empresa_id', emp).maybeSingle();
  if (cErr) throw cErr;
  if (!conta) throw new Error('Conta a pagar não encontrada.');
  if (conta.status !== 'PENDENTE') throw new Error('Esta conta já foi paga ou cancelada.');
  const valor = Number(conta.valor) || 0;
  if (valor <= 0) throw new Error('Ajuste o valor da conta no painel antes de pagar.');

  const now = new Date().toISOString();
  const updates: Record<string, unknown> = {
    status: 'PAGA',
    pago_em: now,
    forma_pagamento: forma.toUpperCase(),
    usuario_pagamento_id: usuarioId(),
    updated_at: now,
  };
  if (noCaixa) {
    const caixa = await getCaixaAberto();
    if (!caixa) throw new Error('Não há caixa aberto. Desmarque “Sair do caixa” ou abra o caixa no PDV.');
    const movimentoId = randomUUID();
    const { error: mErr } = await supabase.from('caixa_movimentos').insert({
      id: movimentoId,
      caixa_id: caixa.id,
      empresa_id: emp,
      usuario_id: usuarioId(),
      tipo: 'SANGRIA',
      valor,
      motivo: `Conta a pagar: ${String(conta.descricao ?? '')}`,
      created_at: now,
    });
    if (mErr) throw mErr;
    updates.pagamento_caixa_id = caixa.id;
    updates.caixa_movimento_id = movimentoId;
  }
  const { error } = await supabase.from('contas_pagar').update(updates).eq('id', id).eq('empresa_id', emp);
  if (error) throw error;
}

/** Recebimento só no caixa aberto (mesma exigência do painel). */
export async function receberConta(id: string, forma: string): Promise<void> {
  const emp = empresaId();
  const caixa = await getCaixaAberto();
  if (!caixa) throw new Error('O recebimento é feito no caixa aberto. Abra o caixa no PDV e tente de novo.');
  const { data: conta, error: cErr } = await supabase.from('contas_receber').select('id, status').eq('id', id).eq('empresa_id', emp).maybeSingle();
  if (cErr) throw cErr;
  if (!conta) throw new Error('Conta a receber não encontrada.');
  if (conta.status !== 'PENDENTE') throw new Error('Esta conta já foi recebida ou cancelada.');
  const { error } = await supabase
    .from('contas_receber')
    .update({
      status: 'RECEBIDA',
      recebido_em: new Date().toISOString(),
      recebimento_caixa_id: caixa.id,
      forma_recebimento: forma.toUpperCase(),
      usuario_recebimento_id: usuarioId(),
    })
    .eq('id', id)
    .eq('empresa_id', emp);
  if (error) throw error;
}
