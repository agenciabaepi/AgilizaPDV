-- PDV web: grava a venda inteira numa única chamada (e numa única transação).
-- Antes o navegador fazia ~12 idas ao banco em sequência (caixa, número, venda, itens, produtos,
-- 3 por item para o estoque, pagamentos, releitura) — ~3 a 5 s antes de começar a NFC-e.
-- Se algo falhar no meio, nada fica gravado pela metade.
--
-- Mesmas regras do caminho antigo (web/src/lib/web-electron-api.ts → webFinalizarVenda):
-- caixa aberto mais recente; número = maior número da empresa + 1; baixa de estoque só para produto com
-- controla_estoque = 1, com o custo do produto; estoque_atual recalculado pela soma dos movimentos
-- (ENTRADA/DEVOLUCAO/AJUSTE somam, SAIDA subtrai); uma conta a receber por parcela quando a venda é a prazo
-- (as colunas de parcela vêm de web/sql/supabase-venda-prazo-parcelas.sql, que precisa rodar antes).
-- As validações (pagamentos = total, regras de venda a prazo) continuam no PDV, como antes.
--
-- SECURITY INVOKER: respeita as mesmas permissões (RLS) de quem chama. Pode rodar mais de uma vez.

create or replace function public.pdv_finalizar_venda(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_empresa text := p ->> 'empresa_id';
  v_usuario text := p ->> 'usuario_id';
  v_venda_id text := coalesce(nullif(p ->> 'venda_id', ''), gen_random_uuid()::text);
  v_caixa text;
  v_numero integer;
  v_item jsonb;
  v_pag jsonb;
  v_prod record;
  v_venda jsonb;
  v_parcelas jsonb;
  v_soma numeric;
begin
  if v_empresa is null or v_usuario is null then
    raise exception 'Empresa e vendedor são obrigatórios.';
  end if;
  if jsonb_array_length(coalesce(p -> 'itens', '[]'::jsonb)) = 0 then
    raise exception 'Adicione ao menos um item à venda.';
  end if;
  if jsonb_array_length(coalesce(p -> 'pagamentos', '[]'::jsonb)) = 0 then
    raise exception 'Adicione ao menos uma forma de pagamento.';
  end if;

  select id into v_caixa
  from caixas
  where empresa_id = v_empresa and status = 'ABERTO'
  order by aberto_em desc
  limit 1;
  if v_caixa is null then
    raise exception 'Não há caixa aberto. Abra o caixa antes de vender.';
  end if;

  -- Trava por empresa até o fim da transação: dois caixas finalizando juntos não pegam o mesmo número.
  perform pg_advisory_xact_lock(hashtext('pdv_numero_venda:' || v_empresa));
  select coalesce(max(numero), 0) + 1 into v_numero from vendas where empresa_id = v_empresa;

  insert into vendas (
    id, empresa_id, caixa_id, usuario_id, cliente_id, numero, status,
    subtotal, desconto_total, total, troco, venda_a_prazo, data_vencimento,
    cashback_gerado, cashback_usado, created_at
  ) values (
    v_venda_id, v_empresa, v_caixa, v_usuario, nullif(p ->> 'cliente_id', ''), v_numero, 'CONCLUIDA',
    (p ->> 'subtotal')::numeric, coalesce((p ->> 'desconto_total')::numeric, 0), (p ->> 'total')::numeric,
    coalesce((p ->> 'troco')::numeric, 0), coalesce((p ->> 'venda_a_prazo')::integer, 0),
    nullif(p ->> 'data_vencimento', ''), 0, 0, now()
  );

  for v_item in select * from jsonb_array_elements(p -> 'itens') loop
    insert into venda_itens (id, empresa_id, venda_id, produto_id, descricao, preco_unitario, quantidade, desconto, total)
    values (
      gen_random_uuid()::text, v_empresa, v_venda_id, v_item ->> 'produto_id', v_item ->> 'descricao',
      (v_item ->> 'preco_unitario')::numeric, (v_item ->> 'quantidade')::numeric,
      coalesce((v_item ->> 'desconto')::numeric, 0), (v_item ->> 'total')::numeric
    );
  end loop;

  -- Baixa de estoque (uma por item, como antes) e saldo recalculado pelos movimentos.
  for v_item in select * from jsonb_array_elements(p -> 'itens') loop
    select id, controla_estoque, custo into v_prod
    from produtos where id = v_item ->> 'produto_id';
    if found and coalesce(v_prod.controla_estoque, 0) = 1 then
      insert into estoque_movimentos (
        id, empresa_id, produto_id, tipo, quantidade, custo_unitario, referencia_tipo, referencia_id, usuario_id, created_at
      ) values (
        gen_random_uuid()::text, v_empresa, v_prod.id, 'SAIDA', (v_item ->> 'quantidade')::numeric,
        coalesce(v_prod.custo, 0), 'VENDA', v_venda_id, v_usuario, now()
      );
      update produtos set estoque_atual = (
        select coalesce(sum(case tipo
          when 'ENTRADA' then quantidade
          when 'DEVOLUCAO' then quantidade
          when 'SAIDA' then -quantidade
          when 'AJUSTE' then quantidade
          else 0 end), 0)
        from estoque_movimentos
        where empresa_id = v_empresa and produto_id = v_prod.id
      )
      where id = v_prod.id and empresa_id = v_empresa;
    end if;
  end loop;

  for v_pag in select * from jsonb_array_elements(p -> 'pagamentos') loop
    insert into pagamentos (id, empresa_id, venda_id, forma, valor)
    values (gen_random_uuid()::text, v_empresa, v_venda_id, v_pag ->> 'forma', (v_pag ->> 'valor')::numeric);
  end loop;

  if coalesce((p ->> 'venda_a_prazo')::integer, 0) = 1 and nullif(p ->> 'cliente_id', '') is not null then
    -- Sem a lista de parcelas (aba aberta com a versão antiga do site) continua gerando uma conta só.
    v_parcelas := p -> 'parcelas';
    if v_parcelas is null or jsonb_typeof(v_parcelas) <> 'array' or jsonb_array_length(v_parcelas) = 0 then
      v_parcelas := jsonb_build_array(jsonb_build_object('valor', p -> 'total', 'vencimento', p ->> 'data_vencimento'));
    end if;
    select sum((x ->> 'valor')::numeric) into v_soma from jsonb_array_elements(v_parcelas) x;
    if abs(v_soma - (p ->> 'total')::numeric) > 0.01 then
      raise exception 'A soma das parcelas não fecha com o total da venda.';
    end if;
    insert into contas_receber (
      id, empresa_id, venda_id, cliente_id, valor, valor_original, vencimento, status, parcela_numero, parcelas_total
    )
    select gen_random_uuid()::text, v_empresa, v_venda_id, p ->> 'cliente_id', (x ->> 'valor')::numeric,
      (x ->> 'valor')::numeric, (x ->> 'vencimento')::date, 'PENDENTE', n, jsonb_array_length(v_parcelas)
    from jsonb_array_elements(v_parcelas) with ordinality as t(x, n);
  end if;

  select to_jsonb(v) into v_venda from vendas v where v.id = v_venda_id;
  return v_venda;
end;
$$;

grant execute on function public.pdv_finalizar_venda(jsonb) to anon, authenticated;
