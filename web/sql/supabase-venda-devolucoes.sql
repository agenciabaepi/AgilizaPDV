-- Devoluções de venda feitas no PDV (painel web).
-- Guarda cada item devolvido com quantidade e valor, inclusive de produtos que não controlam estoque.
-- Assim as somas de vendas (Vendas de hoje, meta, página Vendas) descontam o que foi devolvido,
-- e a venda devolvida por inteiro passa a ficar como "Cancelada".
--
-- Já nasce isolada por empresa: só quem está logado no painel (token do servidor, fase 1) vê e grava
-- as devoluções da própria empresa. A chave pública (anon) não acessa esta tabela.
--
-- Pode rodar mais de uma vez. Não altera nenhuma tabela existente.

create table if not exists public.venda_devolucoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null,
  venda_id text not null,
  produto_id text not null,
  descricao text,
  quantidade numeric(12, 3) not null check (quantidade > 0),
  valor numeric(12, 2) not null default 0 check (valor >= 0),
  usuario_id text,
  created_at timestamptz not null default now()
);

create index if not exists venda_devolucoes_venda_idx on public.venda_devolucoes (empresa_id, venda_id);

alter table public.venda_devolucoes enable row level security;

drop policy if exists venda_devolucoes_da_empresa on public.venda_devolucoes;
create policy venda_devolucoes_da_empresa on public.venda_devolucoes
  for all to authenticated
  using (empresa_id = auth.jwt() ->> 'empresa_id')
  with check (empresa_id = auth.jwt() ->> 'empresa_id');

grant select, insert on public.venda_devolucoes to authenticated;
revoke all on public.venda_devolucoes from anon;

notify pgrst, 'reload schema';
