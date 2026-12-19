/**
 * Escrita: clientes e contas a receber (avulsas, sem venda).
 * Clientes seguem o cadastro do painel (web/src/pages/Clientes.tsx); a conta a receber entra como
 * PENDENTE e é recebida no painel, no caixa, como qualquer outra.
 */
import { randomUUID } from 'node:crypto'
import { ApiErro, addDias, arred, data, db, hojeIso, texto, todas, umDaEmpresa, type Linha, type Params } from './base'
import { documento } from './cadastros'
import type { ParamDef } from './recursos'

const s = (descricao: string, extra: Partial<ParamDef> = {}): ParamDef => ({ tipo: 'string', descricao, ...extra })
const IDEMPOTENCIA = { chave_idempotencia: s('Valor único do pedido; repetir com o mesmo valor não executa de novo.') }

const semAcento = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLocaleLowerCase('pt-BR')
const digitos = (v: unknown) => String(v ?? '').replace(/\D/g, '')
const invalido = (msg: string) => new ApiErro(400, 'parametro_invalido', msg)

/** Número positivo; aceita vírgula decimal. */
function valorPositivo(p: Params, nome: string, max = 1e9): number | undefined {
  const t = texto(p, nome)
  if (t === undefined) return undefined
  const v = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
  if (!Number.isFinite(v) || v < 0 || v > max) throw invalido(`"${nome}" deve ser um número positivo.`)
  return v
}

/* ───────── Clientes ───────── */

export const CLIENTE_COLS =
  'id, nome, tipo_pessoa, cpf_cnpj, razao_social, nome_fantasia, telefone, email, endereco, endereco_logradouro, endereco_numero, endereco_bairro, endereco_municipio, endereco_uf, endereco_cep, limite_credito, observacoes, created_at'

export const PARAMS_CLIENTE: Record<string, ParamDef> = {
  nome: s('Nome do cliente.', { obrigatorio: true }),
  cpf_cnpj: s('CPF ou CNPJ, com ou sem pontuação.'),
  razao_social: s('Razão social (pessoa jurídica).'),
  nome_fantasia: s('Nome fantasia (pessoa jurídica).'),
  inscricao_estadual: s('Inscrição estadual.'),
  telefone: s('Telefone/celular com DDD.'),
  email: s('E-mail.'),
  endereco_cep: s('CEP.'),
  endereco_logradouro: s('Rua, avenida etc.'),
  endereco_numero: s('Número.'),
  endereco_complemento: s('Complemento.'),
  endereco_bairro: s('Bairro.'),
  endereco_municipio: s('Cidade.'),
  endereco_uf: s('UF, 2 letras.'),
  limite_credito: { tipo: 'number', descricao: 'Limite de crédito para vendas a prazo, em reais.' },
  observacoes: s('Observações.'),
  ...IDEMPOTENCIA,
}

export async function cadastrarCliente(empresaId: string, p: Params) {
  const linha: Linha = {}
  for (const campo of Object.keys(PARAMS_CLIENTE)) {
    if (campo === 'chave_idempotencia' || campo === 'limite_credito') continue
    const v = texto(p, campo)
    if (v !== undefined) linha[campo] = v
  }
  const doc = linha.cpf_cnpj ? documento(String(linha.cpf_cnpj), 'cpf_cnpj') : null
  if (doc) linha.cpf_cnpj = doc.texto
  if (linha.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(linha.email)) throw invalido('"email" inválido.')
  if (linha.telefone && !/^\d{10,11}$/.test(digitos(linha.telefone))) throw invalido('"telefone" deve ter DDD e número (10 ou 11 dígitos).')
  if (linha.endereco_uf) {
    linha.endereco_uf = String(linha.endereco_uf).toUpperCase()
    if (!/^[A-Z]{2}$/.test(linha.endereco_uf)) throw invalido('"endereco_uf" deve ser a sigla da UF.')
  }
  const limite = valorPositivo(p, 'limite_credito')
  if (limite !== undefined) linha.limite_credito = limite

  // Repetido: mesmo CPF/CNPJ, ou mesmo nome (sem acento) quando um dos dois não tem documento.
  const { linhas } = await todas(() => db().from('clientes').select('id, nome, cpf_cnpj').eq('empresa_id', empresaId).order('id'))
  const repetido = linhas.find((r) =>
    doc && digitos(r.cpf_cnpj) ? digitos(r.cpf_cnpj) === digitos(doc.texto) : semAcento(r.nome) === semAcento(linha.nome)
  )
  if (repetido) throw new ApiErro(409, 'cliente_repetido', `Já existe este cliente: "${repetido.nome}" (id ${repetido.id}).`)

  const id = randomUUID()
  const { error } = await db().from('clientes').insert({
    ...linha, id, empresa_id: empresaId, tipo_pessoa: doc?.tipo ?? 'F', indicador_ie_dest: '9', created_at: new Date().toISOString(),
  })
  if (error) throw error
  return { ok: true, dados: await umDaEmpresa('clientes', CLIENTE_COLS, id, empresaId, 'Cliente') }
}

/* ───────── Contas a receber ───────── */

export const PARAMS_CONTA_RECEBER: Record<string, ParamDef> = {
  cliente_id: s('Id do cliente (de listar_clientes ou cadastrar_cliente). Informe este ou cliente_cpf_cnpj.'),
  cliente_cpf_cnpj: s('CPF/CNPJ de um cliente já cadastrado, no lugar do id.'),
  valor: { tipo: 'number', descricao: 'Valor total em reais (maior que zero).', obrigatorio: true },
  vencimento: s('Vencimento (AAAA-MM-DD). Com parcelas, é o da 1ª; as demais vencem de mês em mês.', { obrigatorio: true }),
  descricao: s('Do que se trata (ex.: "Serviço de instalação", "Fiado da semana").', { obrigatorio: true }),
  parcelas: { tipo: 'integer', descricao: 'Em quantas parcelas dividir o valor (1 a 24). Padrão: 1.' },
  ...IDEMPOTENCIA,
}

const RECEBER_NOVA_COLS = 'id, cliente_id, descricao, valor, vencimento, status, created_at'

/** Soma meses mantendo o dia (31/01 + 1 mês = 28/02). */
function maisMeses(iso: string, n: number): string {
  const [a, m, d] = iso.split('-').map(Number)
  const alvo = new Date(Date.UTC(a, m - 1 + n, 1))
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate()
  return new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth(), Math.min(d, ultimo))).toISOString().slice(0, 10)
}

export async function cadastrarContaReceber(empresaId: string, p: Params) {
  const valor = valorPositivo(p, 'valor')
  if (!valor || valor <= 0) throw invalido('"valor" deve ser maior que zero.')
  const vencimento = data(p, 'vencimento') as string
  if (vencimento < addDias(hojeIso(), -365) || vencimento > addDias(hojeIso(), 3650)) throw invalido('"vencimento" fora do período aceito (1 ano atrás até 10 anos à frente).')
  const descricao = String(texto(p, 'descricao')).slice(0, 200)
  const parcelas = texto(p, 'parcelas') === undefined ? 1 : Number(texto(p, 'parcelas'))
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 24) throw invalido('"parcelas" deve ser de 1 a 24.')

  let clienteId = texto(p, 'cliente_id')
  const cpf = texto(p, 'cliente_cpf_cnpj')
  if (!clienteId && !cpf) throw new ApiErro(400, 'parametro_obrigatorio', 'Informe "cliente_id" ou "cliente_cpf_cnpj".')
  if (clienteId) {
    await umDaEmpresa('clientes', 'id', clienteId, empresaId, 'Cliente')
  } else {
    const d = digitos(cpf)
    const { linhas } = await todas(() => db().from('clientes').select('id, nome, cpf_cnpj').eq('empresa_id', empresaId).order('id'))
    const achados = linhas.filter((r) => d && digitos(r.cpf_cnpj) === d)
    if (!achados.length) throw new ApiErro(404, 'nao_encontrado', 'Nenhum cliente com esse CPF/CNPJ. Cadastre-o antes (cadastrar_cliente).')
    if (achados.length > 1) throw new ApiErro(409, 'cliente_ambiguo', 'Há mais de um cliente com esse CPF/CNPJ. Use "cliente_id".')
    clienteId = achados[0].id as string
  }

  const centavos = Math.round(valor * 100)
  const base = Math.floor(centavos / parcelas)
  const linhas = Array.from({ length: parcelas }, (_, i) => {
    const parte = i === parcelas - 1 ? centavos - base * (parcelas - 1) : base
    return {
      id: randomUUID(), empresa_id: empresaId, venda_id: null, cliente_id: clienteId, valor: parte / 100,
      vencimento: maisMeses(vencimento, i), status: 'PENDENTE',
      descricao: parcelas > 1 ? `${descricao} (${i + 1}/${parcelas})` : descricao,
    }
  })
  const { error } = await db().from('contas_receber').insert(linhas)
  if (error) {
    // 23502 = venda_id ainda obrigatório · 42703 = coluna descricao ausente: o SQL desta versão não rodou.
    if (['23502', '42703', 'PGRST204'].includes(String(error.code))) {
      throw new ApiErro(503, 'api_nao_instalada', 'Falta rodar no banco web/sql/supabase-api-contas-receber-avulsas.sql.')
    }
    throw error
  }
  const { data: criadas, error: e2 } = await db().from('contas_receber').select(RECEBER_NOVA_COLS).in('id', linhas.map((l) => l.id)).order('vencimento')
  if (e2) throw e2
  return { ok: true, dados: { total: arred(valor), parcelas: criadas } }
}
