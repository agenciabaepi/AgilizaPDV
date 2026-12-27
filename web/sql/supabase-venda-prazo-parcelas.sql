-- Venda a prazo em parcelas + juros, soma da parcela atrasada e abatimento do que foi pago a mais.
-- Só acrescenta colunas e funções: nenhuma conta existente muda de valor. Pode rodar mais de uma vez.
-- Rodar ANTES de publicar o site desta versão.

-- Uma venda passa a ter várias contas (uma por parcela).
alter table public.contas_receber drop constraint if exists contas_receber_venda_id_key;
create index if not exists idx_contas_receber_venda on public.contas_receber (venda_id);

alter table public.contas_receber
  add column if not exists parcela_numero integer,
  add column if not exists parcelas_total integer,
  -- Valor combinado na venda. "valor" é o que falta receber (em aberto) ou o que entrou no caixa (recebida).
  add column if not exists valor_original numeric,
  add column if not exists valor_juros numeric not null default 0,
  add column if not exists valor_abatido numeric not null default 0,
  add column if not exists valor_excedente numeric not null default 0;

alter table public.empresas_config
  add column if not exists venda_prazo_max_parcelas integer not null default 12,
  add column if not exists venda_prazo_primeira_parcela text not null default 'mes_seguinte',
  add column if not exists venda_prazo_juros_pct numeric not null default 0,
  add column if not exists venda_prazo_juros_periodo text not null default 'mes',
  add column if not exists venda_prazo_somar_atrasada integer not null default 0,
  add column if not exists venda_prazo_abater_excedente integer not null default 0;

-- Recebe uma parcela numa transação só: juros do atraso, atrasadas somadas e o que foi pago a mais.
-- "valor" da conta recebida vira o que entrou no caixa, então o fechamento do caixa continua certo.
create or replace function public.pdv_receber_parcela(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_empresa text := p ->> 'empresa_id';
  v_caixa text := p ->> 'caixa_id';
  v_forma text := p ->> 'forma';
  v_recebido numeric := round((p ->> 'valor_recebido')::numeric, 2);
  v_juros_on boolean := coalesce((p ->> 'cobrar_juros')::boolean, true);
  v_somar boolean := coalesce((p ->> 'somar_atrasadas')::boolean, false);
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_hoje_tela date := nullif(p ->> 'hoje', '')::date;
  v_conta contas_receber%rowtype;
  v_c contas_receber%rowtype;
  v_cfg record;
  v_ids text[];
  v_juros numeric;
  v_devido numeric := 0;
  v_sobra numeric;
  v_usa numeric;
begin
  -- A tela pode estar em outro fuso: aceita o dia dela, no máximo um de diferença.
  if v_hoje_tela is not null and abs(v_hoje_tela - v_hoje) <= 1 then v_hoje := v_hoje_tela; end if;

  if not exists (select 1 from caixas where id = v_caixa and empresa_id = v_empresa and status = 'ABERTO') then
    raise exception 'Recebimento deve ser feito no caixa aberto atual.';
  end if;
  if v_forma is null or v_forma not in ('DINHEIRO', 'PIX', 'DEBITO', 'CREDITO', 'OUTROS') then
    raise exception 'Forma de recebimento inválida.';
  end if;

  select * into v_conta from contas_receber where id = p ->> 'conta_id' and empresa_id = v_empresa;
  if not found then raise exception 'Conta a receber não encontrada.'; end if;

  -- Trava as contas em aberto do cliente: dois caixas recebendo juntos não duplicam nada.
  perform 1 from contas_receber
  where empresa_id = v_empresa and cliente_id = v_conta.cliente_id and status = 'PENDENTE'
  order by id for update;
  select * into v_conta from contas_receber where id = v_conta.id;
  if v_conta.status <> 'PENDENTE' then raise exception 'Esta conta já foi recebida ou cancelada.'; end if;

  select coalesce(max(venda_prazo_juros_pct), 0) as pct,
         coalesce(max(venda_prazo_juros_periodo), 'mes') as periodo,
         coalesce(max(venda_prazo_somar_atrasada), 0) = 1 as somar,
         coalesce(max(venda_prazo_abater_excedente), 0) = 1 as abater
  into v_cfg from empresas_config where empresa_id = v_empresa;

  -- A parcela escolhida e, se for para somar, as anteriores da mesma compra que estão vencidas.
  select array_agg(id) into v_ids from contas_receber
  where empresa_id = v_empresa and cliente_id = v_conta.cliente_id and status = 'PENDENTE'
    and (id = v_conta.id or (
      v_somar and v_cfg.somar and venda_id is not distinct from v_conta.venda_id
      and vencimento < v_hoje and vencimento < v_conta.vencimento
    ));

  for v_c in select * from contas_receber where id = any (v_ids) loop
    v_juros := 0;
    if v_juros_on and v_c.vencimento < v_hoje then
      v_juros := round(v_c.valor * v_cfg.pct / 100 * (v_hoje - v_c.vencimento)
        / case when v_cfg.periodo = 'dia' then 1 else 30 end, 2);
    end if;
    v_devido := v_devido + v_c.valor + v_juros;
    update contas_receber set
      valor_original = coalesce(valor_original, valor), valor = valor + v_juros, valor_juros = v_juros,
      status = 'RECEBIDA', recebido_em = now(), recebimento_caixa_id = v_caixa, forma_recebimento = v_forma,
      usuario_recebimento_id = p ->> 'usuario_id'
    where id = v_c.id;
  end loop;

  if v_recebido is null or v_recebido < v_devido - 0.005 then
    raise exception 'O valor recebido é menor que o devido (R$ %). Atualize a tela e confira.',
      replace(to_char(v_devido, 'FM999999990.00'), '.', ',');
  end if;

  v_sobra := round(v_recebido - v_devido, 2);
  if v_sobra > 0 then
    if not v_cfg.abater then raise exception 'O abatimento na próxima parcela está desligado em Contas a receber.'; end if;
    update contas_receber set valor = valor + v_sobra, valor_excedente = v_sobra where id = v_conta.id;
    for v_c in
      select * from contas_receber
      where empresa_id = v_empresa and cliente_id = v_conta.cliente_id and status = 'PENDENTE'
      order by (venda_id is not distinct from v_conta.venda_id) desc, vencimento, parcela_numero nulls last, id
    loop
      exit when v_sobra <= 0;
      v_usa := least(v_sobra, round(v_c.valor, 2));
      v_sobra := v_sobra - v_usa;
      if v_usa >= v_c.valor - 0.005 then
        -- Quitada pelo abatimento: o dinheiro já está na conta de cima, aqui entra zero no caixa.
        update contas_receber set
          valor_original = coalesce(valor_original, valor), valor = 0, valor_abatido = valor_abatido + v_usa,
          status = 'RECEBIDA', recebido_em = now(), recebimento_caixa_id = v_caixa, forma_recebimento = v_forma,
          usuario_recebimento_id = p ->> 'usuario_id'
        where id = v_c.id;
      else
        update contas_receber set
          valor_original = coalesce(valor_original, valor), valor = valor - v_usa, valor_abatido = valor_abatido + v_usa
        where id = v_c.id;
      end if;
    end loop;
    if v_sobra > 0 then
      raise exception 'O cliente não tem outra parcela em aberto para abater R$ %. Receba o valor exato.',
        replace(to_char(v_sobra, 'FM999999990.00'), '.', ',');
    end if;
  end if;

  return jsonb_build_object('conta_id', v_conta.id, 'recebidas', to_jsonb(v_ids), 'total', v_recebido);
end;
$$;

grant execute on function public.pdv_receber_parcela(jsonb) to anon, authenticated;

-- Mesma função de finalizar a venda, agora gravando uma conta por parcela.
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

notify pgrst, 'reload schema';
