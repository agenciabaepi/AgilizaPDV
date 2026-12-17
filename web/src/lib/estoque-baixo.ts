import type { ProdutoSaldo } from '../vite-env'

/**
 * Estoque baixo por PRODUTO (mesma regra da API em api/v1/_lib/produto.ts).
 * Produto com variações conta uma vez, se alguma variação estiver no mínimo ou abaixo;
 * o saldo do cadastro principal é ignorado, porque o estoque fica nas variações.
 * Alerta desligado no principal vale para todas as variações (a caixa fica no cadastro dele).
 * `ids` traz o que marcar na tela (a variação e o principal); `total` é o número de produtos.
 */
export function analisarEstoqueBaixo(saldos: ProdutoSaldo[]): { ids: Set<string>; total: number } {
  const comVariacoes = new Set(saldos.map((s) => s.produto_pai_id).filter(Boolean))
  const semAlerta = new Set(saldos.filter((s) => s.alerta_estoque_minimo === 0).map((s) => s.produto_id))
  const ids = new Set<string>()
  const produtos = new Set<string>()
  for (const s of saldos) {
    if (comVariacoes.has(s.produto_id)) continue
    if (s.produto_pai_id && semAlerta.has(s.produto_pai_id)) continue
    if ((s.alerta_estoque_minimo ?? 1) !== 1 || s.saldo > s.estoque_minimo) continue
    const produto = s.produto_pai_id || s.produto_id
    ids.add(s.produto_id)
    ids.add(produto)
    produtos.add(produto)
  }
  return { ids, total: produtos.size }
}
