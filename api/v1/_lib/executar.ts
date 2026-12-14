import { ApiErro, db, texto, type Params } from './base'
import { erroSemTabela, tabelaAusente, type Contexto } from './chave'
import type { Recurso } from './recursos'

/** Valida os parâmetros (um nome errado não pode virar "sem filtro") e executa. */
export async function executar(recurso: Recurso, ctx: Contexto, params: Params): Promise<unknown> {
  const escrita = recurso.metodo !== undefined
  if (escrita && !ctx.escrita) {
    throw new ApiErro(403, 'chave_somente_leitura', 'Esta chave é só de leitura. Gere no painel uma chave com permissão de escrita.')
  }
  const aceitos = recurso.params ?? {}
  for (const [nome, bruto] of Object.entries(params)) {
    const def = Object.prototype.hasOwnProperty.call(aceitos, nome) ? aceitos[nome] : undefined
    if (!def) {
      const lista = Object.keys(aceitos).join(', ') || 'nenhum'
      throw new ApiErro(400, 'parametro_desconhecido', `Parâmetro "${nome}" não existe aqui. Aceitos: ${lista}.`)
    }
    if (bruto !== null && typeof bruto === 'object' && !(Array.isArray(bruto) && !escrita)) {
      throw new ApiErro(400, 'parametro_invalido', `"${nome}" deve ser um valor simples.`)
    }
    const valor = texto(params, nome)
    if (valor && def.valores && !def.valores.some((v) => v.toLowerCase() === valor.toLowerCase())) {
      throw new ApiErro(400, 'parametro_invalido', `"${nome}" deve ser um destes: ${def.valores.join(', ')}.`)
    }
  }
  for (const [nome, def] of Object.entries(aceitos)) {
    if (def.obrigatorio && texto(params, nome) === undefined) {
      throw new ApiErro(400, 'parametro_obrigatorio', `Informe "${nome}".`)
    }
  }
  return escrita ? registrando(recurso, ctx, params) : recurso.executar(ctx.empresaId, params)
}

/** Toda escrita fica registrada em api_alteracoes; a chave_idempotencia evita lançar duas vezes. */
async function registrando(recurso: Recurso, ctx: Contexto, params: Params): Promise<unknown> {
  const { chave_idempotencia: _, ...dados } = params
  if (typeof dados.arquivo_base64 === 'string') dados.arquivo_base64 = `(${dados.arquivo_base64.length} caracteres)`
  const idempotencia = texto(params, 'chave_idempotencia')?.slice(0, 100) ?? null
  const { data: registro, error } = await db()
    .from('api_alteracoes')
    .insert({ empresa_id: ctx.empresaId, chave_id: ctx.chaveId, acao: recurso.nome, dados, idempotencia })
    .select('id')
    .single()
  if (error?.code === '23505' && idempotencia) {
    const { data: anterior, error: e2 } = await db()
      .from('api_alteracoes').select('acao, resultado').eq('chave_id', ctx.chaveId).eq('idempotencia', idempotencia).maybeSingle()
    if (e2) throw e2
    if (anterior?.acao !== recurso.nome || !anterior.resultado) {
      throw new ApiErro(409, 'idempotencia_em_uso', 'Esta chave_idempotencia já foi usada ou o pedido anterior ainda está em andamento.')
    }
    return { ...(anterior.resultado as object), repetido: true }
  }
  if (error) throw tabelaAusente(error) ? erroSemTabela() : error

  let resultado: unknown
  try {
    resultado = await recurso.executar(ctx.empresaId, params)
  } catch (e) {
    await db().from('api_alteracoes').delete().eq('id', registro.id) // nada foi feito: pode tentar de novo
    throw e
  }
  const { error: e3 } = await db().from('api_alteracoes').update({ resultado }).eq('id', registro.id)
  if (e3) console.error('[api-v1] resultado não registrado', e3)
  return resultado
}
