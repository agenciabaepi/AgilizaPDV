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

-- XMLs trazidos de outro sistema (NFC-e/NF-e autorizadas), mostrados no portal do contador junto com os do sistema.
-- Mesmo esquema de segurança: RLS ligado, sem políticas, só o servidor acessa.
create table if not exists public.xmls_importados (
  id text primary key default gen_random_uuid()::text,
  empresa_id text not null references public.empresas(id) on delete cascade,
  chave text not null,
  tipo text not null check (tipo in ('NFC-e', 'NF-e')),
  numero integer,
  serie integer,
  emitido_em timestamptz not null,
  valor numeric(14, 2),
  storage_bucket text not null,
  storage_path text not null,
  importado_por text,
  importado_em timestamptz not null default now(),
  unique (empresa_id, chave)
);
create index if not exists xmls_importados_empresa_data_idx on public.xmls_importados (empresa_id, emitido_em);
alter table public.xmls_importados enable row level security;
revoke all on public.xmls_importados from anon, authenticated;
