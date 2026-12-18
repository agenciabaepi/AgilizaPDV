-- Acesso do contador: login próprio (e-mail + senha criados pelo admin da loja) que só enxerga os XMLs fiscais.
-- A tabela tem RLS ligado e NENHUMA política: só o servidor (service role) lê e grava.
-- O banco guarda apenas o hash da senha (PBKDF2, mesmo formato dos usuários do painel).
-- Pode rodar mais de uma vez.

create table if not exists public.contadores (
  id text primary key default gen_random_uuid()::text,
  empresa_id text not null references public.empresas(id) on delete cascade,
  nome text not null,
  email text not null,
  senha_hash text not null,
  ativo boolean not null default true,
  criado_por text,
  criado_em timestamptz not null default now(),
  ultimo_acesso_em timestamptz,
  tentativas integer not null default 0,
  bloqueado_ate timestamptz
);

-- O e-mail identifica o contador no login, então é único no sistema todo.
create unique index if not exists contadores_email_idx on public.contadores (lower(email));
create index if not exists contadores_empresa_idx on public.contadores (empresa_id);

alter table public.contadores enable row level security;
revoke all on public.contadores from anon, authenticated;
