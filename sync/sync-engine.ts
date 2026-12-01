import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { getDb } from '../backend/db'
import { getLastLocalUpdate, setLastLocalUpdate } from '../backend/sync-clock'
import { getCategoriaPathForSync } from '../backend/services/categorias.service'
import { getMarcaById } from '../backend/services/marcas.service'
import { getSaldo } from '../backend/services/estoque.service'
import { getPending, markSent, markError, incrementAttempts, markAllPendingAsSent, getPendingCount } from './outbox'
import {
  EMPRESAS_CONFIG_MIRROR_FIELD_KEYS,
  EMPRESAS_CONFIG_PULL_SQLITE_DEFAULTS,
  EMPRESAS_CONFIG_SQLITE_PULL_COLUMNS,
} from './empresas-config-mirror'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../electron/supabase-config.generated'
import { getConfig } from '../electron/config'
import { compareMirrorDigestSqlite } from './mirror-digest'
import { fetchMirrorTable } from './pull-fetch'

const MAX_SYNC_ATTEMPTS = 5

/** Ordem de entidades para respeitar FKs: categorias antes de produtos, etc. */
const ENTITY_SYNC_ORDER: Record<string, number> = {
  empresas: 0,
  empresas_config: 1,
  usuarios: 2,
  categorias: 1,
  marcas: 2,
  clientes: 2,
  fornecedores: 2,
  produtos: 3,
  estoque_movimentos: 4,
  caixas: 5,
  caixa_movimentos: 6,
  vendas: 7,
  venda_nfce: 8,
  venda_nfe: 8,
  contas_receber: 9
}

/** Tabela de eventos (audit log) */
export const SYNC_TABLE_NAME = 'pdv_sync_events'

export type SyncResult = {
  success: boolean
  sent: number
  errors: number
  message: string
}

function getSupabase(): SupabaseClient | null {
  const url = SUPABASE_URL ?? ''
  const key = SUPABASE_ANON_KEY ?? ''
  if (!url || !key) return null
  return createClient(url, key)
}

/** Converte payload para formato aceito pelo Supabase (snake_case, datas ISO) */
function toMirrorRow(payload: Record<string, unknown>): Record<string, unknown> {
  const row: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(payload)) {
    if (v === undefined) continue
    row[k] = v
  }
  return row
}

/** Retorna itens e pagamentos de uma venda do banco local (para espelho) */
function getVendaItensAndPagamentos(vendaId: string): {
  itens: Record<string, unknown>[]
  pagamentos: Record<string, unknown>[]
} {
  const db = getDb()
  if (!db) return { itens: [], pagamentos: [] }
  const itens = db.prepare(
    'SELECT id, empresa_id, venda_id, produto_id, descricao, preco_unitario, quantidade, desconto, total FROM venda_itens WHERE venda_id = ?'
  ).all(vendaId) as Record<string, unknown>[]
  const pagamentos = db.prepare(
    'SELECT id, empresa_id, venda_id, forma, valor FROM pagamentos WHERE venda_id = ?'
  ).all(vendaId) as Record<string, unknown>[]
  return { itens, pagamentos }
}

async function syncUsuariosSnapshot(supabase: SupabaseClient): Promise<number> {
  const db = getDb()
  if (!db) return 0
  const rows = db.prepare(
    'SELECT id, empresa_id, nome, login, email, senha_hash, role, modulos_json, created_at FROM usuarios'
  ).all() as Record<string, unknown>[]
  let synced = 0
  for (const row of rows) {
    let rowToUpsert: Record<string, unknown> = { ...row }
    for (let attempt = 0; attempt < 4; attempt++) {
      let { error } = await supabase.from('usuarios').upsert(rowToUpsert, { onConflict: 'id' })
      if (!error) break
      const msg = error.message ?? ''
      if (msg.includes('modulos_json') && 'modulos_json' in rowToUpsert) {
        const { modulos_json: _ignored, ...rest } = rowToUpsert
        rowToUpsert = rest
        continue
      }
      if (msg.includes('email') && 'email' in rowToUpsert) {
        const { email: _ignored, ...rest } = rowToUpsert
        rowToUpsert = rest
        continue
      }
      throw error
    }
    synced++
  }
  return synced
}

/**
 * Upsert de `empresas_config` tolerante a espelhos sem colunas (PostgREST / schema cache).
 * Remove dinamicamente a coluna citada no erro até encaixar no remoto.
 */
async function upsertEmpresasConfigMirror(
  supabase: SupabaseClient,
  configRow: Record<string, unknown>
): Promise<void> {
  let row: Record<string, unknown> = { ...configRow }
  for (let attempt = 0; attempt < 32; attempt++) {
    const { error } = await supabase.from('empresas_config').upsert(row, { onConflict: 'empresa_id' })
    if (!error) return
    const msg = error.message ?? ''
    const missingCol = msg.match(/Could not find the '([^']+)' column/)
    if (missingCol?.[1] && Object.prototype.hasOwnProperty.call(row, missingCol[1])) {
      const k = missingCol[1]
      if (k === 'csc_nfce' || k === 'csc_id_nfce') {
        console.warn(
          `[sync] O espelho Supabase não tem a coluna empresas_config.${k}. Rode docs/supabase-empresas-config.sql no SQL Editor para o CSC sincronizar na nuvem.`
        )
      }
      const { [k]: _, ...rest } = row
      row = rest
      continue
    }
    throw error
  }
  const { error: last } = await supabase.from('empresas_config').upsert(row, { onConflict: 'empresa_id' })
  if (last) throw last
}

/** Aplica um evento às tabelas espelho no Supabase */
async function applyToMirror(
  supabase: SupabaseClient,
  entity: string,
  operation: string,
  entityId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const table = entity
  const row = toMirrorRow(payload)

  if (operation === 'DELETE') {
    if (entity === 'categorias' || entity === 'marcas' || entity === 'estoque_movimentos') {
      const { error } = await supabase.from(table).delete().eq('id', entityId)
      if (error) throw error
      return
    }
    throw new Error(`DELETE não suportado para espelho: ${entity}`)
  }

  if (entity === 'empresas') {
    // Espelho `empresas`: id, nome, cnpj, codigo_acesso (login), created_at.
    // Eventos antigos podem conter campos de `empresas_config` (ex: cor_primaria), então filtramos.
    const empresaRow: Record<string, unknown> = {}
    if (row.id !== undefined) empresaRow.id = row.id
    if (row.nome !== undefined) empresaRow.nome = row.nome
    if (row.cnpj !== undefined) empresaRow.cnpj = row.cnpj
    if (row.codigo_acesso !== undefined) empresaRow.codigo_acesso = row.codigo_acesso
    if (row.created_at !== undefined) empresaRow.created_at = row.created_at

    const { error } = await supabase.from(table).upsert(empresaRow, { onConflict: 'id' })
    if (error) throw error
    return
  }

  if (entity === 'empresas_config') {
    const configRow: Record<string, unknown> = {}
    for (const k of EMPRESAS_CONFIG_MIRROR_FIELD_KEYS) {
      if (row[k] !== undefined) configRow[k] = row[k]
    }
    await upsertEmpresasConfigMirror(supabase, configRow)
    return
  }

  if (entity === 'categorias') {
    const { error } = await supabase.from(table).upsert(row, { onConflict: 'id' })
    if (error) throw error
    return
  }

  if (entity === 'marcas') {
    const { error } = await supabase.from(table).upsert(row, { onConflict: 'id' })
    if (error) throw error
    return
  }

  if (entity === 'usuarios') {
    let rowToUpsert: Record<string, unknown> = { ...row }
    for (let attempt = 0; attempt < 4; attempt++) {
      let { error } = await supabase.from(table).upsert(rowToUpsert, { onConflict: 'id' })
      if (!error) return
      const msg = error.message ?? ''
      if (msg.includes('modulos_json') && 'modulos_json' in rowToUpsert) {
        const { modulos_json: _ignored, ...rest } = rowToUpsert
        rowToUpsert = rest
        continue
      }
      if (msg.includes('email') && 'email' in rowToUpsert) {
        const { email: _ignored, ...rest } = rowToUpsert
        rowToUpsert = rest
        continue
      }
      throw error
    }
    return
  }

  if (entity === 'estoque_movimentos') {
    const { error } = await supabase.from(table).upsert(row, { onConflict: 'id' })
    if (error) throw error
    // Atualiza estoque_atual do produto no espelho com o saldo calculado localmente (incluindo este movimento)
    const empresaId = row.empresa_id as string
    const produtoId = row.produto_id as string
    const saldo = getSaldo(empresaId, produtoId)
    const { error: errProd } = await supabase.from('produtos').update({ estoque_atual: saldo }).eq('id', produtoId)
    if (errProd) throw errProd
    return
  }

  if (entity === 'produtos') {
    const empresaId = row.empresa_id as string
    const produtoId = entityId
    const saldo = getSaldo(empresaId, produtoId)
    const rowComEstoque = { ...row, estoque_atual: saldo }
    let { error } = await supabase.from(table).upsert(rowComEstoque, { onConflict: 'id' })
    // Se falhar por FK de categoria (categoria ainda não existe no Supabase), envia a categoria (e pais) primeiro e repete
    if (error?.message?.includes('produtos_categoria_id_fkey') && row.categoria_id != null) {
      const categoriaId = row.categoria_id as string
      const path = getCategoriaPathForSync(categoriaId)
      for (const cat of path) {
        const catRow = toMirrorRow(cat as unknown as Record<string, unknown>)
        const { error: errCat } = await supabase.from('categorias').upsert(catRow, { onConflict: 'id' })
        if (errCat) throw errCat
      }
      const retry = await supabase.from(table).upsert(rowComEstoque, { onConflict: 'id' })
      if (retry.error) throw retry.error
      return
    }
    if (error?.message?.includes('produtos_marca_id_fkey') && row.marca_id != null) {
      const marca = getMarcaById(row.marca_id as string)
      if (marca) {
        const marcaRow = toMirrorRow(marca as unknown as Record<string, unknown>)
        const { error: errM } = await supabase.from('marcas').upsert(marcaRow, { onConflict: 'id' })
        if (errM) throw errM
      }
      const retry = await supabase.from(table).upsert(rowComEstoque, { onConflict: 'id' })
      if (retry.error) throw retry.error
      return
    }
    if (error) throw error
    return
  }

  if (entity === 'vendas') {
    const { error: errVenda } = await supabase.from(table).upsert(row, { onConflict: 'id' })
    if (errVenda) throw errVenda
    if (operation === 'CREATE') {
      const { itens, pagamentos } = getVendaItensAndPagamentos(entityId)
      if (itens.length > 0) {
        const { error: errItens } = await supabase.from('venda_itens').upsert(itens.map(toMirrorRow), { onConflict: 'id' })
        if (errItens) throw errItens
      }
      if (pagamentos.length > 0) {
        const { error: errPag } = await supabase.from('pagamentos').upsert(pagamentos.map(toMirrorRow), { onConflict: 'id' })
        if (errPag) throw errPag
      }
    }
    return
  }

  if (entity === 'venda_nfce') {
    const mirrorRow = { ...row, xml_local_path: null }
    const { error } = await supabase.from('venda_nfce').upsert(mirrorRow, { onConflict: 'venda_id' })
    if (error) throw error
    return
  }

  if (entity === 'venda_nfe') {
    const mirrorRow = { ...row, xml_local_path: null }
    const { error } = await supabase.from('venda_nfe').upsert(mirrorRow, { onConflict: 'venda_id' })
    if (error) throw error
    return
  }

  if (entity === 'contas_receber') {
    const { error } = await supabase.from(table).upsert(row, { onConflict: 'id' })
    if (error) throw error
    return
  }

  if (entity === 'caixas') {
    const { error } = await supabase.from(table).upsert(row, { onConflict: 'id' })
    if (error) throw error
    return
  }

  if (entity === 'caixa_movimentos') {
    const { error } = await supabase.from(table).upsert(row, { onConflict: 'id' })
    if (error) throw error
    return
  }

  if (entity === 'clientes') {
    const { error } = await supabase.from(table).upsert(row, { onConflict: 'id' })
    if (error) throw error
    return
  }

  if (entity === 'fornecedores') {
    // Espelho legado no Supabase costuma ter só os 6 campos iniciais; campos extras são ignorados até migração remota.
    const mirrorKeys = [
      'id',
      'empresa_id',
      'razao_social',
      'cnpj',
      'contato',
      'observacoes',
      'created_at'
    ] as const
    const filtered: Record<string, unknown> = {}
    for (const k of mirrorKeys) {
      if (row[k] !== undefined) filtered[k] = row[k]
    }
    const { error } = await supabase.from(table).upsert(filtered, { onConflict: 'id' })
    if (error) throw error
    return
  }

  throw new Error(`Entidade não mapeada para espelho: ${entity}`)
}

export async function runSync(): Promise<SyncResult> {
  const supabase = getSupabase()
  if (!supabase) {
    return {
      success: false,
      sent: 0,
      errors: 0,
      message: 'Supabase não configurado. Defina SUPABASE_URL e SUPABASE_ANON_KEY.'
    }
  }

  let baseUsersSynced = 0
  try {
    baseUsersSynced = await syncUsuariosSnapshot(supabase)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { success: false, sent: 0, errors: 1, message: `Falha ao sincronizar usuarios: ${msg}` }
  }

  const pending = getPending(50)
  if (pending.length === 0) {
    return {
      success: true,
      sent: baseUsersSynced,
      errors: 0,
      message: baseUsersSynced > 0
        ? `${baseUsersSynced} usuario(s) sincronizado(s). Nada pendente no outbox.`
        : 'Nada pendente para sincronizar.'
    }
  }

  // Processar na ordem que respeita FKs (categorias antes de produtos)
  const sorted = [...pending].sort((a, b) => {
    const orderA = ENTITY_SYNC_ORDER[a.entity] ?? 99
    const orderB = ENTITY_SYNC_ORDER[b.entity] ?? 99
    return orderA !== orderB ? orderA - orderB : new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  })

  let sent = 0
  let errors = 0
  let lastError: unknown = null

  for (const entry of sorted) {
    try {
      const payload = (() => {
        try {
          return JSON.parse(entry.payload_json) as Record<string, unknown>
        } catch {
          return { raw: entry.payload_json }
        }
      })()

      // 1) Aplicar nas tabelas espelho (empresas, categorias, produtos, estoque_movimentos, vendas, venda_itens, pagamentos)
      await applyToMirror(supabase, entry.entity, entry.operation, entry.entity_id, payload)

      // 2) Manter log de eventos (audit)
      const { error: logError } = await supabase.from(SYNC_TABLE_NAME).insert({
        source_id: entry.id,
        entity: entry.entity,
        entity_id: entry.entity_id,
        operation: entry.operation,
        payload_json: payload,
        created_at: entry.created_at
      })
      if (logError) throw logError

      markSent(entry.id)
      sent++
    } catch (err) {
      const attempts = (entry.attempts ?? 0) + 1
      if (attempts >= MAX_SYNC_ATTEMPTS) {
      markError(entry.id)
      } else {
        incrementAttempts(entry.id)
      }
      errors++
      lastError = err
    }
  }

  const getErrorMessage = (err: unknown): string => {
    if (err == null) return 'Erro desconhecido'
    if (err instanceof Error) return err.message || 'Erro desconhecido'
    if (typeof err === 'object' && err !== null) {
      const o = err as Record<string, unknown>
      if (typeof o.message === 'string' && o.message.trim()) return o.message.trim()
      if (typeof o.details === 'string' && o.details.trim()) return o.details.trim()
      if (typeof o.hint === 'string' && o.hint.trim()) return o.hint.trim()
      if (o.error != null) return getErrorMessage(o.error)
      try {
        const str = JSON.stringify(err)
        if (str && str !== '{}') return str
      } catch {
        // ignore
      }
    }
    const fallback = String(err)
    if (fallback === '[object Object]') return 'Erro desconhecido'
    return fallback
  }
  const errText = errors > 0 && lastError ? getErrorMessage(lastError) : ''
  const errorDetail = errText ? ` Erro mais recente: ${errText}` : ''
  const totalSent = sent + baseUsersSynced

  let message: string
  if (errors === 0) {
    message = `${totalSent} registro(s) sincronizado(s).`
  } else {
    message = `${totalSent} enviado(s), ${errors} erro(s). Verifique a conexão e as tabelas no Supabase.${errorDetail}`
  }
  // Nunca exibir [object Object] na UI (objeto de erro não stringificado)
  if (message.includes('[object Object]')) {
    message = message.replace(/\[object Object\]/g, 'Erro desconhecido')
  }

  if (errors === 0 && sent > 0) {
    const localTs = getLastLocalUpdate() ?? new Date().toISOString()
    await supabase.from('pdv_sync_clock').upsert({ id: 1, last_update: localTs }, { onConflict: 'id' })
  }

  return {
    success: errors === 0,
    sent: totalSent,
    errors,
    message
  }
}

const SYNC_CLOCK_TABLE = 'pdv_sync_clock'

/** Retorna o timestamp da última atualização no Supabase (ISO) ou null. */
export async function getRemoteLastUpdate(): Promise<string | null> {
  const supabase = getSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.from(SYNC_CLOCK_TABLE).select('last_update').eq('id', 1).maybeSingle()
  if (error || !data?.last_update) return null
  const v = data.last_update
  return typeof v === 'string' ? v : (v && (v as { toISOString?: () => string }).toISOString?.()) ?? null
}

/** Ordem das tabelas para pull (respeitando FKs). Colunas locais conhecidas para INSERT. */
const PULL_TABLES: { table: string; columns: string[] }[] = [
  { table: 'empresas', columns: ['id', 'nome', 'cnpj', 'codigo_acesso', 'created_at'] },
  { table: 'usuarios', columns: ['id', 'empresa_id', 'nome', 'login', 'email', 'senha_hash', 'role', 'modulos_json', 'created_at'] },
  { table: 'empresas_config', columns: [...EMPRESAS_CONFIG_SQLITE_PULL_COLUMNS] },
  { table: 'categorias', columns: ['id', 'empresa_id', 'nome', 'parent_id', 'nivel', 'ordem', 'ativo', 'created_at'] },
  { table: 'marcas', columns: ['id', 'empresa_id', 'nome', 'ativo', 'created_at', 'updated_at'] },
  {
    table: 'produtos',
    columns: [
      'id', 'empresa_id', 'codigo', 'nome', 'sku', 'codigo_barras', 'fornecedor_id', 'categoria_id', 'marca_id', 'descricao',
      'imagem', 'custo', 'markup', 'preco', 'unidade', 'controla_estoque', 'estoque_minimo', 'estoque_atual', 'ativo', 'ncm', 'cfop',
      'cashback_ativo', 'cashback_percentual', 'permitir_resgate_cashback_no_produto', 'cashback_observacao',
      'peso_kg', 'altura_cm', 'largura_cm', 'comprimento_cm',
      'produto_pai_id', 'variacao_eixos_json', 'variacao_valores_json', 'variacao_chave',
      'created_at', 'updated_at'
    ]
  },
  {
    table: 'clientes',
    columns: ['id', 'empresa_id', 'nome', 'cpf_cnpj', 'telefone', 'email', 'endereco', 'observacoes', 'limite_credito', 'created_at'],
  },
  {
    table: 'fornecedores',
    columns: [
      'id',
      'empresa_id',
      'razao_social',
      'cnpj',
      'contato',
      'observacoes',
      'created_at',
      'tipo_cadastro',
      'nome_fantasia',
      'nome_responsavel',
      'inscricao_estadual',
      'inscricao_municipal',
      'indicador_contribuinte',
      'ativo',
      'fornecedor_principal',
      'categoria_fornecedor',
      'updated_at',
      'created_by',
      'updated_by',
      'telefone_principal',
      'telefone_secundario',
      'celular_whatsapp',
      'email_principal',
      'email_financeiro',
      'site',
      'nome_contato_comercial',
      'nome_contato_financeiro',
      'endereco_cep',
      'endereco_logradouro',
      'endereco_numero',
      'endereco_complemento',
      'endereco_bairro',
      'endereco_cidade',
      'endereco_estado',
      'endereco_pais',
      'endereco_referencia',
      'prazo_medio_pagamento',
      'condicao_pagamento_padrao',
      'limite_credito',
      'vendedor_representante',
      'segmento_fornecedor',
      'origem_fornecedor',
      'observacoes_comerciais',
      'produtos_servicos_fornecidos',
      'banco',
      'agencia',
      'conta',
      'tipo_conta',
      'chave_pix',
      'favorecido',
      'documento_favorecido',
      'regime_tributario',
      'retencoes_aplicaveis',
      'observacoes_fiscais',
      'tipo_operacao_comum',
      'natureza_fornecimento',
      'observacoes_internas',
      'tags',
      'bloqueio_compras',
      'motivo_bloqueio',
      'avaliacao_interna',
      'prazo_medio_entrega',
      'score_classificacao'
    ]
  },
  { table: 'estoque_movimentos', columns: ['id', 'empresa_id', 'produto_id', 'tipo', 'quantidade', 'custo_unitario', 'referencia_tipo', 'referencia_id', 'usuario_id', 'created_at'] },
  { table: 'caixas', columns: ['id', 'empresa_id', 'usuario_id', 'status', 'valor_inicial', 'aberto_em', 'fechado_em'] },
  { table: 'caixa_movimentos', columns: ['id', 'empresa_id', 'caixa_id', 'tipo', 'valor', 'motivo', 'usuario_id', 'created_at'] },
  {
    table: 'vendas',
    columns: [
      'id',
      'empresa_id',
      'caixa_id',
      'usuario_id',
      'cliente_id',
      'numero',
      'status',
      'subtotal',
      'desconto_total',
      'total',
      'troco',
      'venda_a_prazo',
      'data_vencimento',
      'created_at',
    ],
  },
  { table: 'venda_itens', columns: ['id', 'empresa_id', 'venda_id', 'produto_id', 'descricao', 'preco_unitario', 'quantidade', 'desconto', 'total'] },
  { table: 'pagamentos', columns: ['id', 'empresa_id', 'venda_id', 'forma', 'valor'] },
  {
    table: 'contas_receber',
    columns: [
      'id',
      'empresa_id',
      'venda_id',
      'cliente_id',
      'valor',
      'vencimento',
      'status',
      'recebido_em',
      'recebimento_caixa_id',
      'forma_recebimento',
      'usuario_recebimento_id',
      'created_at',
    ],
  },
  {
    table: 'venda_nfce',
    columns: [
      'venda_id',
      'numero_nfce',
      'status',
      'chave',
      'protocolo',
      'mensagem_sefaz',
      'xml_local_path',
      'xml_supabase_path',
      'created_at',
      'updated_at',
    ],
  },
  {
    table: 'venda_nfe',
    columns: [
      'venda_id',
      'modelo',
      'serie',
      'numero_nfe',
      'status',
      'chave',
      'protocolo',
      'mensagem_sefaz',
      'xml_local_path',
      'xml_supabase_path',
      'created_at',
      'updated_at',
    ],
  },
]

/**
 * Espelho fiscal: não usar replace total (DELETE + INSERT) como nas outras tabelas.
 * Se o Supabase ainda estiver vazio ou atrasado, um pull apagaria todo o SQLite local.
 * Aqui só fazemos upsert das linhas remotas; linhas só locais permanecem.
 */
const PULL_FISCAL_MERGE_TABLES = new Set(['venda_nfce', 'venda_nfe'])

/**
 * Evita que um pull com espelho atrasado sobrescreva NFC-e/NF-e já AUTORIZADA no SQLite.
 * (Ex.: reemitiu local, a nuvem ainda tinha REJEITADA até o push.)
 */
function shouldSkipStaleFiscalMirrorPull(
  db: NonNullable<ReturnType<typeof getDb>>,
  table: string,
  vendaId: string,
  remoteStatusRaw: unknown
): boolean {
  if (table !== 'venda_nfce' && table !== 'venda_nfe') return false
  const remote = remoteStatusRaw != null ? String(remoteStatusRaw).trim().toUpperCase() : ''
  const local = db.prepare(`SELECT status FROM ${table} WHERE venda_id = ?`).get(vendaId) as
    | { status: string }
    | undefined
  const ls = local?.status != null ? String(local.status).trim().toUpperCase() : ''
  if (ls !== 'AUTORIZADA') return false
  if (remote === 'AUTORIZADA' || remote === 'CANCELADA') return false
  return true
}

/** Tabelas que são substituídas no pull (sem empresas/usuarios — estes são aplicados por upsert antes das demais). */
const PULL_TABLES_REPLACE = PULL_TABLES.filter(
  (t) => t.table !== 'empresas' && t.table !== 'usuarios' && !PULL_FISCAL_MERGE_TABLES.has(t.table)
)
/** Ordem inversa (filhos primeiro) para limpar antes do pull. */
const PULL_TABLES_REPLACE_REVERSE = [...PULL_TABLES_REPLACE].reverse()

const PULL_EMPRESAS_DEF = PULL_TABLES.find((t) => t.table === 'empresas')!
const PULL_USUARIOS_DEF = PULL_TABLES.find((t) => t.table === 'usuarios')!

function upsertEmpresasUsuariosFromMirror(
  db: NonNullable<ReturnType<typeof getDb>>,
  rowsByTable: Record<string, Record<string, unknown>[]>
): void {
  for (const { table, columns } of [PULL_EMPRESAS_DEF, PULL_USUARIOS_DEF]) {
    const list = rowsByTable[table] ?? []
    if (list.length === 0) continue
    const placeholders = columns.map(() => '?').join(', ')
    const sql = `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`
    const stmt = db.prepare(sql)
    for (const row of list) {
      const values = columns.map((col) => toSqliteValue(row[col]))
      stmt.run(...values)
    }
  }
}

/** Snapshot CSC antes do pull: espelho sem colunas ou com NULL não pode apagar token local. */
function snapshotEmpresasConfigCsc(db: NonNullable<ReturnType<typeof getDb>>): Map<
  string,
  { csc_nfce: string | null; csc_id_nfce: string | null }
> {
  const m = new Map<string, { csc_nfce: string | null; csc_id_nfce: string | null }>()
  const rows = db
    .prepare('SELECT empresa_id, csc_nfce, csc_id_nfce FROM empresas_config')
    .all() as { empresa_id: string; csc_nfce: string | null; csc_id_nfce: string | null }[]
  for (const r of rows) {
    m.set(r.empresa_id, { csc_nfce: r.csc_nfce ?? null, csc_id_nfce: r.csc_id_nfce ?? null })
  }
  return m
}

function mergePulledEmpresasConfigCsc(
  empresaId: string,
  columns: string[],
  values: unknown[],
  backup: Map<string, { csc_nfce: string | null; csc_id_nfce: string | null }>
): void {
  const idxCsc = columns.indexOf('csc_nfce')
  const idxId = columns.indexOf('csc_id_nfce')
  if (idxCsc < 0 && idxId < 0) return
  const str = (x: unknown) => (x != null && String(x).trim() !== '' ? String(x) : null)
  const remoteCsc = idxCsc >= 0 ? str(values[idxCsc]) : null
  const remoteId = idxId >= 0 ? str(values[idxId]) : null
  const prev = backup.get(empresaId)
  if (idxCsc >= 0 && !remoteCsc && prev?.csc_nfce?.trim()) {
    values[idxCsc] = prev.csc_nfce
  }
  if (idxId >= 0 && !remoteId && prev?.csc_id_nfce?.trim()) {
    values[idxId] = prev.csc_id_nfce
  }
}

function toSqliteValue(val: unknown): string | number | null {
  if (val == null) return null
  if (typeof val === 'string') return val
  if (typeof val === 'number' && !Number.isNaN(val)) return val
  if (typeof val === 'boolean') return val ? 1 : 0
  if (val instanceof Date) return val.toISOString()
  if (typeof val === 'object' && typeof (val as { toISOString?: () => string }).toISOString === 'function') {
    return (val as { toISOString: () => string }).toISOString()
  }
  return String(val)
}

/** Mapeia linha do espelho para valores SQLite (defaults quando o remoto não tem coluna). */
function sqliteValuesForPullRow(table: string, columns: string[], row: Record<string, unknown>): unknown[] {
  if (table === 'empresas_config') {
    return columns.map((col) => {
      const v = row[col]
      if (v !== undefined && v !== null) return toSqliteValue(v)
      if (col === 'updated_at') return toSqliteValue(new Date().toISOString())
      const d = EMPRESAS_CONFIG_PULL_SQLITE_DEFAULTS[col as keyof typeof EMPRESAS_CONFIG_PULL_SQLITE_DEFAULTS]
      if (d !== undefined) return d
      return null
    })
  }
  return columns.map((col) => {
    if ((table === 'venda_nfce' || table === 'venda_nfe') && col === 'xml_local_path') {
      return null
    }
    const v = row[col]
    if (v !== undefined && v !== null) return toSqliteValue(v)
    if (table === 'vendas' && col === 'venda_a_prazo') return 0
    return null
  })
}

export type PullFromSupabaseResult = { success: boolean; message: string }

let pullFromSupabaseImpl: () => Promise<PullFromSupabaseResult> = () => pullFromSupabaseIntoSqlite()

/**
 * Electron define: com servidor da loja, pull vai ao Postgres (`POST /sync/pull-from-supabase`);
 * sem servidor, copia para o SQLite local.
 */
export function setPullFromSupabaseImplementation(fn: () => Promise<PullFromSupabaseResult>): void {
  pullFromSupabaseImpl = fn
}

/** Copia o espelho Supabase para o banco que o app está usando (Postgres remoto ou SQLite). */
export async function pullFromSupabase(): Promise<PullFromSupabaseResult> {
  return pullFromSupabaseImpl()
}

/**
 * Copia dados do Supabase para o SQLite local (pull).
 * A maioria das tabelas: DELETE all + INSERT (espelho completo).
 * venda_nfce / venda_nfe: só INSERT OR REPLACE das linhas remotas (nunca apaga notas só locais).
 */
export async function pullFromSupabaseIntoSqlite(): Promise<PullFromSupabaseResult> {
  const supabase = getSupabase()
  const db = getDb()
  if (!supabase) return { success: false, message: 'Supabase não configurado.' }
  if (!db) return { success: false, message: 'Banco local não inicializado.' }

  try {
    const rowsByTable: Record<string, Record<string, unknown>[]> = {}
    for (const { table, columns } of PULL_TABLES) {
      rowsByTable[table] = await fetchMirrorTable(supabase, table, columns)
    }
    const cscBackup = snapshotEmpresasConfigCsc(db)
    db.exec('PRAGMA foreign_keys = OFF')
    try {
      db.transaction(() => {
        for (const { table } of PULL_TABLES_REPLACE_REVERSE) {
          db.prepare(`DELETE FROM ${table}`).run()
        }
        // Empresas e usuários vêm do espelho Supabase (mesmos ids / senha_hash) para o login local enxergar as lojas.
        upsertEmpresasUsuariosFromMirror(db, rowsByTable)
        for (const { table, columns } of PULL_TABLES_REPLACE) {
          const list = rowsByTable[table] ?? []
          if (list.length === 0) continue
          const placeholders = columns.map(() => '?').join(', ')
          const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`
          const stmt = db.prepare(sql)
          for (const row of list) {
            const values = sqliteValuesForPullRow(table, columns, row as Record<string, unknown>)
            if (table === 'empresas_config') {
              const eid = row.empresa_id != null ? String(row.empresa_id) : ''
              if (eid) mergePulledEmpresasConfigCsc(eid, columns, values, cscBackup)
            }
            stmt.run(...values)
          }
        }
        for (const table of PULL_FISCAL_MERGE_TABLES) {
          const def = PULL_TABLES.find((t) => t.table === table)
          if (!def) continue
          const { columns } = def
          const list = rowsByTable[table] ?? []
          if (list.length === 0) continue
          const placeholders = columns.map(() => '?').join(', ')
          const sql = `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`
          const stmt = db.prepare(sql)
          for (const row of list) {
            const vendaId = row.venda_id != null ? String(row.venda_id) : ''
            if (vendaId && shouldSkipStaleFiscalMirrorPull(db, table, vendaId, row.status)) {
              continue
            }
            const values = sqliteValuesForPullRow(table, columns, row as Record<string, unknown>)
            stmt.run(...values)
          }
        }
      })()
    } finally {
      db.exec('PRAGMA foreign_keys = ON')
    }
    markAllPendingAsSent()
    return { success: true, message: 'Dados do Supabase copiados para o banco local.' }
  } catch (err) {
    db.exec('PRAGMA foreign_keys = ON')
    const msg = err instanceof Error ? err.message : String(err)
    return { success: false, message: msg }
  }
}

/**
 * Força pull do Supabase (ignora comparação de relógio).
 * Use quando alterar dados no painel web e quiser que o app atualize,
 * ou para funcionar mesmo sem o trigger no pdv_sync_clock.
 */
export async function forcePullFromSupabase(): Promise<{ success: boolean; message: string }> {
  const result = await pullFromSupabase()
  if (!result.success) return result
  const remoteTs = await getRemoteLastUpdate()
  setLastLocalUpdate(remoteTs ?? new Date().toISOString())
  return result
}

export type MirrorReconcileLocalResult = {
  reconciled: boolean
  hadMismatch: boolean
  details: string[]
  message: string
}

/**
 * Modo SQLite local (sem URL do servidor da loja): compara digest de cadastros com o Supabase.
 * Se divergir, push (outbox) + pull do espelho. Com servidor remoto, o reconcile corre no store-server.
 */
export async function reconcileMirrorIfDigestMismatch(
  onDataUpdated?: () => void
): Promise<MirrorReconcileLocalResult> {
  const supabase = getSupabase()
  const db = getDb()
  if (!supabase || !db) {
    return { reconciled: false, hadMismatch: false, details: [], message: 'Supabase ou banco local indisponível.' }
  }
  if (getConfig()?.serverUrl?.trim()) {
    return { reconciled: false, hadMismatch: false, details: [], message: 'Modo servidor remoto: reconciliação no PC servidor.' }
  }

  const { mismatch, details } = await compareMirrorDigestSqlite(db, supabase)
  if (!mismatch) {
    return { reconciled: false, hadMismatch: false, details: [], message: 'Cadastros espelho alinhados (digest).' }
  }

  console.warn('[sync] Digest local ≠ Supabase:', details.slice(0, 5).join(' | '))

  await runSync()
  const pull = await pullFromSupabase()
  if (pull.success) {
    const remoteTs = await getRemoteLastUpdate()
    setLastLocalUpdate(remoteTs ?? new Date().toISOString())
    onDataUpdated?.()
  }

  return {
    reconciled: pull.success,
    hadMismatch: true,
    details,
    message: pull.success ? 'Reconciliado (push + pull).' : `Pull falhou: ${pull.message}`,
  }
}

export type CompareAndSyncResult = {
  success: boolean
  action: 'none' | 'pull' | 'push'
  message: string
}

/**
 * Compara relógios local e remoto; se Supabase estiver mais atualizado faz pull;
 * se o local estiver mais atualizado (ou igual com pendentes) faz push.
 */
export async function compareAndSync(): Promise<CompareAndSyncResult> {
  const supabase = getSupabase()
  if (!supabase) {
    return { success: false, action: 'none', message: 'Supabase não configurado.' }
  }

  const localTs = getLastLocalUpdate()
  const remoteTs = await getRemoteLastUpdate()

  const pending = getPending(1)
  const hasPending = pending.length > 0

  const localTime = localTs ? new Date(localTs).getTime() : 0
  const remoteTime = remoteTs ? new Date(remoteTs).getTime() : 0

  if (remoteTs != null && remoteTime > localTime) {
    const pullResult = await pullFromSupabase()
    if (!pullResult.success) return { success: false, action: 'pull', message: pullResult.message }
    setLastLocalUpdate(remoteTs)
    return { success: true, action: 'pull', message: 'Banco local atualizado com os dados do Supabase.' }
  }

  if (localTime > remoteTime || hasPending) {
    if (hasPending) {
      const result = await runSync()
      if (!result.success) return { success: false, action: 'push', message: result.message }
      return { success: true, action: 'push', message: result.message }
    }
    // Local mais atual, sem pendentes: só atualizar relógio remoto
    const localNow = getLastLocalUpdate() ?? new Date().toISOString()
    const { error } = await supabase.from(SYNC_CLOCK_TABLE).upsert({ id: 1, last_update: localNow }, { onConflict: 'id' })
    if (error) return { success: false, action: 'push', message: error.message }
    return { success: true, action: 'push', message: 'Relógio remoto atualizado.' }
  }

  return { success: true, action: 'none', message: 'Já sincronizado. Nada a fazer.' }
}

let realtimeChannel: ReturnType<SupabaseClient['channel']> | null = null
let pollIntervalId: ReturnType<typeof setInterval> | null = null
let forcePullIntervalId: ReturnType<typeof setInterval> | null = null
let digestIntervalId: ReturnType<typeof setInterval> | null = null

const POLL_INTERVAL_MS = 15_000
/**
 * Rede de segurança: pull completo mesmo sem mudança no relógio.
 * Era a cada 20s (baixava todo o espelho e recarregava a tela sem parar). As mudanças já chegam
 * pelo relógio (Realtime + polling de 15s) e pela comparação de digest (60s).
 */
const FORCE_PULL_INTERVAL_MS = 15 * 60_000
const DIGEST_INTERVAL_MS = 60_000
const INITIAL_POLL_DELAY_MS = 3_000

function parseRemoteTs(value: unknown): string | null {
  if (value == null) return null
  if (typeof value === 'string') return value
  if (typeof value === 'object' && typeof (value as { toISOString?: () => string }).toISOString === 'function') {
    return (value as { toISOString: () => string }).toISOString()
  }
  return null
}

async function checkRemoteAndPullIfNewer(onDataUpdated: () => void): Promise<void> {
  const remoteTs = await getRemoteLastUpdate()
  if (!remoteTs) return
  const localTs = getLastLocalUpdate()
  const remoteTime = new Date(remoteTs).getTime()
  const localTime = localTs ? new Date(localTs).getTime() : 0
  if (remoteTime <= localTime) return
  const result = await pullFromSupabase()
  if (result.success) {
    setLastLocalUpdate(remoteTs)
    onDataUpdated()
  }
}

/**
 * Inscreve-se em alterações do relógio no Supabase (Realtime) e inicia polling de fallback.
 * Assim, alterações manuais no painel web são detectadas mesmo se o Realtime falhar ou não estiver configurado.
 */
export function startRealtimeSync(onDataUpdated: () => void): void {
  const supabase = getSupabase()
  if (!supabase) return
  if (realtimeChannel) return

  realtimeChannel = supabase
    .channel('pdv_sync_clock_changes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: SYNC_CLOCK_TABLE },
      async (payload: { eventType: string; new?: Record<string, unknown>; old?: Record<string, unknown> }) => {
        const newRow = payload.new
        const remoteTs = parseRemoteTs(newRow?.last_update)
        if (!remoteTs) return
        const localTs = getLastLocalUpdate()
        const remoteTime = new Date(remoteTs).getTime()
        const localTime = localTs ? new Date(localTs).getTime() : 0
        if (remoteTime <= localTime) return
        const result = await pullFromSupabase()
        if (result.success) {
          setLastLocalUpdate(remoteTs)
          onDataUpdated()
        }
      }
    )
    .subscribe()

  setTimeout(() => checkRemoteAndPullIfNewer(onDataUpdated).catch(() => {}), INITIAL_POLL_DELAY_MS)
  pollIntervalId = setInterval(() => {
    checkRemoteAndPullIfNewer(onDataUpdated).catch(() => {})
  }, POLL_INTERVAL_MS)

  setTimeout(() => {
    if (getPendingCount() === 0) {
      forcePullFromSupabase().then((r) => r.success && onDataUpdated())
    }
  }, 10_000)

  forcePullIntervalId = setInterval(async () => {
    if (getPendingCount() > 0) return
    const result = await forcePullFromSupabase()
    if (result.success) onDataUpdated()
  }, FORCE_PULL_INTERVAL_MS)

  digestIntervalId = setInterval(() => {
    if (getConfig()?.serverUrl?.trim()) return
    reconcileMirrorIfDigestMismatch(onDataUpdated).catch(() => {})
  }, DIGEST_INTERVAL_MS)
}

export function stopRealtimeSync(): void {
  if (digestIntervalId) {
    clearInterval(digestIntervalId)
    digestIntervalId = null
  }
  if (forcePullIntervalId) {
    clearInterval(forcePullIntervalId)
    forcePullIntervalId = null
  }
  if (pollIntervalId) {
    clearInterval(pollIntervalId)
    pollIntervalId = null
  }
  if (realtimeChannel) {
    realtimeChannel.unsubscribe()
    realtimeChannel = null
  }
}
