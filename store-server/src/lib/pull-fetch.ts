import type { SupabaseClient } from '@supabase/supabase-js'
// Cópia de `sync/pull-fetch.ts` (o store-server compila só a própria pasta `src`). Mantenha as duas iguais.

/** PostgREST devolve no máximo 1000 linhas por consulta; sem paginar, o espelho local ficava incompleto. */
export const PULL_PAGE_SIZE = 1000

function colunaAusente(message: string | undefined, table: string): string | null {
  const msg = message ?? ''
  const m =
    msg.match(new RegExp(`column\\s+"?${table}"?\\.\\"?(\\w+)\\"?\\s+does not exist`, 'i')) ??
    msg.match(/column\s+"?(\w+)"?\s+does not exist/i) ??
    msg.match(/Could not find the '(\w+)' column/i)
  return m ? m[1] : null
}

/**
 * Busca uma tabela do espelho Supabase só com as colunas que o banco local usa, em páginas.
 * Antes era `select('*')` sem paginação: trazia imagens em base64 e parava em 1000 linhas.
 * Se o espelho não tiver alguma coluna da lista, ela é retirada (fica nula no banco local) em vez de falhar o pull.
 */
export async function fetchMirrorTable(
  supabase: SupabaseClient,
  table: string,
  columns: string[]
): Promise<Record<string, unknown>[]> {
  let cols = [...new Set(columns)]
  const orderCol = cols.includes('id') ? 'id' : cols[0]
  const rows: Record<string, unknown>[] = []
  let from = 0
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select(cols.join(','))
      .order(orderCol, { ascending: true })
      .range(from, from + PULL_PAGE_SIZE - 1)
    if (error) {
      const faltando = colunaAusente(error.message, table)
      if (faltando && faltando !== orderCol && cols.includes(faltando)) {
        cols = cols.filter((c) => c !== faltando)
        continue // repete a mesma página sem a coluna
      }
      throw error
    }
    const page = (data ?? []) as unknown as Record<string, unknown>[]
    rows.push(...page)
    if (page.length < PULL_PAGE_SIZE) break
    from += PULL_PAGE_SIZE
  }
  return rows
}
