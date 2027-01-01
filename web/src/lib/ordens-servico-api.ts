import { supabase, tokenSessaoAtual } from './supabase'
import { isProdutoImageFile, readProdutoImagemFile } from './produto-imagem'

/*
 * Ordens de serviço (tabelas os_* e ordens_servico, isoladas por empresa pelo token do painel).
 * Status, totais, estoque e pagamentos são calculados pelas funções do banco
 * (web/sql/supabase-ordens-servico.sql); aqui só chamamos.
 */

/** A etapa define o comportamento; o nome e a cor do status são livres por loja. */
export type OsEtapa = 'ABERTA' | 'ORCAMENTO' | 'EXECUCAO' | 'PRONTA' | 'ENTREGUE' | 'CANCELADA'
export type OsPrioridade = 'BAIXA' | 'NORMAL' | 'ALTA' | 'URGENTE'
export type OsStatus = { id: string; nome: string; cor: string; etapa: OsEtapa; ativo: boolean }
export type OsChecklistItem = { item: string; situacao: 'OK' | 'DEFEITO' | 'NAO_TESTADO' }
export type OsMomento = 'ENTRADA' | 'EXECUCAO' | 'SAIDA'

export type OsConfig = {
  empresa_id: string
  ativo: boolean
  proximo_numero: number
  status: OsStatus[]
  segmento: string
  rotulo_equipamento: string
  rotulo_serie: string
  tipos_equipamento: string[]
  checklist: string[]
  garantia_dias: number
  validade_orcamento_dias: number
  termos_entrada: string
  termos_garantia: string
  mensagens: Partial<Record<OsEtapa, string>>
  imprimir_fotos: boolean
  imprimir_duas_vias: boolean
}

export type OrdemServico = {
  id: string
  empresa_id: string
  numero: number
  token_publico: string
  status_id: string
  etapa: OsEtapa
  prioridade: OsPrioridade
  cliente_id: string | null
  cliente_nome: string
  cliente_telefone: string | null
  cliente_documento: string | null
  cliente_email: string | null
  cliente_endereco: string | null
  equipamento_tipo: string
  equipamento_marca: string | null
  equipamento_modelo: string | null
  equipamento_serie: string | null
  equipamento_cor: string | null
  equipamento_senha: string | null
  acessorios: string | null
  condicoes: string | null
  checklist: OsChecklistItem[]
  defeito_relatado: string
  laudo_tecnico: string | null
  observacoes: string | null
  observacoes_internas: string | null
  tecnico_id: string | null
  atendente_id: string | null
  previsao_entrega: string | null
  total_servicos: number
  total_pecas: number
  desconto: number
  total: number
  total_pago: number
  orcamento_status: 'NAO_ENVIADO' | 'PENDENTE' | 'APROVADO' | 'REPROVADO'
  orcamento_validade: string | null
  orcamento_respondido_em: string | null
  orcamento_respondido_por: string | null
  orcamento_valor_aprovado: number | null
  garantia_dias: number
  garantia_ate: string | null
  os_origem_id: string | null
  created_at: string
  concluida_em: string | null
  entregue_em: string | null
  cancelada_em: string | null
}

export type OsResumo = Pick<
  OrdemServico,
  | 'id' | 'numero' | 'status_id' | 'etapa' | 'prioridade' | 'cliente_nome' | 'cliente_telefone' | 'equipamento_tipo'
  | 'equipamento_marca' | 'equipamento_modelo' | 'equipamento_serie' | 'defeito_relatado' | 'tecnico_id'
  | 'previsao_entrega' | 'total' | 'total_pago' | 'orcamento_status' | 'os_origem_id' | 'created_at' | 'entregue_em'
>

export type OsItem = {
  id: string
  tipo: 'SERVICO' | 'PECA'
  produto_id: string | null
  descricao: string
  quantidade: number
  preco_unitario: number
  desconto: number
  custo_unitario: number
  total: number
}
export type OsPagamento = {
  id: string
  forma: string
  valor: number
  observacao: string | null
  usuario_nome: string | null
  created_at: string
  estornado_em: string | null
}
export type OsAnexo = {
  id: string
  momento: OsMomento
  tipo: 'FOTO' | 'VIDEO' | 'DOCUMENTO' | 'ASSINATURA'
  caminho: string
  nome: string
  legenda: string | null
  created_at: string
  /** Link temporário (bucket privado). */
  url: string | null
}
export type OsEvento = {
  id: number
  tipo: 'CRIACAO' | 'STATUS' | 'ORCAMENTO' | 'PAGAMENTO' | 'DADOS' | 'ANEXO' | 'NOTA'
  descricao: string
  cor: string | null
  publico: boolean
  usuario_nome: string | null
  created_at: string
}
export type OsServico = { id: string; nome: string; preco: number; ativo: boolean }
export type OsCompleta = {
  os: OrdemServico
  itens: OsItem[]
  pagamentos: OsPagamento[]
  anexos: OsAnexo[]
  historico: OsEvento[]
}

/** Campos do formulário de abertura/edição. */
export type OsFormulario = {
  prioridade: OsPrioridade
  cliente_id: string | null
  cliente_nome: string
  cliente_telefone: string
  cliente_documento: string
  cliente_email: string
  cliente_endereco: string
  equipamento_tipo: string
  equipamento_marca: string
  equipamento_modelo: string
  equipamento_serie: string
  equipamento_cor: string
  equipamento_senha: string
  acessorios: string
  condicoes: string
  checklist: OsChecklistItem[]
  defeito_relatado: string
  observacoes: string
  observacoes_internas: string
  tecnico_id: string | null
  previsao_entrega: string | null
  garantia_dias: number
}

export const ETAPAS: { id: OsEtapa; nome: string; ajuda: string }[] = [
  { id: 'ABERTA', nome: 'Aberta', ajuda: 'Recebida ou em análise' },
  { id: 'ORCAMENTO', nome: 'Orçamento', ajuda: 'Esperando o cliente aprovar' },
  { id: 'EXECUCAO', nome: 'Execução', ajuda: 'Serviço aprovado, em andamento' },
  { id: 'PRONTA', nome: 'Pronta', ajuda: 'Concluída: baixa as peças do estoque' },
  { id: 'ENTREGUE', nome: 'Entregue', ajuda: 'Encerrada: a garantia começa a contar' },
  { id: 'CANCELADA', nome: 'Cancelada', ajuda: 'Encerrada sem execução: devolve as peças' },
]
export const PRIORIDADES: Record<OsPrioridade, string> = { BAIXA: 'Baixa', NORMAL: 'Normal', ALTA: 'Alta', URGENTE: 'Urgente' }
export const MOMENTOS: Record<OsMomento, string> = { ENTRADA: 'Entrada', EXECUCAO: 'Execução', SAIDA: 'Saída' }
export const FORMAS_PAGAMENTO_OS = ['PIX', 'DINHEIRO', 'DEBITO', 'CREDITO', 'OUTROS'] as const

const BUCKET = 'os-anexos'
const MAX_ARQUIVO = 50 * 1024 * 1024
export const ANEXO_ACCEPT = 'image/*,.heic,.heif,application/pdf,video/mp4,video/quicktime,video/webm'

export class OsNaoInstaladaError extends Error {}

function exigirSessao() {
  if (!tokenSessaoAtual()) throw new Error('Para usar as ordens de serviço, saia e entre novamente no painel.')
}

function erroOs(error: { message?: string; code?: string }): Error {
  if (error.code === 'PGRST205' || error.code === 'PGRST202' || error.code === '42P01') {
    return new OsNaoInstaladaError(
      'O módulo ainda não foi instalado no banco (rode o SQL web/sql/supabase-ordens-servico.sql no Supabase).'
    )
  }
  return new Error(error.message || 'Falha ao acessar as ordens de serviço.')
}

async function rpc<T = void>(nome: string, args: Record<string, unknown>): Promise<T> {
  exigirSessao()
  const { data, error } = await supabase.rpc(nome, args)
  if (error) throw erroOs(error)
  return data as T
}

const NUMERICOS = [
  'total_servicos', 'total_pecas', 'desconto', 'total', 'total_pago', 'quantidade', 'preco_unitario', 'custo_unitario', 'valor', 'preco',
]
/** O Postgres devolve numeric como número ou texto, dependendo da casa decimal: normaliza. */
function numeros<T>(row: unknown): T {
  const r = { ...(row as Record<string, unknown>) }
  for (const k of NUMERICOS) if (k in r) r[k] = Number(r[k]) || 0
  return r as T
}

// ── Configuração ────────────────────────────────────────────────────────────

export async function buscarOsConfig(empresaId: string): Promise<OsConfig | null> {
  if (!tokenSessaoAtual()) return null
  const { data, error } = await supabase.from('os_config').select('*').eq('empresa_id', empresaId).maybeSingle()
  if (error) throw erroOs(error)
  return (data as OsConfig | null) ?? null
}

export async function salvarOsConfig(empresaId: string, patch: Partial<Omit<OsConfig, 'empresa_id'>>): Promise<OsConfig> {
  exigirSessao()
  const { data, error } = await supabase
    .from('os_config')
    .upsert({ ...patch, empresa_id: empresaId, updated_at: new Date().toISOString() }, { onConflict: 'empresa_id' })
    .select('*')
    .single()
  if (error) throw erroOs(error)
  return data as OsConfig
}

/** Status da OS; se foi removido da configuração, usa o primeiro da mesma etapa. */
export function statusDaOs(config: OsConfig | null, os: Pick<OrdemServico, 'status_id' | 'etapa'>): OsStatus {
  const lista = config?.status ?? []
  return (
    lista.find((s) => s.id === os.status_id) ??
    lista.find((s) => s.etapa === os.etapa) ?? { id: os.status_id, nome: os.status_id, cor: '#64748b', etapa: os.etapa, ativo: true }
  )
}

// ── Consultas ───────────────────────────────────────────────────────────────

const COLUNAS_RESUMO =
  'id, numero, status_id, etapa, prioridade, cliente_nome, cliente_telefone, equipamento_tipo, equipamento_marca, equipamento_modelo, equipamento_serie, defeito_relatado, tecnico_id, previsao_entrega, total, total_pago, orcamento_status, os_origem_id, created_at, entregue_em'

export async function listarOsEmAndamento(empresaId: string): Promise<OsResumo[]> {
  exigirSessao()
  const { data, error } = await supabase
    .from('ordens_servico')
    .select(COLUNAS_RESUMO)
    .eq('empresa_id', empresaId)
    .in('etapa', ['ABERTA', 'ORCAMENTO', 'EXECUCAO', 'PRONTA'])
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) throw erroOs(error)
  return (data ?? []).map((r) => numeros<OsResumo>(r))
}

export const OS_POR_PAGINA = 50

/** Encerradas (ou todas), buscadas no banco por número, cliente, telefone, equipamento ou série. */
export async function buscarOs(
  empresaId: string,
  filtro: { etapa?: OsEtapa; termo?: string; pagina?: number }
): Promise<{ itens: OsResumo[]; temMais: boolean }> {
  exigirSessao()
  let q = supabase.from('ordens_servico').select(COLUNAS_RESUMO).eq('empresa_id', empresaId)
  if (filtro.etapa) q = q.eq('etapa', filtro.etapa)
  const termo = (filtro.termo ?? '').trim().replace(/[%,()"\\*]/g, ' ').trim()
  if (termo) {
    const campos = ['cliente_nome', 'cliente_telefone', 'cliente_documento', 'equipamento_marca', 'equipamento_modelo', 'equipamento_serie']
      .map((c) => `${c}.ilike.%${termo}%`)
    if (/^\d{1,9}$/.test(termo)) campos.push(`numero.eq.${termo}`)
    q = q.or(campos.join(','))
  }
  const de = (filtro.pagina ?? 0) * OS_POR_PAGINA
  const { data, error } = await q.order('numero', { ascending: false }).range(de, de + OS_POR_PAGINA)
  if (error) throw erroOs(error)
  const linhas = (data ?? []).map((r) => numeros<OsResumo>(r))
  return { itens: linhas.slice(0, OS_POR_PAGINA), temMais: linhas.length > OS_POR_PAGINA }
}

/** Entregues desde o início do mês: quantidade e valor. */
export async function entreguesNoMes(empresaId: string): Promise<{ quantidade: number; total: number }> {
  exigirSessao()
  const agora = new Date()
  const inicio = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString()
  const { data, error } = await supabase
    .from('ordens_servico')
    .select('total')
    .eq('empresa_id', empresaId)
    .eq('etapa', 'ENTREGUE')
    .gte('entregue_em', inicio)
    .limit(1000)
  if (error) throw erroOs(error)
  return { quantidade: data?.length ?? 0, total: (data ?? []).reduce((s, r) => s + (Number(r.total) || 0), 0) }
}

export async function carregarOs(id: string): Promise<OsCompleta | null> {
  exigirSessao()
  const [os, itens, pagamentos, anexos, historico] = await Promise.all([
    supabase.from('ordens_servico').select('*').eq('id', id).maybeSingle(),
    supabase.from('os_itens').select('*').eq('os_id', id).order('created_at'),
    supabase.from('os_pagamentos').select('*').eq('os_id', id).order('created_at'),
    supabase.from('os_anexos').select('*').eq('os_id', id).order('created_at'),
    supabase.from('os_historico').select('*').eq('os_id', id).order('id', { ascending: false }).limit(300),
  ])
  for (const r of [os, itens, pagamentos, anexos, historico]) if (r.error) throw erroOs(r.error)
  if (!os.data) return null
  return {
    os: numeros<OrdemServico>(os.data),
    itens: (itens.data ?? []).map((r) => numeros<OsItem>(r)),
    pagamentos: (pagamentos.data ?? []).map((r) => numeros<OsPagamento>(r)),
    anexos: await assinarLinks((anexos.data ?? []) as OsAnexo[]),
    historico: (historico.data ?? []) as OsEvento[],
  }
}

/** Outras OS do mesmo cliente ou do mesmo equipamento (nº de série). */
export async function outrasOs(os: OrdemServico): Promise<OsResumo[]> {
  const filtros: string[] = []
  if (os.cliente_id) filtros.push(`cliente_id.eq.${os.cliente_id}`)
  const serie = os.equipamento_serie?.replace(/[%,()"\\*]/g, '').trim()
  if (serie) filtros.push(`equipamento_serie.eq."${serie}"`)
  if (filtros.length === 0) return []
  const { data, error } = await supabase
    .from('ordens_servico')
    .select(COLUNAS_RESUMO)
    .eq('empresa_id', os.empresa_id)
    .neq('id', os.id)
    .or(filtros.join(','))
    .order('numero', { ascending: false })
    .limit(10)
  if (error) throw erroOs(error)
  return (data ?? []).map((r) => numeros<OsResumo>(r))
}

// ── Alterações ──────────────────────────────────────────────────────────────

export const criarOs = (dados: OsFormulario & { os_origem_id?: string | null }) => rpc<string>('os_criar', { p: dados })

export async function atualizarOs(id: string, patch: Partial<OsFormulario> & { laudo_tecnico?: string | null; desconto?: number }): Promise<void> {
  exigirSessao()
  const limpo: Record<string, unknown> = {}
  const obrigatorios = ['cliente_nome', 'equipamento_tipo', 'defeito_relatado']
  for (const [k, v] of Object.entries(patch)) {
    limpo[k] = typeof v === 'string' ? v.trim() || (obrigatorios.includes(k) ? '' : null) : v
  }
  const { error } = await supabase.from('ordens_servico').update(limpo).eq('id', id)
  if (error) throw erroOs(error)
}

export const mudarStatusOs = (id: string, statusId: string, observacao?: string) =>
  rpc('os_mudar_status', { p_os: id, p_status_id: statusId, p_observacao: observacao || null })
export const reprovarOrcamentoOs = (id: string, motivo?: string) =>
  rpc('os_reprovar_orcamento', { p_os: id, p_motivo: motivo || null })
export const adicionarNotaOs = (id: string, texto: string, publico: boolean) =>
  rpc('os_adicionar_nota', { p_os: id, p_texto: texto, p_publico: publico })
export const registrarPagamentoOs = (id: string, forma: string, valor: number, observacao?: string) =>
  rpc<string>('os_registrar_pagamento', { p_os: id, p_forma: forma, p_valor: valor, p_observacao: observacao || null })
export const estornarPagamentoOs = (pagamentoId: string) => rpc('os_estornar_pagamento', { p_pagamento: pagamentoId })

export async function adicionarItemOs(
  os: Pick<OrdemServico, 'id' | 'empresa_id'>,
  item: Pick<OsItem, 'tipo' | 'produto_id' | 'descricao' | 'quantidade' | 'preco_unitario' | 'desconto'>
): Promise<void> {
  exigirSessao()
  const { error } = await supabase.from('os_itens').insert({ ...item, descricao: item.descricao.trim(), os_id: os.id, empresa_id: os.empresa_id })
  if (error) throw erroOs(error)
}
export async function atualizarItemOs(
  id: string,
  patch: Pick<OsItem, 'descricao' | 'quantidade' | 'preco_unitario' | 'desconto'>
): Promise<void> {
  exigirSessao()
  const { error } = await supabase.from('os_itens').update(patch).eq('id', id)
  if (error) throw erroOs(error)
}
export async function removerItemOs(id: string): Promise<void> {
  exigirSessao()
  const { error } = await supabase.from('os_itens').delete().eq('id', id)
  if (error) throw erroOs(error)
}

// ── Catálogo de serviços, produtos e clientes ───────────────────────────────

export async function listarServicosOs(empresaId: string): Promise<OsServico[]> {
  exigirSessao()
  const { data, error } = await supabase.from('os_servicos').select('id, nome, preco, ativo').eq('empresa_id', empresaId).order('nome').limit(1000)
  if (error) throw erroOs(error)
  return (data ?? []).map((r) => numeros<OsServico>(r))
}
export async function salvarServicoOs(empresaId: string, s: { id?: string; nome: string; preco: number }): Promise<void> {
  exigirSessao()
  const dados = { nome: s.nome.trim(), preco: s.preco }
  const { error } = s.id
    ? await supabase.from('os_servicos').update(dados).eq('id', s.id)
    : await supabase.from('os_servicos').insert({ ...dados, empresa_id: empresaId })
  if (error) throw erroOs(error)
}
export async function excluirServicoOs(id: string): Promise<void> {
  exigirSessao()
  const { error } = await supabase.from('os_servicos').delete().eq('id', id)
  if (error) throw erroOs(error)
}

export type ProdutoOs = { id: string; nome: string; preco: number; codigo_barras: string | null; estoque_atual: number; controla_estoque: number }
export async function buscarProdutosOs(empresaId: string, termo: string): Promise<ProdutoOs[]> {
  const t = termo.trim().replace(/[%,()"\\*]/g, ' ').trim()
  if (t.length < 2) return []
  const { data, error } = await supabase
    .from('produtos')
    .select('id, nome, preco, codigo_barras, estoque_atual, controla_estoque')
    .eq('empresa_id', empresaId)
    .eq('ativo', 1)
    .or(`nome.ilike.%${t}%,codigo_barras.ilike.%${t}%,sku.ilike.%${t}%`)
    .order('nome')
    .limit(12)
  if (error) throw new Error(error.message)
  return (data ?? []).map((p) => ({ ...numeros<ProdutoOs>(p), estoque_atual: Number(p.estoque_atual) || 0 }))
}

export type ClienteOs = { id: string; nome: string; telefone: string | null; cpf_cnpj: string | null; email: string | null; endereco: string }
export async function buscarClientesOs(empresaId: string, termo: string): Promise<ClienteOs[]> {
  const t = termo.trim().replace(/[%,()"\\*]/g, ' ').trim()
  if (t.length < 2) return []
  const { data, error } = await supabase
    .from('clientes')
    .select('id, nome, telefone, cpf_cnpj, email, endereco, endereco_logradouro, endereco_numero, endereco_bairro, endereco_municipio, endereco_uf')
    .eq('empresa_id', empresaId)
    .or(`nome.ilike.%${t}%,telefone.ilike.%${t}%,cpf_cnpj.ilike.%${t}%`)
    .order('nome')
    .limit(8)
  if (error) throw new Error(error.message)
  return (data ?? []).map((c) => ({
    id: String(c.id),
    nome: String(c.nome),
    telefone: c.telefone as string | null,
    cpf_cnpj: c.cpf_cnpj as string | null,
    email: c.email as string | null,
    endereco:
      [
        [c.endereco_logradouro, c.endereco_numero].filter(Boolean).join(', '),
        c.endereco_bairro,
        [c.endereco_municipio, c.endereco_uf].filter(Boolean).join('/'),
      ].filter(Boolean).join(' - ') || String(c.endereco ?? ''),
  }))
}

// ── Anexos ──────────────────────────────────────────────────────────────────

async function assinarLinks(anexos: OsAnexo[]): Promise<OsAnexo[]> {
  if (anexos.length === 0) return []
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(anexos.map((a) => a.caminho), 4 * 60 * 60)
  const porCaminho = new Map((data ?? []).map((d) => [d.path, d.signedUrl]))
  return anexos.map((a) => ({ ...a, url: porCaminho.get(a.caminho) || null }))
}

export async function enviarAnexoOs(
  os: Pick<OrdemServico, 'id' | 'empresa_id'>,
  arquivo: File,
  momento: OsMomento,
  assinatura = false
): Promise<void> {
  exigirSessao()
  let corpo: Blob = arquivo
  let tipo: OsAnexo['tipo']
  if (assinatura) {
    tipo = 'ASSINATURA'
  } else if (isProdutoImageFile(arquivo)) {
    // Converte HEIC e reduz a foto do celular antes de enviar.
    corpo = await (await fetch(await readProdutoImagemFile(arquivo))).blob()
    tipo = 'FOTO'
  } else if (arquivo.type === 'application/pdf') {
    tipo = 'DOCUMENTO'
  } else if (['video/mp4', 'video/quicktime', 'video/webm'].includes(arquivo.type)) {
    tipo = 'VIDEO'
  } else {
    throw new Error(`${arquivo.name}: formato não aceito. Envie foto, vídeo (MP4/MOV) ou PDF.`)
  }
  if (corpo.size > MAX_ARQUIVO) throw new Error(`${arquivo.name}: o limite é 50 MB por arquivo.`)
  const ext = { 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }[corpo.type] ?? 'jpg'
  const caminho = `${os.empresa_id}/${os.id}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, corpo, { contentType: corpo.type || 'image/jpeg', upsert: false })
  if (error) {
    throw new Error(/bucket|not found/i.test(error.message) ? 'O armazenamento de fotos não foi criado (rode o SQL do módulo no Supabase).' : `Não foi possível enviar ${arquivo.name}: ${error.message}`)
  }
  const { error: erroLinha } = await supabase.from('os_anexos').insert({
    empresa_id: os.empresa_id, os_id: os.id, momento, tipo, caminho, nome: arquivo.name.slice(0, 200), tamanho: corpo.size,
  })
  if (erroLinha) {
    await supabase.storage.from(BUCKET).remove([caminho])
    throw erroOs(erroLinha)
  }
}

export async function removerAnexoOs(anexo: Pick<OsAnexo, 'id' | 'caminho'>): Promise<void> {
  exigirSessao()
  const { error } = await supabase.from('os_anexos').delete().eq('id', anexo.id)
  if (error) throw erroOs(error)
  await supabase.storage.from(BUCKET).remove([anexo.caminho])
}

export async function salvarLegendaAnexo(id: string, legenda: string): Promise<void> {
  exigirSessao()
  const { error } = await supabase.from('os_anexos').update({ legenda: legenda.trim().slice(0, 200) || null }).eq('id', id)
  if (error) throw erroOs(error)
}

// ── Página do cliente (sem login) ───────────────────────────────────────────

export type OsPublica = {
  loja: { nome: string; logo: string | null; telefone: string | null; endereco: string | null }
  numero: number
  cliente: string
  etapa: OsEtapa
  status: { nome: string; cor: string } | null
  equipamento: string
  defeito_relatado: string
  laudo_tecnico: string | null
  created_at: string
  previsao_entrega: string | null
  entregue_em: string | null
  garantia_ate: string | null
  orcamento_status: OrdemServico['orcamento_status']
  orcamento_validade: string | null
  orcamento_expirado: boolean
  termos_garantia: string
  itens: { tipo: OsItem['tipo']; descricao: string; quantidade: number; total: number }[]
  desconto: number
  total: number
  total_pago: number
  historico: { descricao: string; cor: string | null; created_at: string }[]
}

export async function consultarOsPublica(token: string): Promise<OsPublica | null> {
  const { data, error } = await supabase.rpc('os_publica', { p_token: token })
  if (error) throw new Error('Não foi possível carregar agora. Tente novamente em instantes.')
  return (data as OsPublica | null) ?? null
}
export async function responderOrcamentoPublico(token: string, aprovado: boolean, nome: string, total: number, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('os_publica_responder', { p_token: token, p_aprovado: aprovado, p_nome: nome, p_total: total, p_motivo: motivo || null })
  if (error) throw new Error(error.message)
}
