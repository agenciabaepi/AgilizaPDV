-- Lista de compras do painel: produtos a comprar (cadastrados ou escritos à mão), com quantidade.
-- Já nasce isolada por empresa: só quem está logado no painel (token do servidor, fase 1) vê e altera
-- os itens da própria empresa. A chave pública (anon) não acessa esta tabela.
--
-- Pode rodar mais de uma vez. Não altera nenhuma tabela existente.

create table if not exists public.lista_compras (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null,
  produto_id text,
  descricao text not null check (char_length(descricao) between 1 and 200),
  quantidade numeric(12, 3) not null default 1 check (quantidade > 0),
  unidade text not null default 'UN' check (char_length(unidade) between 1 and 10),
  observacao text check (observacao is null or char_length(observacao) <= 300),
  categoria text check (categoria is null or char_length(categoria) <= 60),
  comprado boolean not null default false,
  criado_por text,
  created_at timestamptz not null default now(),
  comprado_em timestamptz
);

-- Quem criou a tabela antes da categoria existir:
alter table public.lista_compras add column if not exists categoria text
  check (categoria is null or char_length(categoria) <= 60);

create index if not exists lista_compras_empresa_idx on public.lista_compras (empresa_id, comprado, created_at desc);

alter table public.lista_compras enable row level security;

drop policy if exists lista_compras_da_empresa on public.lista_compras;
create policy lista_compras_da_empresa on public.lista_compras
  for all to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id')
  with check (empresa_id = auth.jwt() ->> 'empresa_id');

grant select, insert, update, delete on public.lista_compras to authenticated;
revoke all on public.lista_compras from anon;

notify pgrst, 'reload schema';
