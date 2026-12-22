/** Busca de cliente no PDV: nome, razão social, nome fantasia ou CPF/CNPJ (com ou sem pontuação). */

type ClienteBuscavel = {
  nome: string
  razao_social?: string | null
  nome_fantasia?: string | null
  cpf_cnpj?: string | null
}

function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Tira a pontuação do documento. Mantém letras por causa do CNPJ alfanumérico. */
export function normalizarDocumento(valor: string | null | undefined): string {
  return (valor ?? '').replace(/[^0-9a-z]/gi, '').toLowerCase()
}

export function filtrarClientes<T extends ClienteBuscavel>(clientes: T[], busca: string): T[] {
  const termo = semAcento(busca.trim())
  if (!termo) return clientes
  const doc = normalizarDocumento(termo)
  // Sem nenhum número não é documento: compara só os nomes.
  const buscaDocumento = /\d/.test(doc)
  return clientes.filter(
    (c) =>
      [c.nome, c.razao_social, c.nome_fantasia].some((n) => semAcento(n ?? '').includes(termo)) ||
      (buscaDocumento && normalizarDocumento(c.cpf_cnpj).includes(doc))
  )
}

export function acharClientePorDocumento<T extends ClienteBuscavel>(clientes: T[], documento: string): T | undefined {
  const doc = normalizarDocumento(documento)
  if (!doc) return undefined
  return clientes.find((c) => normalizarDocumento(c.cpf_cnpj) === doc)
}
