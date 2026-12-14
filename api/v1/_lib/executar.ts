import { ApiErro, texto, type Params } from './base'
import type { Recurso } from './recursos'

/** Valida os parâmetros (um nome errado não pode virar "sem filtro") e executa a consulta. */
export async function executar(recurso: Recurso, empresaId: string, params: Params): Promise<unknown> {
  const aceitos = recurso.params ?? {}
  for (const nome of Object.keys(params)) {
    const def = Object.prototype.hasOwnProperty.call(aceitos, nome) ? aceitos[nome] : undefined
    if (!def) {
      const lista = Object.keys(aceitos).join(', ') || 'nenhum'
      throw new ApiErro(400, 'parametro_desconhecido', `Parâmetro "${nome}" não existe aqui. Aceitos: ${lista}.`)
    }
    const valor = texto(params, nome)
    if (valor && def.valores && !def.valores.some((v) => v.toLowerCase() === valor.toLowerCase())) {
      throw new ApiErro(400, 'parametro_invalido', `"${nome}" deve ser um destes: ${def.valores.join(', ')}.`)
    }
  }
  return recurso.executar(empresaId, params)
}
