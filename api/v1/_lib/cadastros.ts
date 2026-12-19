/**
 * Escrita: categorias (grupo > categoria > subcategoria) e fornecedores.
 * Mesmas regras do painel (web/src/pages/categorias/CategoriasArvore.tsx e Fornecedores.tsx).
 */
import { randomUUID } from 'node:crypto'
import { ApiErro, db, texto, todas, umDaEmpresa, type Linha, type Params } from './base'
import type { ParamDef } from './recursos'

const s = (descricao: string, extra: Partial<ParamDef> = {}): ParamDef => ({ tipo: 'string', descricao, ...extra })
const IDEMPOTENCIA = { chave_idempotencia: s('Valor único do pedido; repetir com o mesmo valor não executa de novo.') }

export const FORNECEDOR_COLS =
  'id, razao_social, nome_fantasia, cnpj, nome_responsavel, telefone_principal, celular_whatsapp, email_principal, endereco_cidade, endereco_estado, categoria_fornecedor, prazo_medio_pagamento, condicao_pagamento_padrao, ativo, created_at'

/* ───────── Categorias ───────── */

const NIVEIS = ['grupo', 'categoria', 'subcategoria'] as const

export const PARAMS_CATEGORIA: Record<string, ParamDef> = {
  grupo: s('Nome do grupo (1º nível).', { obrigatorio: true }),
  categoria: s('Nome da categoria dentro do grupo (2º nível).'),
  subcategoria: s('Nome da subcategoria dentro da categoria (3º nível). Exige "categoria".'),
  ...IDEMPOTENCIA,
}

const igual = (a: unknown, b: string) => String(a).trim().toLocaleLowerCase('pt-BR') === b.toLocaleLowerCase('pt-BR')

/** Cria o caminho pedido, reaproveitando o que já existe com o mesmo nome no mesmo lugar. */
export async function cadastrarCategoria(empresaId: string, p: Params) {
  const nomes = NIVEIS.map((n) => texto(p, n))
  if (nomes[2] && !nomes[1]) throw new ApiErro(400, 'parametro_obrigatorio', '"subcategoria" exige "categoria".')
  const { linhas } = await todas(() => db().from('categorias').select('id, nome, parent_id').eq('empresa_id', empresaId).order('id'))

  let paiId: string | null = null
  const niveis: Linha[] = []
  for (let i = 0; i < NIVEIS.length && nomes[i]; i++) {
    const nome = nomes[i] as string
    const achadas: Linha[] = linhas.filter((r) => (r.parent_id || null) === paiId && igual(r.nome, nome))
    if (achadas.length > 1) {
      throw new ApiErro(409, 'nome_ambiguo', `Há mais de um(a) ${NIVEIS[i]} chamado(a) "${nome}" no mesmo lugar. Resolva no painel.`)
    }
    let id: string = achadas[0]?.id
    if (!id) {
      id = randomUUID()
      const { error } = await db().from('categorias').insert({
        id, empresa_id: empresaId, nome, parent_id: paiId, nivel: i + 1, ordem: 0, ativo: 1, created_at: new Date().toISOString(),
      })
      if (error) throw error
    }
    niveis.push({ id, nome: achadas[0]?.nome ?? nome, nivel: i + 1, tipo: NIVEIS[i], criada: !achadas.length })
    paiId = id
  }
  const ultimo = niveis[niveis.length - 1]
  return { ok: true, dados: { id: ultimo.id, caminho: niveis.map((n) => n.nome).join(' > '), niveis } }
}

/* ───────── Fornecedores ───────── */

export const PARAMS_FORNECEDOR: Record<string, ParamDef> = {
  razao_social: s('Razão social (ou o nome, se for pessoa física).', { obrigatorio: true }),
  nome_fantasia: s('Nome fantasia.'),
  cnpj: s('CNPJ ou CPF, com ou sem pontuação.'),
  inscricao_estadual: s('Inscrição estadual.'),
  nome_responsavel: s('Nome da pessoa de contato.'),
  telefone_principal: s('Telefone com DDD.'),
  celular_whatsapp: s('Celular/WhatsApp com DDD.'),
  email_principal: s('E-mail.'),
  site: s('Site.'),
  endereco_cep: s('CEP.'),
  endereco_logradouro: s('Rua, avenida etc.'),
  endereco_numero: s('Número.'),
  endereco_complemento: s('Complemento.'),
  endereco_bairro: s('Bairro.'),
  endereco_cidade: s('Cidade.'),
  endereco_estado: s('UF, 2 letras.'),
  condicao_pagamento_padrao: s('Condição de pagamento, ex.: 30/60 dias.'),
  prazo_medio_pagamento: { tipo: 'integer', descricao: 'Prazo médio de pagamento, em dias.' },
  observacoes: s('Observações.'),
  ...IDEMPOTENCIA,
}

function digitoVerificador(numeros: string, pesos: number[]): number {
  const resto = pesos.reduce((soma, peso, i) => soma + Number(numeros[i]) * peso, 0) % 11
  return resto < 2 ? 0 : 11 - resto
}

/** CPF (11 dígitos) ou CNPJ (14), com os dígitos verificadores conferidos, já formatado. */
export function documento(valor: string, campo = 'cnpj'): { tipo: 'F' | 'J'; texto: string } {
  const d = valor.replace(/[.\-/\s]/g, '')
  const invalido = new ApiErro(400, 'parametro_invalido', `"${campo}" não é um CPF ou CNPJ válido.`)
  if (!/^(\d{11}|\d{14})$/.test(d) || /^(\d)\1+$/.test(d)) throw invalido
  const cpf = d.length === 11
  for (const n of cpf ? [9, 10] : [12, 13]) {
    const pesos = Array.from({ length: n }, (_, i) => (cpf ? n + 1 - i : ((n - 1 - i) % 8) + 2))
    if (digitoVerificador(d, pesos) !== Number(d[n])) throw invalido
  }
  return cpf
    ? { tipo: 'F', texto: d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') }
    : { tipo: 'J', texto: d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') }
}

export async function cadastrarFornecedor(empresaId: string, p: Params) {
  const linha: Linha = {}
  for (const campo of Object.keys(PARAMS_FORNECEDOR)) {
    const v = campo === 'chave_idempotencia' ? undefined : texto(p, campo)
    if (v !== undefined) linha[campo] = v
  }
  const invalido = (msg: string) => new ApiErro(400, 'parametro_invalido', msg)
  const doc = linha.cnpj ? documento(linha.cnpj) : null
  if (doc) linha.cnpj = doc.texto
  if (linha.email_principal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(linha.email_principal)) throw invalido('"email_principal" inválido.')
  for (const campo of ['telefone_principal', 'celular_whatsapp']) {
    if (linha[campo] && !/^\d{10,11}$/.test(String(linha[campo]).replace(/[()\-\s]/g, ''))) {
      throw invalido(`"${campo}" deve ter DDD e número (10 ou 11 dígitos).`)
    }
  }
  if (linha.endereco_estado) {
    linha.endereco_estado = String(linha.endereco_estado).toUpperCase()
    if (!/^[A-Z]{2}$/.test(linha.endereco_estado)) throw invalido('"endereco_estado" deve ser a sigla da UF.')
  }
  if (linha.prazo_medio_pagamento !== undefined) {
    const dias = Number(linha.prazo_medio_pagamento)
    if (!Number.isInteger(dias) || dias < 0 || dias > 3650) throw invalido('"prazo_medio_pagamento" deve ser um número de dias.')
    linha.prazo_medio_pagamento = dias
  }

  // Repetido: mesmo CPF/CNPJ, ou mesmo nome quando um dos dois não tem documento.
  const digitos = (v: unknown) => String(v ?? '').replace(/\D/g, '')
  const { linhas } = await todas(() => db().from('fornecedores').select('id, razao_social, cnpj').eq('empresa_id', empresaId).order('id'))
  const repetido = linhas.find((r) =>
    doc && digitos(r.cnpj) ? digitos(r.cnpj) === digitos(doc.texto) : igual(r.razao_social, linha.razao_social)
  )
  if (repetido) {
    throw new ApiErro(409, 'fornecedor_repetido', `Já existe este fornecedor: "${repetido.razao_social}" (id ${repetido.id}).`)
  }

  const id = randomUUID()
  const agora = new Date().toISOString()
  const { error } = await db().from('fornecedores').insert({
    ...linha, id, empresa_id: empresaId, tipo_cadastro: doc?.tipo ?? 'J', ativo: 1, fornecedor_principal: 0,
    bloqueio_compras: 0, created_at: agora, updated_at: agora,
  })
  if (error) throw error
  return { ok: true, dados: await umDaEmpresa('fornecedores', FORNECEDOR_COLS, id, empresaId, 'Fornecedor') }
}
