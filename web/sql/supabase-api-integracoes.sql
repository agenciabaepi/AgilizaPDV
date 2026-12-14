-- API de integração (/api/v1): chaves de acesso por empresa.
-- A tabela tem RLS ligado e NENHUMA política: só o servidor (service role) lê e grava.
-- O banco guarda apenas o hash da chave; o valor completo só aparece na criação.
-- Pode rodar mais de uma vez.

create table if not exists public.api_chaves (
  id text primary key default gen_random_uuid()::text,
  empresa_id text not null references public.empresas(id) on delete cascade,
  nome text not null,
  prefixo text not null,
  hash text not null unique,
  criada_por text,
  criada_em timestamptz not null default now(),
  ultimo_uso_em timestamptz,
  revogada_em timestamptz,
  janela_inicio timestamptz,
  janela_contagem integer not null default 0
);

-- Chave só de leitura (padrão) ou de leitura e escrita (cadastro de produtos e estoque).
alter table public.api_chaves add column if not exists escrita boolean not null default false;

-- Registro de toda alteração feita pela API. "idempotencia" impede repetir o mesmo lançamento.
create table if not exists public.api_alteracoes (
  id text primary key default gen_random_uuid()::text,
  empresa_id text not null references public.empresas(id) on delete cascade,
  chave_id text not null,
  acao text not null,
  dados jsonb,
  resultado jsonb,
  idempotencia text,
  criada_em timestamptz not null default now()
);
create unique index if not exists api_alteracoes_idempotencia_idx
  on public.api_alteracoes (chave_id, idempotencia) where idempotencia is not null;
create index if not exists api_alteracoes_empresa_idx on public.api_alteracoes (empresa_id, criada_em desc);
alter table public.api_alteracoes enable row level security;
revoke all on public.api_alteracoes from anon, authenticated;

create index if not exists api_chaves_empresa_idx on public.api_chaves (empresa_id);

alter table public.api_chaves enable row level security;
revoke all on public.api_chaves from anon, authenticated;

-- Confere a chave e conta o uso na janela de 1 minuto, numa única operação.
drop function if exists public.api_usar_chave(text, integer);
create function public.api_usar_chave(p_hash text, p_limite integer)
returns table (chave_id text, empresa_id text, excedeu boolean, escrita boolean)
language sql
as $$
  update public.api_chaves c set
    janela_inicio = case when c.janela_inicio is null or c.janela_inicio < now() - interval '1 minute'
                         then now() else c.janela_inicio end,
    janela_contagem = case when c.janela_inicio is null or c.janela_inicio < now() - interval '1 minute'
                           then 1 else c.janela_contagem + 1 end,
    ultimo_uso_em = now()
  where c.hash = p_hash and c.revogada_em is null
  returning c.id, c.empresa_id, c.janela_contagem > p_limite, c.escrita;
$$;

revoke all on function public.api_usar_chave(text, integer) from public, anon, authenticated;
grant execute on function public.api_usar_chave(text, integer) to service_role;
