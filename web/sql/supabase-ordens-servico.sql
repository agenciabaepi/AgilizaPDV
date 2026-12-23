-- =============================================================================
-- Agiliza PDV — Módulo de Ordens de Serviço (OS)
--
-- Rode inteiro no SQL Editor do Supabase. Pode rodar mais de uma vez.
-- Não altera nenhuma tabela existente. O módulo nasce DESLIGADO em todas as lojas:
-- o admin liga em Configurações › Ordens de serviço.
--
-- Segurança: tudo isolado por empresa pelo token do painel (auth.jwt() ->> 'empresa_id').
-- A chave pública (anon) só alcança as duas funções da página de acompanhamento do cliente,
-- que exigem o código secreto do link. Status, totais, estoque e pagamentos só mudam pelas
-- funções abaixo (cada uma é uma transação: ou grava tudo, ou nada).
-- =============================================================================

-- ── Quem está chamando ──────────────────────────────────────────────────────

create or replace function public.os_empresa_atual()
returns text language plpgsql stable set search_path = public as $$
declare v text := nullif(auth.jwt() ->> 'empresa_id', '');
begin
  if v is null then
    raise exception 'Sessão expirada. Saia e entre novamente no painel.';
  end if;
  return v;
end $$;

-- ── Tabelas ─────────────────────────────────────────────────────────────────

create table if not exists public.os_config (
  empresa_id text primary key references public.empresas(id) on delete cascade,
  ativo boolean not null default false,
  proximo_numero integer not null default 1 check (proximo_numero > 0),
  -- [{ id, nome, cor, etapa, ativo }] — nome/cor/ordem são livres; a etapa define o comportamento.
  status jsonb not null default '[
    {"id":"recebida","nome":"Recebida","cor":"#2563eb","etapa":"ABERTA","ativo":true},
    {"id":"diagnostico","nome":"Em diagnóstico","cor":"#7c3aed","etapa":"ABERTA","ativo":true},
    {"id":"orcamento","nome":"Aguardando aprovação","cor":"#d97706","etapa":"ORCAMENTO","ativo":true},
    {"id":"aprovada","nome":"Aprovada","cor":"#0891b2","etapa":"EXECUCAO","ativo":true},
    {"id":"aguardando_peca","nome":"Aguardando peça","cor":"#db2777","etapa":"EXECUCAO","ativo":true},
    {"id":"execucao","nome":"Em execução","cor":"#4f46e5","etapa":"EXECUCAO","ativo":true},
    {"id":"pronta","nome":"Pronta para retirada","cor":"#16a34a","etapa":"PRONTA","ativo":true},
    {"id":"entregue","nome":"Entregue","cor":"#475569","etapa":"ENTREGUE","ativo":true},
    {"id":"sem_conserto","nome":"Sem conserto / reprovada","cor":"#b45309","etapa":"CANCELADA","ativo":true},
    {"id":"cancelada","nome":"Cancelada","cor":"#dc2626","etapa":"CANCELADA","ativo":true}
  ]'::jsonb check (jsonb_typeof(status) = 'array'),
  segmento text not null default 'geral',
  rotulo_equipamento text not null default 'Equipamento',
  rotulo_serie text not null default 'Nº de série',
  tipos_equipamento jsonb not null default '[]'::jsonb,
  checklist jsonb not null default '[]'::jsonb,
  garantia_dias integer not null default 90 check (garantia_dias between 0 and 3650),
  validade_orcamento_dias integer not null default 10 check (validade_orcamento_dias between 1 and 365),
  termos_entrada text not null default '',
  termos_garantia text not null default '',
  mensagens jsonb not null default '{}'::jsonb,
  imprimir_fotos boolean not null default true,
  imprimir_duas_vias boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.os_servicos (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 200),
  preco numeric(12, 2) not null default 0 check (preco >= 0),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists os_servicos_empresa_idx on public.os_servicos (empresa_id, nome);

create table if not exists public.ordens_servico (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null references public.empresas(id) on delete cascade,
  numero integer not null,
  -- Código do link de acompanhamento (122 bits aleatórios).
  token_publico text not null unique default replace(gen_random_uuid()::text, '-', ''),

  status_id text not null,
  etapa text not null check (etapa in ('ABERTA','ORCAMENTO','EXECUCAO','PRONTA','ENTREGUE','CANCELADA')),
  prioridade text not null default 'NORMAL' check (prioridade in ('BAIXA','NORMAL','ALTA','URGENTE')),

  -- Dados do cliente copiados na abertura: a OS impressa não muda se o cadastro mudar.
  cliente_id text,
  cliente_nome text not null check (char_length(cliente_nome) between 1 and 200),
  cliente_telefone text,
  cliente_documento text,
  cliente_email text,
  cliente_endereco text,

  equipamento_tipo text not null check (char_length(equipamento_tipo) between 1 and 80),
  equipamento_marca text,
  equipamento_modelo text,
  equipamento_serie text,
  equipamento_cor text,
  equipamento_senha text,
  acessorios text,
  condicoes text,
  -- [{ item, situacao: 'OK' | 'DEFEITO' | 'NAO_TESTADO' }]
  checklist jsonb not null default '[]'::jsonb,

  defeito_relatado text not null check (char_length(defeito_relatado) between 1 and 4000),
  laudo_tecnico text,
  observacoes text,
  observacoes_internas text,

  tecnico_id text,
  atendente_id text,
  previsao_entrega timestamptz,

  total_servicos numeric(12, 2) not null default 0,
  total_pecas numeric(12, 2) not null default 0,
  desconto numeric(12, 2) not null default 0 check (desconto >= 0),
  total numeric(12, 2) not null default 0,
  total_pago numeric(12, 2) not null default 0,

  orcamento_status text not null default 'NAO_ENVIADO'
    check (orcamento_status in ('NAO_ENVIADO','PENDENTE','APROVADO','REPROVADO')),
  orcamento_validade date,
  orcamento_respondido_em timestamptz,
  orcamento_respondido_por text,
  orcamento_valor_aprovado numeric(12, 2),

  garantia_dias integer not null default 90 check (garantia_dias between 0 and 3650),
  garantia_ate date,
  os_origem_id uuid references public.ordens_servico(id) on delete set null,
  estoque_baixado boolean not null default false,

  created_at timestamptz not null default now(),
  concluida_em timestamptz,
  entregue_em timestamptz,
  cancelada_em timestamptz,
  updated_at timestamptz not null default now(),
  unique (empresa_id, numero)
);
create index if not exists ordens_servico_etapa_idx on public.ordens_servico (empresa_id, etapa, created_at desc);
create index if not exists ordens_servico_cliente_idx on public.ordens_servico (empresa_id, cliente_id);
create index if not exists ordens_servico_serie_idx on public.ordens_servico (empresa_id, equipamento_serie);

create table if not exists public.os_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null,
  os_id uuid not null references public.ordens_servico(id) on delete cascade,
  tipo text not null check (tipo in ('SERVICO','PECA')),
  produto_id text,
  descricao text not null check (char_length(descricao) between 1 and 300),
  quantidade numeric(12, 3) not null default 1 check (quantidade > 0),
  preco_unitario numeric(12, 2) not null default 0 check (preco_unitario >= 0),
  desconto numeric(12, 2) not null default 0 check (desconto >= 0),
  custo_unitario numeric(12, 4) not null default 0,
  total numeric(12, 2) generated always as (round(quantidade * preco_unitario - desconto, 2)) stored,
  created_at timestamptz not null default now(),
  check (desconto <= quantidade * preco_unitario)
);
create index if not exists os_itens_os_idx on public.os_itens (os_id, created_at);

create table if not exists public.os_pagamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null,
  os_id uuid not null references public.ordens_servico(id) on delete cascade,
  forma text not null check (forma in ('DINHEIRO','PIX','DEBITO','CREDITO','OUTROS')),
  valor numeric(12, 2) not null check (valor > 0),
  observacao text,
  caixa_id text,
  usuario_nome text,
  created_at timestamptz not null default now(),
  estornado_em timestamptz,
  estornado_por text
);
create index if not exists os_pagamentos_os_idx on public.os_pagamentos (os_id, created_at);

create table if not exists public.os_anexos (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null,
  os_id uuid not null references public.ordens_servico(id) on delete cascade,
  momento text not null check (momento in ('ENTRADA','EXECUCAO','SAIDA')),
  tipo text not null check (tipo in ('FOTO','VIDEO','DOCUMENTO','ASSINATURA')),
  caminho text not null unique,
  nome text not null default '',
  legenda text check (legenda is null or char_length(legenda) <= 200),
  tamanho integer,
  created_at timestamptz not null default now()
);
create index if not exists os_anexos_os_idx on public.os_anexos (os_id, created_at);

create table if not exists public.os_historico (
  id bigint generated always as identity primary key,
  empresa_id text not null,
  os_id uuid not null references public.ordens_servico(id) on delete cascade,
  tipo text not null check (tipo in ('CRIACAO','STATUS','ORCAMENTO','PAGAMENTO','DADOS','ANEXO','NOTA')),
  descricao text not null check (char_length(descricao) between 1 and 2000),
  cor text,
  -- Aparece na linha do tempo do cliente (página de acompanhamento).
  publico boolean not null default false,
  usuario_nome text,
  created_at timestamptz not null default now()
);
create index if not exists os_historico_os_idx on public.os_historico (os_id, id desc);

-- ── Permissões (RLS) ────────────────────────────────────────────────────────

alter table public.os_config enable row level security;
alter table public.os_servicos enable row level security;
alter table public.ordens_servico enable row level security;
alter table public.os_itens enable row level security;
alter table public.os_pagamentos enable row level security;
alter table public.os_anexos enable row level security;
alter table public.os_historico enable row level security;

revoke all on public.os_config, public.os_servicos, public.ordens_servico, public.os_itens,
  public.os_pagamentos, public.os_anexos, public.os_historico from anon, authenticated;

-- Configuração: todos da loja leem; só o admin grava.
drop policy if exists os_config_ler on public.os_config;
create policy os_config_ler on public.os_config for select to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id');
drop policy if exists os_config_criar on public.os_config;
create policy os_config_criar on public.os_config for insert to authenticated
  with check (empresa_id = auth.jwt() ->> 'empresa_id' and lower(auth.jwt() ->> 'app_role') = 'admin');
drop policy if exists os_config_alterar on public.os_config;
create policy os_config_alterar on public.os_config for update to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id' and lower(auth.jwt() ->> 'app_role') = 'admin')
  with check (empresa_id = auth.jwt() ->> 'empresa_id' and lower(auth.jwt() ->> 'app_role') = 'admin');
grant select, insert, update on public.os_config to authenticated;

drop policy if exists os_servicos_da_empresa on public.os_servicos;
create policy os_servicos_da_empresa on public.os_servicos for all to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id')
  with check (empresa_id = auth.jwt() ->> 'empresa_id');
grant select, insert, update, delete on public.os_servicos to authenticated;

-- OS: criada por os_criar; status, totais e estoque só pelas funções. Não existe excluir (cancela-se).
drop policy if exists ordens_servico_ler on public.ordens_servico;
create policy ordens_servico_ler on public.ordens_servico for select to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id');
drop policy if exists ordens_servico_alterar on public.ordens_servico;
create policy ordens_servico_alterar on public.ordens_servico for update to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id')
  with check (empresa_id = auth.jwt() ->> 'empresa_id');
grant select on public.ordens_servico to authenticated;
grant update (
  prioridade, cliente_id, cliente_nome, cliente_telefone, cliente_documento, cliente_email, cliente_endereco,
  equipamento_tipo, equipamento_marca, equipamento_modelo, equipamento_serie, equipamento_cor, equipamento_senha,
  acessorios, condicoes, checklist, defeito_relatado, laudo_tecnico, observacoes, observacoes_internas,
  tecnico_id, previsao_entrega, desconto, orcamento_validade, garantia_dias
) on public.ordens_servico to authenticated;

drop policy if exists os_itens_da_empresa on public.os_itens;
create policy os_itens_da_empresa on public.os_itens for all to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id')
  with check (empresa_id = auth.jwt() ->> 'empresa_id');
grant select, insert, delete on public.os_itens to authenticated;
grant update (descricao, quantidade, preco_unitario, desconto) on public.os_itens to authenticated;

drop policy if exists os_pagamentos_ler on public.os_pagamentos;
create policy os_pagamentos_ler on public.os_pagamentos for select to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id');
grant select on public.os_pagamentos to authenticated;

drop policy if exists os_anexos_da_empresa on public.os_anexos;
create policy os_anexos_da_empresa on public.os_anexos for all to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id')
  with check (
    empresa_id = auth.jwt() ->> 'empresa_id'
    and caminho like (auth.jwt() ->> 'empresa_id') || '/%'
    and exists (select 1 from public.ordens_servico o where o.id = os_id)
  );
grant select, insert, delete on public.os_anexos to authenticated;
grant update (legenda) on public.os_anexos to authenticated;

drop policy if exists os_historico_ler on public.os_historico;
create policy os_historico_ler on public.os_historico for select to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id');
grant select on public.os_historico to authenticated;

-- ── Funções internas ────────────────────────────────────────────────────────

create or replace function public.os_usuario_nome()
returns text language sql stable security definer set search_path = public as $$
  select nome from usuarios where id = auth.jwt() ->> 'sub' and empresa_id = auth.jwt() ->> 'empresa_id'
$$;

create or replace function public.os_registrar_evento(
  p_os uuid, p_tipo text, p_descricao text, p_publico boolean default false, p_cor text default null, p_usuario text default null
) returns void language sql security definer set search_path = public as $$
  insert into os_historico (empresa_id, os_id, tipo, descricao, publico, cor, usuario_nome)
  select o.empresa_id, o.id, p_tipo, left(p_descricao, 2000), p_publico, p_cor, coalesce(p_usuario, os_usuario_nome())
  from ordens_servico o where o.id = p_os
$$;

-- Itens: só mudam enquanto a OS está aberta/orçamento/execução, e o total da OS acompanha.
create or replace function public.os_itens_antes()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_os uuid;
  o record;
begin
  -- "if" em vez de "case": NEW não existe no DELETE e OLD não existe no INSERT.
  if tg_op = 'DELETE' then v_os := old.os_id; else v_os := new.os_id; end if;
  select empresa_id, etapa into o from ordens_servico where id = v_os for update;
  if not found then
    if tg_op = 'DELETE' then return old; end if; -- a própria OS está sendo apagada (exclusão da empresa)
    raise exception 'Ordem de serviço não encontrada.';
  end if;
  if o.etapa not in ('ABERTA','ORCAMENTO','EXECUCAO') then
    raise exception 'Para alterar os itens, volte a OS para execução.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.empresa_id is distinct from o.empresa_id then
    raise exception 'Ordem de serviço não encontrada.';
  end if;
  if tg_op = 'INSERT' then
    new.custo_unitario := 0;
    if new.produto_id is not null then
      if new.tipo <> 'PECA' then raise exception 'Serviço não pode ter produto vinculado.'; end if;
      select coalesce(custo, 0) into new.custo_unitario
      from produtos where id = new.produto_id and empresa_id = o.empresa_id;
      if not found then raise exception 'Produto não encontrado.'; end if;
    end if;
  end if;
  return new;
end $$;

create or replace function public.os_itens_depois()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_os uuid;
begin
  if tg_op = 'DELETE' then v_os := old.os_id; else v_os := new.os_id; end if;
  update ordens_servico o set
    total_servicos = coalesce((select sum(total) from os_itens where os_id = v_os and tipo = 'SERVICO'), 0),
    total_pecas = coalesce((select sum(total) from os_itens where os_id = v_os and tipo = 'PECA'), 0)
  where o.id = v_os;
  return null;
end $$;

drop trigger if exists os_itens_antes on public.os_itens;
create trigger os_itens_antes before insert or update or delete on public.os_itens
  for each row execute function public.os_itens_antes();
drop trigger if exists os_itens_depois on public.os_itens;
create trigger os_itens_depois after insert or update or delete on public.os_itens
  for each row execute function public.os_itens_depois();

-- Total sempre calculado no banco; mudanças importantes entram no histórico.
create or replace function public.ordens_servico_antes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.desconto is distinct from old.desconto then
    if old.etapa in ('ENTREGUE','CANCELADA') then
      raise exception 'Não é possível mudar o desconto de uma OS encerrada.';
    end if;
    if new.desconto > new.total_servicos + new.total_pecas then
      raise exception 'O desconto não pode ser maior que o total dos itens.';
    end if;
  end if;
  -- Remover itens pode deixar o desconto maior que a soma: ele desce junto.
  new.desconto := least(new.desconto, new.total_servicos + new.total_pecas);
  new.total := new.total_servicos + new.total_pecas - new.desconto;
  if tg_op = 'UPDATE' and new.garantia_dias is distinct from old.garantia_dias and new.entregue_em is not null then
    new.garantia_ate := case when new.garantia_dias > 0
      then (new.entregue_em at time zone 'America/Sao_Paulo')::date + new.garantia_dias end;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.ordens_servico_depois()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_nome text;
begin
  if new.tecnico_id is distinct from old.tecnico_id then
    select nome into v_nome from usuarios where id = new.tecnico_id and empresa_id = new.empresa_id;
    perform os_registrar_evento(new.id, 'DADOS', 'Técnico responsável: ' || coalesce(v_nome, 'nenhum'));
  end if;
  if new.previsao_entrega is distinct from old.previsao_entrega then
    perform os_registrar_evento(new.id, 'DADOS', 'Previsão de entrega: ' ||
      coalesce(to_char(new.previsao_entrega at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), 'sem previsão'));
  end if;
  if new.desconto is distinct from old.desconto then
    perform os_registrar_evento(new.id, 'DADOS', 'Desconto alterado para R$ ' || replace(new.desconto::text, '.', ','));
  end if;
  if new.laudo_tecnico is distinct from old.laudo_tecnico then
    perform os_registrar_evento(new.id, 'DADOS', 'Laudo técnico atualizado');
  end if;
  if (new.equipamento_tipo, new.equipamento_marca, new.equipamento_modelo, new.equipamento_serie, new.defeito_relatado,
      new.cliente_nome, new.cliente_documento, new.checklist, new.condicoes, new.acessorios)
     is distinct from
     (old.equipamento_tipo, old.equipamento_marca, old.equipamento_modelo, old.equipamento_serie, old.defeito_relatado,
      old.cliente_nome, old.cliente_documento, old.checklist, old.condicoes, old.acessorios) then
    perform os_registrar_evento(new.id, 'DADOS', 'Dados de entrada da OS alterados');
  end if;
  return null;
end $$;

drop trigger if exists ordens_servico_antes on public.ordens_servico;
create trigger ordens_servico_antes before insert or update on public.ordens_servico
  for each row execute function public.ordens_servico_antes();
drop trigger if exists ordens_servico_depois on public.ordens_servico;
create trigger ordens_servico_depois after update on public.ordens_servico
  for each row execute function public.ordens_servico_depois();

create or replace function public.os_anexos_removido()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform os_registrar_evento(old.os_id, 'ANEXO', 'Anexo removido: ' || coalesce(nullif(old.nome, ''), lower(old.tipo)));
  return null;
end $$;
drop trigger if exists os_anexos_removido on public.os_anexos;
create trigger os_anexos_removido after delete on public.os_anexos
  for each row execute function public.os_anexos_removido();

-- Baixa (SAIDA) ou devolução (DEVOLUCAO) das peças, com a mesma regra de saldo do PDV.
create or replace function public.os_movimentar_estoque(p_os uuid, p_tipo text)
returns void language plpgsql security definer set search_path = public as $$
declare
  o record;
  i record;
begin
  select id, empresa_id into o from ordens_servico where id = p_os;
  for i in
    select it.produto_id, sum(it.quantidade) as qtd, p.custo
    from os_itens it
    join produtos p on p.id = it.produto_id and p.empresa_id = o.empresa_id
    where it.os_id = p_os and it.tipo = 'PECA' and coalesce(p.controla_estoque, 0) = 1
    group by it.produto_id, p.custo
    order by it.produto_id
  loop
    insert into estoque_movimentos (
      id, empresa_id, produto_id, tipo, quantidade, custo_unitario, referencia_tipo, referencia_id, usuario_id, created_at
    ) values (
      gen_random_uuid()::text, o.empresa_id, i.produto_id, p_tipo, i.qtd, coalesce(i.custo, 0),
      'OS', p_os::text, auth.jwt() ->> 'sub', now()
    );
    update produtos set estoque_atual = (
      select coalesce(sum(case tipo
        when 'ENTRADA' then quantidade when 'DEVOLUCAO' then quantidade
        when 'SAIDA' then -quantidade when 'AJUSTE' then quantidade else 0 end), 0)
      from estoque_movimentos where empresa_id = o.empresa_id and produto_id = i.produto_id
    ) where id = i.produto_id and empresa_id = o.empresa_id;
  end loop;
end $$;

-- Troca de status e tudo que ela provoca. Usada pelo painel e pela aprovação do cliente.
create or replace function public.os_aplicar_status(p_os uuid, p_status_id text, p_observacao text, p_usuario text)
returns void language plpgsql security definer set search_path = public as $$
declare
  o ordens_servico%rowtype;
  c os_config%rowtype;
  s jsonb;
  v_etapa text;
  v_encerra_servico boolean;
begin
  select * into o from ordens_servico where id = p_os for update;
  select * into c from os_config where empresa_id = o.empresa_id;
  select x into s from jsonb_array_elements(c.status) x where x ->> 'id' = p_status_id;
  if s is null then raise exception 'Status não encontrado.'; end if;
  if o.status_id = p_status_id then return; end if;
  v_etapa := s ->> 'etapa';
  v_encerra_servico := v_etapa in ('PRONTA','ENTREGUE');

  if v_encerra_servico and not o.estoque_baixado then
    perform os_movimentar_estoque(p_os, 'SAIDA');
  elsif not v_encerra_servico and o.estoque_baixado then
    perform os_movimentar_estoque(p_os, 'DEVOLUCAO');
  end if;

  if v_etapa = 'EXECUCAO' and o.orcamento_status = 'PENDENTE' then
    o.orcamento_status := 'APROVADO';
    o.orcamento_respondido_em := now();
    o.orcamento_respondido_por := coalesce(p_usuario, os_usuario_nome()) || ' (balcão)';
    o.orcamento_valor_aprovado := o.total;
    perform os_registrar_evento(p_os, 'ORCAMENTO',
      'Orçamento de R$ ' || replace(o.total::text, '.', ',') || ' aprovado no balcão', true, '#16a34a', p_usuario);
  end if;

  update ordens_servico set
    status_id = p_status_id,
    etapa = v_etapa,
    estoque_baixado = v_encerra_servico,
    orcamento_status = case when v_etapa = 'ORCAMENTO' then 'PENDENTE' else o.orcamento_status end,
    orcamento_validade = case when v_etapa = 'ORCAMENTO'
      then greatest(orcamento_validade, (now() at time zone 'America/Sao_Paulo')::date + c.validade_orcamento_dias)
      else orcamento_validade end,
    orcamento_respondido_em = case when v_etapa = 'ORCAMENTO' then null else o.orcamento_respondido_em end,
    orcamento_respondido_por = case when v_etapa = 'ORCAMENTO' then null else o.orcamento_respondido_por end,
    orcamento_valor_aprovado = case when v_etapa = 'ORCAMENTO' then null else o.orcamento_valor_aprovado end,
    concluida_em = case when v_encerra_servico then coalesce(concluida_em, now()) end,
    entregue_em = case when v_etapa = 'ENTREGUE' then now() end,
    garantia_ate = case when v_etapa = 'ENTREGUE' and garantia_dias > 0
      then (now() at time zone 'America/Sao_Paulo')::date + garantia_dias end,
    cancelada_em = case when v_etapa = 'CANCELADA' then coalesce(cancelada_em, now()) end
  where id = p_os;

  perform os_registrar_evento(p_os, 'STATUS', s ->> 'nome', true, s ->> 'cor', p_usuario);
  -- A observação é da equipe: fica fora da página do cliente.
  if nullif(trim(p_observacao), '') is not null then
    perform os_registrar_evento(p_os, 'NOTA', trim(p_observacao), false, null, p_usuario);
  end if;
end $$;

-- ── Funções chamadas pelo painel ────────────────────────────────────────────

create or replace function public.os_criar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_empresa text := os_empresa_atual();
  c os_config%rowtype;
  s jsonb;
  v_origem uuid := nullif(p ->> 'os_origem_id', '')::uuid;
  v_id uuid;
begin
  -- Trava a linha da loja: duas OS abertas juntas não pegam o mesmo número.
  select * into c from os_config where empresa_id = v_empresa for update;
  if not found or not c.ativo then
    raise exception 'O módulo de ordens de serviço não está ativado nesta loja.';
  end if;
  select x into s from jsonb_array_elements(c.status) with ordinality t(x, n)
  where x ->> 'etapa' = 'ABERTA' and coalesce((x ->> 'ativo')::boolean, true) order by n limit 1;
  if s is null then raise exception 'Cadastre ao menos um status na etapa "Aberta".'; end if;
  if v_origem is not null and not exists (select 1 from ordens_servico where id = v_origem and empresa_id = v_empresa) then
    raise exception 'OS de origem não encontrada.';
  end if;
  if nullif(p ->> 'cliente_id', '') is not null
     and not exists (select 1 from clientes where id = p ->> 'cliente_id' and empresa_id = v_empresa) then
    raise exception 'Cliente não encontrado.';
  end if;

  insert into ordens_servico (
    empresa_id, numero, status_id, etapa, prioridade,
    cliente_id, cliente_nome, cliente_telefone, cliente_documento, cliente_email, cliente_endereco,
    equipamento_tipo, equipamento_marca, equipamento_modelo, equipamento_serie, equipamento_cor, equipamento_senha,
    acessorios, condicoes, checklist, defeito_relatado, observacoes, observacoes_internas,
    tecnico_id, atendente_id, previsao_entrega, garantia_dias, os_origem_id
  ) values (
    v_empresa,
    greatest(c.proximo_numero, coalesce((select max(numero) + 1 from ordens_servico where empresa_id = v_empresa), 1)),
    s ->> 'id', 'ABERTA', coalesce(nullif(p ->> 'prioridade', ''), 'NORMAL'),
    nullif(p ->> 'cliente_id', ''), trim(p ->> 'cliente_nome'), nullif(trim(p ->> 'cliente_telefone'), ''),
    nullif(trim(p ->> 'cliente_documento'), ''), nullif(trim(p ->> 'cliente_email'), ''), nullif(trim(p ->> 'cliente_endereco'), ''),
    trim(p ->> 'equipamento_tipo'), nullif(trim(p ->> 'equipamento_marca'), ''), nullif(trim(p ->> 'equipamento_modelo'), ''),
    nullif(trim(p ->> 'equipamento_serie'), ''), nullif(trim(p ->> 'equipamento_cor'), ''), nullif(trim(p ->> 'equipamento_senha'), ''),
    nullif(trim(p ->> 'acessorios'), ''), nullif(trim(p ->> 'condicoes'), ''), coalesce(p -> 'checklist', '[]'::jsonb),
    trim(p ->> 'defeito_relatado'), nullif(trim(p ->> 'observacoes'), ''), nullif(trim(p ->> 'observacoes_internas'), ''),
    nullif(p ->> 'tecnico_id', ''), auth.jwt() ->> 'sub', nullif(p ->> 'previsao_entrega', '')::timestamptz,
    coalesce(nullif(p ->> 'garantia_dias', '')::integer, c.garantia_dias), v_origem
  ) returning id into v_id;

  update os_config set proximo_numero = (select numero + 1 from ordens_servico where id = v_id) where empresa_id = v_empresa;
  perform os_registrar_evento(v_id, 'CRIACAO',
    case when v_origem is null then 'Ordem de serviço aberta' else 'Retorno em garantia aberto' end, true, s ->> 'cor');
  return v_id;
end $$;

create or replace function public.os_mudar_status(p_os uuid, p_status_id text, p_observacao text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from ordens_servico where id = p_os and empresa_id = os_empresa_atual();
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;
  perform os_aplicar_status(p_os, p_status_id, p_observacao, null);
end $$;

create or replace function public.os_reprovar_orcamento(p_os uuid, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  update ordens_servico set orcamento_status = 'REPROVADO', orcamento_respondido_em = now(),
    orcamento_respondido_por = os_usuario_nome() || ' (balcão)', orcamento_valor_aprovado = null
  where id = p_os and empresa_id = os_empresa_atual() and etapa = 'ORCAMENTO' and orcamento_status = 'PENDENTE';
  if not found then raise exception 'Este orçamento não está aguardando resposta.'; end if;
  perform os_registrar_evento(p_os, 'ORCAMENTO',
    'Orçamento reprovado no balcão' || coalesce(': ' || nullif(trim(p_motivo), ''), ''), false, '#dc2626');
end $$;

create or replace function public.os_adicionar_nota(p_os uuid, p_texto text, p_publico boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from ordens_servico where id = p_os and empresa_id = os_empresa_atual();
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;
  if nullif(trim(p_texto), '') is null then raise exception 'Escreva a anotação.'; end if;
  perform os_registrar_evento(p_os, 'NOTA', trim(p_texto), coalesce(p_publico, false));
end $$;

-- Dinheiro entra como SUPRIMENTO no caixa aberto; o caixa fecha com o valor certo na gaveta.
create or replace function public.os_registrar_pagamento(p_os uuid, p_forma text, p_valor numeric, p_observacao text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  o record;
  v_caixa text;
  v_id uuid;
  v_valor numeric(12, 2) := round(p_valor, 2);
begin
  select * into o from ordens_servico where id = p_os and empresa_id = os_empresa_atual() for update;
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;
  if o.etapa = 'CANCELADA' then raise exception 'OS cancelada não recebe pagamento.'; end if;
  if v_valor is null or v_valor <= 0 then raise exception 'Informe o valor do pagamento.'; end if;
  -- Antes do orçamento fechado o total ainda é zero: aceita sinal. Depois, não passa do saldo.
  if o.total > 0 and v_valor > o.total - o.total_pago then
    raise exception 'O valor é maior que o saldo da OS (R$ %).', replace(greatest(o.total - o.total_pago, 0)::text, '.', ',');
  end if;
  if p_forma = 'DINHEIRO' then
    select id into v_caixa from caixas where empresa_id = o.empresa_id and status = 'ABERTO' order by aberto_em desc limit 1;
    if v_caixa is null then raise exception 'Abra o caixa para receber em dinheiro.'; end if;
    insert into caixa_movimentos (id, empresa_id, caixa_id, tipo, valor, motivo, usuario_id, created_at)
    values (gen_random_uuid()::text, o.empresa_id, v_caixa, 'SUPRIMENTO', v_valor,
      'Recebimento OS nº ' || o.numero, auth.jwt() ->> 'sub', now());
  end if;
  insert into os_pagamentos (empresa_id, os_id, forma, valor, observacao, caixa_id, usuario_nome)
  values (o.empresa_id, p_os, p_forma, v_valor, nullif(trim(p_observacao), ''), v_caixa, os_usuario_nome())
  returning id into v_id;
  update ordens_servico set total_pago = total_pago + v_valor where id = p_os;
  perform os_registrar_evento(p_os, 'PAGAMENTO', 'Pagamento de R$ ' || replace(v_valor::text, '.', ',') || ' (' || lower(p_forma) || ')');
  return v_id;
end $$;

create or replace function public.os_estornar_pagamento(p_pagamento uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  g record;
  v_os uuid;
  v_numero integer;
  v_caixa text;
begin
  if lower(coalesce(auth.jwt() ->> 'app_role', '')) not in ('admin', 'gerente') then
    raise exception 'Somente admin ou gerente pode estornar pagamento.';
  end if;
  select os_id into v_os from os_pagamentos where id = p_pagamento and empresa_id = os_empresa_atual();
  if v_os is null then raise exception 'Pagamento não encontrado.'; end if;
  select numero into v_numero from ordens_servico where id = v_os for update;
  select * into g from os_pagamentos where id = p_pagamento for update;
  if g.estornado_em is not null then raise exception 'Este pagamento já foi estornado.'; end if;
  if g.forma = 'DINHEIRO' then
    select id into v_caixa from caixas where empresa_id = g.empresa_id and status = 'ABERTO' order by aberto_em desc limit 1;
    if v_caixa is null then raise exception 'Abra o caixa para devolver o dinheiro.'; end if;
    insert into caixa_movimentos (id, empresa_id, caixa_id, tipo, valor, motivo, usuario_id, created_at)
    values (gen_random_uuid()::text, g.empresa_id, v_caixa, 'SANGRIA', g.valor,
      'Estorno OS nº ' || v_numero, auth.jwt() ->> 'sub', now());
  end if;
  update os_pagamentos set estornado_em = now(), estornado_por = os_usuario_nome() where id = p_pagamento;
  update ordens_servico set total_pago = total_pago - g.valor where id = v_os;
  perform os_registrar_evento(v_os, 'PAGAMENTO', 'Pagamento de R$ ' || replace(g.valor::text, '.', ',') || ' estornado');
end $$;

-- ── Página do cliente (sem login, só com o código do link) ──────────────────

create or replace function public.os_publica(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  o ordens_servico%rowtype;
  c os_config%rowtype;
begin
  if char_length(coalesce(p_token, '')) <> 32 then return null; end if;
  select * into o from ordens_servico where token_publico = p_token;
  if not found then return null; end if;
  select * into c from os_config where empresa_id = o.empresa_id;
  -- De propósito fora daqui: senha do aparelho, observações internas, documento, telefone e endereço do cliente.
  return jsonb_build_object(
    'loja', (select jsonb_build_object('nome', e.nome, 'logo', ec.logo, 'telefone', ec.telefone, 'endereco', ec.endereco)
             from empresas e left join empresas_config ec on ec.empresa_id = e.id where e.id = o.empresa_id),
    'numero', o.numero,
    'cliente', split_part(o.cliente_nome, ' ', 1),
    'etapa', o.etapa,
    'status', (select jsonb_build_object('nome', x ->> 'nome', 'cor', x ->> 'cor')
               from jsonb_array_elements(c.status) x where x ->> 'id' = o.status_id),
    'equipamento', concat_ws(' ', o.equipamento_tipo, o.equipamento_marca, o.equipamento_modelo),
    'defeito_relatado', o.defeito_relatado,
    'laudo_tecnico', case when o.etapa <> 'ABERTA' then o.laudo_tecnico end,
    'created_at', o.created_at,
    'previsao_entrega', o.previsao_entrega,
    'entregue_em', o.entregue_em,
    'garantia_ate', o.garantia_ate,
    'orcamento_status', o.orcamento_status,
    'orcamento_validade', o.orcamento_validade,
    'orcamento_expirado', coalesce(o.orcamento_validade < (now() at time zone 'America/Sao_Paulo')::date, false),
    'termos_garantia', c.termos_garantia,
    -- Enquanto o orçamento está sendo montado, o cliente não vê valores pela metade.
    'itens', case when o.etapa = 'ABERTA' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('tipo', i.tipo, 'descricao', i.descricao, 'quantidade', i.quantidade, 'total', i.total)
        order by i.tipo desc, i.created_at) from os_itens i where i.os_id = o.id), '[]'::jsonb) end,
    'desconto', case when o.etapa = 'ABERTA' then 0 else o.desconto end,
    'total', case when o.etapa = 'ABERTA' then 0 else o.total end,
    'total_pago', o.total_pago,
    'historico', coalesce((
      select jsonb_agg(jsonb_build_object('descricao', h.descricao, 'cor', h.cor, 'created_at', h.created_at) order by h.id desc)
      from os_historico h where h.os_id = o.id and h.publico), '[]'::jsonb)
  );
end $$;

-- p_total é o valor que o cliente viu: se a loja mudou o orçamento no meio, ele revê antes de aprovar.
create or replace function public.os_publica_responder(p_token text, p_aprovado boolean, p_nome text, p_total numeric, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  o ordens_servico%rowtype;
  v_nome text := left(trim(coalesce(p_nome, '')), 80);
  v_status text;
begin
  if char_length(coalesce(p_token, '')) <> 32 then raise exception 'Link inválido.'; end if;
  select * into o from ordens_servico where token_publico = p_token for update;
  if not found then raise exception 'Link inválido.'; end if;
  if o.etapa <> 'ORCAMENTO' or o.orcamento_status <> 'PENDENTE' then
    raise exception 'Este orçamento já foi respondido ou não está mais disponível.';
  end if;
  if o.orcamento_validade < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Este orçamento venceu. Fale com a loja para atualizar.';
  end if;
  if char_length(v_nome) < 3 then raise exception 'Informe seu nome completo.'; end if;
  if p_total is distinct from o.total then
    raise exception 'O orçamento foi atualizado pela loja. Recarregue a página para ver o valor atual.';
  end if;

  update ordens_servico set
    orcamento_status = case when p_aprovado then 'APROVADO' else 'REPROVADO' end,
    orcamento_respondido_em = now(),
    orcamento_respondido_por = v_nome || ' (pelo link)',
    orcamento_valor_aprovado = case when p_aprovado then o.total end
  where id = o.id;

  if p_aprovado then
    perform os_registrar_evento(o.id, 'ORCAMENTO',
      'Orçamento de R$ ' || replace(o.total::text, '.', ',') || ' aprovado pelo cliente', true, '#16a34a', v_nome);
    select x ->> 'id' into v_status
    from os_config c, jsonb_array_elements(c.status) with ordinality t(x, n)
    where c.empresa_id = o.empresa_id and x ->> 'etapa' = 'EXECUCAO' and coalesce((x ->> 'ativo')::boolean, true)
    order by n limit 1;
    if v_status is not null then perform os_aplicar_status(o.id, v_status, null, v_nome); end if;
  else
    perform os_registrar_evento(o.id, 'ORCAMENTO',
      'Orçamento reprovado pelo cliente' || coalesce(': ' || left(nullif(trim(p_motivo), ''), 500), ''), true, '#dc2626', v_nome);
  end if;
end $$;

-- ── Quem pode executar cada função ──────────────────────────────────────────
-- (o Supabase libera funções novas para todos por padrão; aqui fecha e abre só o necessário)

revoke execute on function
  public.os_empresa_atual(), public.os_usuario_nome(),
  public.os_registrar_evento(uuid, text, text, boolean, text, text),
  public.os_movimentar_estoque(uuid, text), public.os_aplicar_status(uuid, text, text, text),
  public.os_itens_antes(), public.os_itens_depois(), public.ordens_servico_antes(), public.ordens_servico_depois(),
  public.os_anexos_removido(),
  public.os_criar(jsonb), public.os_mudar_status(uuid, text, text), public.os_reprovar_orcamento(uuid, text),
  public.os_adicionar_nota(uuid, text, boolean), public.os_registrar_pagamento(uuid, text, numeric, text),
  public.os_estornar_pagamento(uuid), public.os_publica(text),
  public.os_publica_responder(text, boolean, text, numeric, text)
from public, anon, authenticated;

grant execute on function
  public.os_criar(jsonb), public.os_mudar_status(uuid, text, text), public.os_reprovar_orcamento(uuid, text),
  public.os_adicionar_nota(uuid, text, boolean), public.os_registrar_pagamento(uuid, text, numeric, text),
  public.os_estornar_pagamento(uuid)
to authenticated;

grant execute on function public.os_publica(text), public.os_publica_responder(text, boolean, text, numeric, text)
to anon, authenticated;

-- ── Fotos e documentos (bucket privado; cada loja só alcança a própria pasta) ─

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('os-anexos', 'os-anexos', false, 52428800,
  array['image/jpeg','image/png','image/webp','application/pdf','video/mp4','video/quicktime','video/webm'])
on conflict (id) do update set
  public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "os-anexos enviar" on storage.objects;
create policy "os-anexos enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'os-anexos' and (storage.foldername(name))[1] = auth.jwt() ->> 'empresa_id');
drop policy if exists "os-anexos ler" on storage.objects;
create policy "os-anexos ler" on storage.objects for select to authenticated
  using (bucket_id = 'os-anexos' and (storage.foldername(name))[1] = auth.jwt() ->> 'empresa_id');
drop policy if exists "os-anexos excluir" on storage.objects;
create policy "os-anexos excluir" on storage.objects for delete to authenticated
  using (bucket_id = 'os-anexos' and (storage.foldername(name))[1] = auth.jwt() ->> 'empresa_id');

notify pgrst, 'reload schema';
