/** Perfis que podem ser selecionados como vendedor e operar vendas no PDV. */
export function usuarioPodeSerVendedor(role: string | null | undefined): boolean {
  const r = String(role ?? '').trim().toLowerCase()
  return r === 'caixa' || r === 'admin'
}

export function usuarioLogadoPodeVender(role: string | null | undefined): boolean {
  return usuarioPodeSerVendedor(role)
}

/**
 * Vendedores na ordem de cadastro. O PDV numera por esta ordem (teclas 1, 2, 3...), então um
 * usuário novo entra no fim e não muda o número de quem já existia. Não ordenar por nome.
 */
export function filtrarUsuariosVendedores<T extends { id: string; role?: string | null; created_at?: string | null }>(
  usuarios: T[]
): T[] {
  const momento = (u: T) => Date.parse(u.created_at ?? '') || 0
  return usuarios
    .filter((u) => usuarioPodeSerVendedor(u.role))
    .sort((a, b) => momento(a) - momento(b) || a.id.localeCompare(b.id))
}
