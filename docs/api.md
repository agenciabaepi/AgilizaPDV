# API de integração do AgilizaPDV

Somente leitura. Base: `https://SEU-ENDERECO/api/v1`.

## Ativar (uma vez)

1. Rodar `web/sql/supabase-api-integracoes.sql` no SQL Editor do Supabase.
2. Publicar o sistema (usa `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_JWT_SECRET`, já usados no login).
3. No painel: **Configurações → API → Gerar chave** (só administradores).

A chave vale para uma empresa só, aparece uma única vez e pode ser revogada a qualquer momento.

## Autenticação e limites

```
Authorization: Bearer agz_...
```

(`X-Api-Key: agz_...` também é aceito.) Até 120 requisições por minuto por chave.

## Conectar uma IA (MCP)

Endpoint `POST /api/v1/mcp` (Streamable HTTP, sem estado). No Claude Code:

```bash
claude mcp add --transport http agiliza-pdv https://SEU-ENDERECO/api/v1/mcp --header "Authorization: Bearer agz_..."
```

Outros clientes MCP que permitem enviar cabeçalho usam a mesma URL. Clientes que só aceitam OAuth ainda não são atendidos.

## REST

| Rota | O que devolve | Filtros |
| --- | --- | --- |
| `/empresa` | dados da empresa | |
| `/resumo` | faturamento, formas de pagamento, mais vendidos, contas em aberto, estoque baixo | `de`, `ate` |
| `/vendas`, `/vendas/{id}` | vendas; itens e pagamentos no detalhe | `de`, `ate`, `status`, `cliente_id` |
| `/mais-vendidos` | ranking de produtos | `de`, `ate`, `ordenar_por`, `limite` |
| `/produtos`, `/produtos/{id}` | preço, custo, saldo; variações no detalhe | `busca`, `categoria_id`, `ativo`, `estoque_baixo` |
| `/movimentos-estoque` | entradas, saídas, ajustes | `produto_id`, `de`, `ate` |
| `/contas-pagar`, `/contas-pagar/{id}` | contas a pagar | `de`, `ate`, `status`, `vencidas` |
| `/contas-receber`, `/contas-receber/{id}` | contas a receber | `de`, `ate`, `status`, `vencidas` |
| `/contas-fixas` | despesas recorrentes | |
| `/clientes` | clientes | `busca` |
| `/fornecedores` | fornecedores (sem dados bancários) | `busca` |
| `/categorias`, `/marcas` | cadastros | |

Especificação completa: `GET /api/v1/openapi.json` (sem chave).

- Datas `AAAA-MM-DD`, no horário de Brasília. Valores em reais.
- Listas aceitam `pagina` e `limite` (máx. 200) e devolvem `{ dados, paginacao }`. Vendas e contas trazem `totais` de todo o filtro.
- Parâmetro desconhecido ou inválido devolve 400.
- Erros: `{ "ok": false, "codigo": "...", "error": "..." }` (401 chave, 402 assinatura bloqueada, 404, 429 limite, 503 banco sem o SQL).
