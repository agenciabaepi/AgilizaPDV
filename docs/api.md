# API de integração do AgilizaPDV

Documentação completa, com exemplos: página `/docs/api` do sistema (pública).

Consulta tudo; altera só produtos, estoque, categorias e fornecedores, e só com chave de escrita. Base: `https://SEU-ENDERECO/api/v1`.

## Ativar (uma vez)

1. Rodar `web/sql/supabase-api-integracoes.sql` no SQL Editor do Supabase.
2. Publicar o sistema (usa `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_JWT_SECRET`, já usados no login).
3. No painel: **Configurações → API → Gerar chave** (só administradores). Marque a permissão de escrita se a chave for cadastrar produtos, categorias ou fornecedores.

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

## Escrita (chave com permissão)

| Ferramenta MCP | REST | Corpo |
| --- | --- | --- |
| `cadastrar_produto` | `POST /produtos` | `nome` e `preco` (ou `custo` + `markup`); `sku`, `codigo_barras`, `unidade`, `descricao`, `categoria`/`categoria_id`, `marca`/`marca_id`, `fornecedor_id`, `ncm`, `cfop`, `imagem_url`, `controla_estoque`, `estoque_inicial`, `estoque_minimo`, `loja_online` |
| `atualizar_produto` | `PATCH /produtos/{id}` | só o que mudar; `ativo: false` tira de venda |
| `cadastrar_categoria` | `POST /categorias` | `grupo`, `categoria`, `subcategoria` (nomes; reaproveita o que existe) |
| `cadastrar_fornecedor` | `POST /fornecedores` | `razao_social`, `cnpj` (CPF ou CNPJ), contato, endereço, condição de pagamento |
| `cadastrar_cliente` | `POST /clientes` | `nome`; `cpf_cnpj` (CPF ou CNPJ), `telefone`, `email`, endereço, `limite_credito`, `observacoes` |
| `cadastrar_conta_a_receber` | `POST /contas-receber` | `cliente_id` (ou `cliente_cpf_cnpj`), `valor`, `vencimento`, `descricao`; `parcelas` (1 a 24, mensais) |
| `adicionar_avaliacao` | `POST /avaliacoes` | avaliação **real** deixada em outro canal: `produto_id`, `cliente_nome`, `nota`, `origem` (obrigatória, aparece na loja); `comentario`, `data`, `fotos`, `video`. Exige `web/sql/supabase-api-avaliacoes-origem.sql` |
| `enviar_imagem` | `POST /imagens` | arquivo (multipart, campo `arquivo`; binário; ou `arquivo_base64`) **ou** `url`; `produto_id`, `galeria` |
| `movimentar_estoque` | `POST /movimentos-estoque` | `produto_id`, `operacao` (`entrada`, `saida`, `saldo`), `quantidade`, `custo_unitario` |

- Seguem as regras do painel: código sequencial, textos em maiúsculas, histórico de preço e estoque por movimentação.
- Nome, SKU ou código de barras repetido é recusado (409). Cliente com CPF/CNPJ ou nome já cadastrado também.
- Conta a receber lançada pela API é **avulsa** (sem venda), entra como pendente e é recebida no painel, no caixa. Exige rodar uma vez `web/sql/supabase-api-contas-receber-avulsas.sql`; sem isso devolve 503.
- Produto novo entra **fora** da loja online, a não ser que envie `loja_online: true`.
- `imagem_url` guarda o link (https) como está. `POST /imagens` copia o arquivo para o Storage (bucket `produto-midias`): JPG, PNG, WEBP ou GIF, até 4 MB.
- Não cria variações. Em produto com variações, o estoque é lançado em cada variação e a mudança de preço do principal não vai para elas.
- `chave_idempotencia` (opcional): repetir o pedido com o mesmo valor não lança de novo.
- Toda alteração fica em `api_alteracoes` (chave, ação, dados e horário).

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
| `/avaliacoes` | avaliações dos produtos da loja online, com fotos/vídeos, média e contagem por nota | `produto_id`, `nota`, `de`, `ate` |
| `/clientes` | clientes | `busca` |
| `/fornecedores` | fornecedores (sem dados bancários) | `busca` |
| `/categorias`, `/marcas` | cadastros | |

Especificação completa: `GET /api/v1/openapi.json` (sem chave).

- Datas `AAAA-MM-DD`, no horário de Brasília. Valores em reais.
- Listas aceitam `pagina` e `limite` (máx. 200) e devolvem `{ dados, paginacao }`. Vendas e contas trazem `totais` de todo o filtro.
- Parâmetro desconhecido ou inválido devolve 400.
- Erros: `{ "ok": false, "codigo": "...", "error": "..." }` (401 chave, 402 assinatura bloqueada, 404, 429 limite, 503 banco sem o SQL).
