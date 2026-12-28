-- =============================================================================
-- Agiliza — Importar nota de compra (NF-e) por XML
--
-- Onde executar: Supabase > SQL Editor > New query > colar e Run (pode rodar mais de uma vez).
-- Rodar ANTES de publicar o site desta versão. Só cria tabelas e funções novas: nenhum dado existente muda.
--
-- Segurança: as tabelas novas só abrem para quem entrou no painel, e só as linhas da própria empresa
-- (empresa_id do token de login). A chave pública do site não lê nem grava nada aqui.
-- =============================================================================

begin;

-- 1) Notas importadas. O XML fica guardado para consulta.
create table if not exists public.nfe_entradas (
  id text primary key default gen_random_uuid()::text,
  empresa_id text not null references public.empresas(id) on delete cascade,
  chave text not null,
  numero text,
  serie text,
  emissao date,
  fornecedor_id text references public.fornecedores(id) on delete set null,
  fornecedor_nome text,
  valor_total numeric(15,2) not null default 0,
  status text not null default 'IMPORTADA' check (status in ('IMPORTADA', 'ESTORNADA')),
  estoque_lancado boolean not null default true,
  -- O que entrou no estoque e o custo/preço que mudou em cada produto: é o que o estorno desfaz.
  itens jsonb not null default '[]'::jsonb,
  mudancas jsonb not null default '[]'::jsonb,
  contas_ids text[] not null default '{}',
  xml text,
  usuario_id text,
  created_at timestamptz not null default now(),
  estornada_em timestamptz,
  estornada_por text
);

-- A mesma nota só entra uma vez; depois de estornada, pode ser importada de novo.
create unique index if not exists uq_nfe_entradas_chave
  on public.nfe_entradas (empresa_id, chave) where status = 'IMPORTADA';
create index if not exists idx_nfe_entradas_empresa on public.nfe_entradas (empresa_id, created_at desc);

-- 2) Memória: "o código X deste fornecedor é o meu produto Y, e cada unidade da nota vale N das minhas".
create table if not exists public.fornecedor_produto_codigos (
  empresa_id text not null references public.empresas(id) on delete cascade,
  -- Raiz do CNPJ (8 primeiros caracteres), para valer em todas as filiais do fornecedor; CPF inteiro.
  fornecedor_doc text not null,
  codigo text not null,
  unidade text not null default '',
  produto_id text not null references public.produtos(id) on delete cascade,
  fator numeric not null default 1 check (fator > 0),
  updated_at timestamptz not null default now(),
  primary key (empresa_id, fornecedor_doc, codigo, unidade)
);
create index if not exists idx_fornecedor_produto_codigos_produto on public.fornecedor_produto_codigos (produto_id);

alter table public.nfe_entradas enable row level security;
alter table public.fornecedor_produto_codigos enable row level security;
revoke all on public.nfe_entradas from public, anon, authenticated;
revoke all on public.fornecedor_produto_codigos from public, anon, authenticated;
grant select, insert, update on public.nfe_entradas to authenticated;
grant select, insert, update on public.fornecedor_produto_codigos to authenticated;
grant all on public.nfe_entradas to service_role;
grant all on public.fornecedor_produto_codigos to service_role;

drop policy if exists "nfe_entradas da empresa" on public.nfe_entradas;
create policy "nfe_entradas da empresa" on public.nfe_entradas for all to authenticated
  using (auth.jwt() ->> 'conta' = 'painel' and empresa_id = auth.jwt() ->> 'empresa_id')
  with check (auth.jwt() ->> 'conta' = 'painel' and empresa_id = auth.jwt() ->> 'empresa_id');

drop policy if exists "fornecedor_produto_codigos da empresa" on public.fornecedor_produto_codigos;
create policy "fornecedor_produto_codigos da empresa" on public.fornecedor_produto_codigos for all to authenticated
  using (auth.jwt() ->> 'conta' = 'painel' and empresa_id = auth.jwt() ->> 'empresa_id')
  with check (auth.jwt() ->> 'conta' = 'painel' and empresa_id = auth.jwt() ->> 'empresa_id');

-- 3) Movimento de estoque + saldo recalculado pela soma dos movimentos (mesma regra do resto do sistema).
create or replace function public.nfe_mover_estoque(
  p_empresa text, p_produto text, p_tipo text, p_quantidade numeric, p_custo numeric,
  p_ref_tipo text, p_ref_id text, p_usuario text
) returns void
language plpgsql security invoker set search_path = public as $$
begin
  insert into estoque_movimentos
    (id, empresa_id, produto_id, tipo, quantidade, custo_unitario, referencia_tipo, referencia_id, usuario_id, created_at)
  values
    (gen_random_uuid()::text, p_empresa, p_produto, p_tipo, p_quantidade, p_custo, p_ref_tipo, p_ref_id, p_usuario, now());
  update produtos set estoque_atual = (
    select coalesce(sum(case tipo when 'SAIDA' then -quantidade else quantidade end), 0)
    from estoque_movimentos where empresa_id = p_empresa and produto_id = p_produto
  ), updated_at = now()
  where id = p_produto and empresa_id = p_empresa;
end;
$$;

-- 4) Importa a nota inteira numa transação: fornecedor, produtos, custo, estoque, contas a pagar e memória.
create or replace function public.importar_nfe_entrada(p jsonb)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_empresa text := auth.jwt() ->> 'empresa_id';
  v_usuario text := auth.jwt() ->> 'sub';
  v_nota jsonb := p -> 'nota';
  v_forn jsonb := p -> 'fornecedor';
  v_nota_id text := gen_random_uuid()::text;
  v_forn_id text := nullif(p -> 'fornecedor' ->> 'id', '');
  v_forn_doc text;
  v_doc_memoria text;
  v_estoque boolean := coalesce((p ->> 'lancar_estoque')::boolean, true);
  v_custo_on boolean := coalesce((p ->> 'atualizar_custo')::boolean, true);
  v_codigo integer;
  v_item jsonb;
  v_dest jsonb;
  v_novo jsonb;
  v_conta jsonb;
  v_prod produtos%rowtype;
  v_novo_id text;
  v_raiz text;
  v_qtd numeric;
  v_custo numeric;
  v_preco numeric;
  v_antes jsonb;
  v_velho jsonb;
  v_mudancas jsonb := '[]'::jsonb;
  v_itens jsonb := '[]'::jsonb;
  v_contas text[] := '{}';
  v_conta_id text;
  v_categoria text;
  v_criados integer := 0;
begin
  if v_empresa is null or auth.jwt() ->> 'conta' is distinct from 'painel' then
    raise exception 'Sua sessão precisa ser renovada. Saia, entre de novo e repita a importação.';
  end if;
  if coalesce(v_nota ->> 'chave', '') !~ '^[0-9]{6}[0-9A-Z]{12}[0-9]{26}$' then
    raise exception 'Chave de acesso da nota inválida.';
  end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') = 0 then
    raise exception 'Nenhum item para importar.';
  end if;

  -- Uma importação por vez em cada empresa: não repete a nota nem o código dos produtos novos.
  perform pg_advisory_xact_lock(hashtext('importar_nfe:' || v_empresa));
  if exists (select 1 from nfe_entradas where empresa_id = v_empresa and chave = v_nota ->> 'chave' and status = 'IMPORTADA') then
    raise exception 'Esta nota já foi importada.';
  end if;

  -- Fornecedor: o escolhido, o que já tem o mesmo documento ou um cadastro novo com os dados da nota.
  v_forn_doc := regexp_replace(upper(coalesce(v_forn ->> 'doc', '')), '[^0-9A-Z]', '', 'g');
  if v_forn_doc = '' then raise exception 'A nota não traz o CNPJ/CPF do fornecedor.'; end if;
  v_doc_memoria := case when length(v_forn_doc) = 14 then left(v_forn_doc, 8) else v_forn_doc end;
  if v_forn_id is not null then
    if not exists (select 1 from fornecedores where id = v_forn_id and empresa_id = v_empresa) then
      raise exception 'Fornecedor não encontrado.';
    end if;
  else
    select id into v_forn_id from fornecedores
    where empresa_id = v_empresa and regexp_replace(upper(coalesce(cnpj, '')), '[^0-9A-Z]', '', 'g') = v_forn_doc
    order by ativo desc, created_at limit 1;
    if v_forn_id is null then
      v_forn_id := gen_random_uuid()::text;
      insert into fornecedores (
        id, empresa_id, razao_social, nome_fantasia, cnpj, tipo_cadastro, inscricao_estadual, telefone_principal,
        email_principal, endereco_cep, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro,
        endereco_cidade, endereco_estado, origem_fornecedor
      ) values (
        v_forn_id, v_empresa, v_forn ->> 'razao_social', nullif(v_forn ->> 'nome_fantasia', ''),
        coalesce(nullif(v_forn ->> 'doc_formatado', ''), v_forn_doc),
        case when length(v_forn_doc) = 11 then 'F' else 'J' end,
        nullif(v_forn ->> 'ie', ''), nullif(v_forn ->> 'telefone', ''), nullif(v_forn ->> 'email', ''),
        nullif(v_forn ->> 'cep', ''), nullif(v_forn ->> 'logradouro', ''), nullif(v_forn ->> 'numero', ''),
        nullif(v_forn ->> 'complemento', ''), nullif(v_forn ->> 'bairro', ''), nullif(v_forn ->> 'cidade', ''),
        nullif(v_forn ->> 'uf', ''), 'Nota fiscal (XML)'
      );
    end if;
  end if;

  insert into nfe_entradas
    (id, empresa_id, chave, numero, serie, emissao, fornecedor_id, fornecedor_nome, valor_total, estoque_lancado, xml, usuario_id)
  values (
    v_nota_id, v_empresa, v_nota ->> 'chave', v_nota ->> 'numero', v_nota ->> 'serie', nullif(v_nota ->> 'emissao', '')::date,
    v_forn_id, v_forn ->> 'razao_social', coalesce((v_nota ->> 'valor_total')::numeric, 0), v_estoque, v_nota ->> 'xml', v_usuario
  );

  select coalesce(max(codigo), 0) into v_codigo from produtos where empresa_id = v_empresa;

  for v_item in select * from jsonb_array_elements(p -> 'itens') loop
    v_custo := round((v_item ->> 'custo_unitario')::numeric, 4);
    v_preco := nullif(v_item ->> 'preco', '')::numeric;
    v_novo := v_item -> 'novo';
    v_novo_id := null;
    if v_custo is null or v_custo < 0 then raise exception 'Custo inválido no item "%".', v_item ->> 'descricao'; end if;

    if jsonb_typeof(v_novo) = 'object' then
      if coalesce(trim(v_novo ->> 'nome'), '') = '' then raise exception 'Informe o nome do produto novo.'; end if;
      if nullif(v_novo ->> 'categoria_id', '') is not null
        and not exists (select 1 from categorias where id = v_novo ->> 'categoria_id' and empresa_id = v_empresa) then
        raise exception 'Categoria não encontrada.';
      end if;
      v_novo_id := gen_random_uuid()::text;
      v_codigo := v_codigo + 1;
      v_criados := v_criados + 1;
      -- loja_online = 0: sem foto nem descrição, não deve aparecer na loja antes de ser revisado.
      insert into produtos (
        id, empresa_id, codigo, nome, codigo_barras, fornecedor_id, categoria_id, custo, markup, preco, unidade,
        controla_estoque, estoque_minimo, ativo, ncm, loja_online, created_at, updated_at
      ) values (
        v_novo_id, v_empresa, v_codigo, trim(v_novo ->> 'nome'), nullif(v_novo ->> 'codigo_barras', ''), v_forn_id,
        nullif(v_novo ->> 'categoria_id', ''), v_custo,
        case when v_custo > 0 then round((coalesce(v_preco, 0) / v_custo - 1) * 100, 2) else 0 end,
        coalesce(v_preco, 0), coalesce(nullif(v_novo ->> 'unidade', ''), 'UN'), 1, 0, 1, nullif(v_novo ->> 'ncm', ''), 0, now(), now()
      );
      insert into produto_preco_historico (id, empresa_id, produto_id, preco_novo, custo_novo, origem, usuario_id)
      values (gen_random_uuid()::text, v_empresa, v_novo_id, coalesce(v_preco, 0), v_custo, 'NFE', v_usuario);
    end if;

    if coalesce(jsonb_array_length(v_item -> 'destinos'), 0) = 0 then
      raise exception 'Escolha o produto do item "%".', v_item ->> 'descricao';
    end if;

    v_raiz := null;
    for v_dest in select * from jsonb_array_elements(v_item -> 'destinos') loop
      v_qtd := (v_dest ->> 'quantidade')::numeric;
      if v_qtd is null or v_qtd <= 0 then raise exception 'Quantidade inválida no item "%".', v_item ->> 'descricao'; end if;

      select * into v_prod from produtos
      where id = coalesce(v_novo_id, v_dest ->> 'produto_id') and empresa_id = v_empresa for update;
      if not found then raise exception 'Produto do item "%" não encontrado.', v_item ->> 'descricao'; end if;
      if exists (select 1 from produtos where produto_pai_id = v_prod.id and ativo = 1) then
        raise exception 'O produto "%" tem variações: escolha em qual delas entra o estoque.', v_prod.nome;
      end if;
      if v_raiz is not null and v_raiz <> coalesce(v_prod.produto_pai_id, v_prod.id) then
        raise exception 'O item "%" foi dividido entre produtos diferentes.', v_item ->> 'descricao';
      end if;
      v_raiz := coalesce(v_prod.produto_pai_id, v_prod.id);

      if v_estoque and v_prod.controla_estoque = 1 then
        perform nfe_mover_estoque(v_empresa, v_prod.id, 'ENTRADA', v_qtd, v_custo, 'NFE', v_nota_id, v_usuario);
      end if;
      v_itens := v_itens || jsonb_build_object('produto_id', v_prod.id, 'nome', v_prod.nome, 'quantidade', v_qtd,
        'criado', v_novo_id is not null, 'custo', v_custo, 'movimentou', v_estoque and v_prod.controla_estoque = 1);
    end loop;

    -- Produto que já existia: o custo é um só para ele e as variações (é assim no cadastro); o preço é de cada um.
    -- Cada produto que muda fica anotado, para o estorno saber o valor de antes.
    if v_novo_id is null then
      select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'custo', custo::text, 'preco', preco::text, 'markup', markup::text))
      into v_antes from produtos where empresa_id = v_empresa and (id = v_raiz or produto_pai_id = v_raiz);

      if v_custo_on and v_custo > 0 then
        update produtos set custo = v_custo, updated_at = now()
        where empresa_id = v_empresa and (id = v_raiz or produto_pai_id = v_raiz) and custo is distinct from v_custo::real;
      end if;
      update produtos pr set preco = (x ->> 'preco')::numeric, updated_at = now()
      from jsonb_array_elements(coalesce(nullif(v_item -> 'precos', 'null'::jsonb), '[]'::jsonb)) x
      where pr.empresa_id = v_empresa and pr.id = x ->> 'produto_id' and (pr.id = v_raiz or pr.produto_pai_id = v_raiz)
        and (x ->> 'preco')::numeric > 0 and pr.preco is distinct from (x ->> 'preco')::real;

      for v_velho in select x from jsonb_array_elements(v_antes) x loop
        select * into v_prod from produtos where id = v_velho ->> 'id';
        continue when v_prod.custo = (v_velho ->> 'custo')::real and v_prod.preco = (v_velho ->> 'preco')::real;
        update produtos set markup = case when custo > 0 then round((preco::float8 / custo::float8 - 1)::numeric * 100, 2) else 0 end
        where id = v_prod.id returning * into v_prod;
        insert into produto_preco_historico
          (id, empresa_id, produto_id, preco_anterior, preco_novo, custo_anterior, custo_novo, markup_anterior, markup_novo, origem, usuario_id)
        values (gen_random_uuid()::text, v_empresa, v_prod.id, (v_velho ->> 'preco')::numeric, v_prod.preco::text::numeric,
          (v_velho ->> 'custo')::numeric, v_prod.custo::text::numeric, (v_velho ->> 'markup')::numeric, v_prod.markup::text::numeric, 'NFE', v_usuario);
        v_mudancas := v_mudancas || jsonb_build_object('produto_id', v_prod.id,
          'custo_anterior', v_velho ->> 'custo', 'custo_novo', v_prod.custo::text,
          'preco_anterior', v_velho ->> 'preco', 'preco_novo', v_prod.preco::text);
      end loop;
    end if;

    -- Na próxima nota deste fornecedor o item já vem casado. Em grade, guarda o produto principal.
    if coalesce(v_item ->> 'codigo_fornecedor', '') <> '' then
      insert into fornecedor_produto_codigos (empresa_id, fornecedor_doc, codigo, unidade, produto_id, fator)
      select v_empresa, v_doc_memoria, v_item ->> 'codigo_fornecedor', coalesce(v_item ->> 'unidade_nota', ''),
        case
          when v_novo_id is not null then v_novo_id
          when coalesce((v_item ->> 'grade')::boolean, false) then v_raiz
          else v_item -> 'destinos' -> 0 ->> 'produto_id'
        end,
        coalesce(nullif((v_item ->> 'fator')::numeric, 0), 1)
      on conflict (empresa_id, fornecedor_doc, codigo, unidade)
      do update set produto_id = excluded.produto_id, fator = excluded.fator, updated_at = now();
    end if;
  end loop;

  if jsonb_typeof(p -> 'contas') = 'array' and jsonb_array_length(p -> 'contas') > 0 then
    select id into v_categoria from categorias_despesa
    where empresa_id = v_empresa and lower(nome) = 'fornecedores' limit 1;
    for v_conta in select * from jsonb_array_elements(p -> 'contas') loop
      if coalesce((v_conta ->> 'valor')::numeric, 0) <= 0 or nullif(v_conta ->> 'vencimento', '') is null then
        raise exception 'Confira o valor e o vencimento das parcelas.';
      end if;
      v_conta_id := gen_random_uuid()::text;
      insert into contas_pagar (id, empresa_id, categoria_id, descricao, valor, vencimento, competencia, tipo, status, observacao)
      values (
        v_conta_id, v_empresa, v_categoria, v_conta ->> 'descricao', (v_conta ->> 'valor')::numeric,
        (v_conta ->> 'vencimento')::date, left(v_conta ->> 'vencimento', 7), 'AVULSA', 'PENDENTE',
        'Importada da NF-e, chave ' || (v_nota ->> 'chave')
      );
      v_contas := v_contas || v_conta_id;
    end loop;
  end if;

  update nfe_entradas set itens = v_itens, mudancas = v_mudancas, contas_ids = v_contas where id = v_nota_id;
  return jsonb_build_object('id', v_nota_id, 'fornecedor_id', v_forn_id, 'criados', v_criados,
    'itens', v_itens, 'alterados', jsonb_array_length(v_mudancas), 'contas', coalesce(array_length(v_contas, 1), 0));
end;
$$;

-- 5) Desfaz a importação: tira do estoque o que entrou, volta custo e preço (se ninguém mexeu depois)
--    e cancela as parcelas em aberto. Produtos e fornecedor criados continuam cadastrados.
create or replace function public.estornar_nfe_entrada(p_id text)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_empresa text := auth.jwt() ->> 'empresa_id';
  v_usuario text := auth.jwt() ->> 'sub';
  v_nota nfe_entradas%rowtype;
  v_i jsonb;
  v_prod produtos%rowtype;
  v_novo produtos%rowtype;
  v_canceladas integer;
  v_pagas integer;
begin
  if v_empresa is null or auth.jwt() ->> 'conta' is distinct from 'painel' then
    raise exception 'Sua sessão precisa ser renovada. Saia, entre de novo e repita.';
  end if;
  perform pg_advisory_xact_lock(hashtext('importar_nfe:' || v_empresa));
  select * into v_nota from nfe_entradas where id = p_id and empresa_id = v_empresa for update;
  if not found then raise exception 'Nota não encontrada.'; end if;
  if v_nota.status <> 'IMPORTADA' then raise exception 'Esta importação já foi desfeita.'; end if;

  for v_i in select x from jsonb_array_elements(v_nota.itens) x loop
    if (v_i ->> 'movimentou')::boolean
      and exists (select 1 from produtos where id = v_i ->> 'produto_id' and empresa_id = v_empresa) then
      perform nfe_mover_estoque(v_empresa, v_i ->> 'produto_id', 'SAIDA', (v_i ->> 'quantidade')::numeric,
        (v_i ->> 'custo')::numeric, 'NFE_ESTORNO', v_nota.id, v_usuario);
    end if;
  end loop;

  -- De trás para a frente: se o mesmo produto mudou duas vezes, termina no valor de antes da nota.
  -- Só volta o que ainda está como a nota deixou; alteração feita depois à mão é mantida.
  for v_i in select x from jsonb_array_elements(v_nota.mudancas) with ordinality t(x, n) order by n desc loop
    select * into v_prod from produtos where id = v_i ->> 'produto_id' and empresa_id = v_empresa for update;
    continue when not found; -- produto excluído depois da importação
    update produtos set
      custo = case when custo = (v_i ->> 'custo_novo')::real then (v_i ->> 'custo_anterior')::real else custo end,
      preco = case when preco = (v_i ->> 'preco_novo')::real then (v_i ->> 'preco_anterior')::real else preco end
    where id = v_prod.id returning * into v_novo;
    continue when v_novo.custo = v_prod.custo and v_novo.preco = v_prod.preco;
    update produtos set updated_at = now(),
      markup = case when custo > 0 then round((preco::float8 / custo::float8 - 1)::numeric * 100, 2) else 0 end
    where id = v_prod.id returning * into v_novo;
    insert into produto_preco_historico
      (id, empresa_id, produto_id, preco_anterior, preco_novo, custo_anterior, custo_novo, markup_anterior, markup_novo, origem, usuario_id)
    values (gen_random_uuid()::text, v_empresa, v_prod.id, v_prod.preco::text::numeric, v_novo.preco::text::numeric,
      v_prod.custo::text::numeric, v_novo.custo::text::numeric, v_prod.markup::text::numeric, v_novo.markup::text::numeric, 'NFE_ESTORNO', v_usuario);
  end loop;

  select count(*) into v_pagas from contas_pagar where id = any (v_nota.contas_ids) and empresa_id = v_empresa and status = 'PAGA';
  update contas_pagar set status = 'CANCELADA', updated_at = now()
  where id = any (v_nota.contas_ids) and empresa_id = v_empresa and status = 'PENDENTE';
  get diagnostics v_canceladas = row_count;

  update nfe_entradas set status = 'ESTORNADA', estornada_em = now(), estornada_por = v_usuario where id = v_nota.id;
  return jsonb_build_object('contas_canceladas', v_canceladas, 'contas_pagas', v_pagas);
end;
$$;

revoke all on function public.importar_nfe_entrada(jsonb) from public, anon;
revoke all on function public.estornar_nfe_entrada(text) from public, anon;
revoke all on function public.nfe_mover_estoque(text, text, text, numeric, numeric, text, text, text) from public, anon;
grant execute on function public.importar_nfe_entrada(jsonb) to authenticated;
grant execute on function public.estornar_nfe_entrada(text) to authenticated;
grant execute on function public.nfe_mover_estoque(text, text, text, numeric, numeric, text, text, text) to authenticated;

commit;

notify pgrst, 'reload schema';
