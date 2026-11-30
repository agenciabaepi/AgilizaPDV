-- Conta única: cliente da loja online que vira parceiro UGC usa a mesma conta (mesmo e-mail e senha).
-- O parceiro passa a apontar para a conta da loja; o login de parceiro usa a senha da conta da loja.
-- Pré-requisitos: supabase-loja-online-ecommerce.sql (loja_online_clientes) e supabase-loja-online-ugc.sql.

alter table public.loja_online_ugc_criadores
  add column if not exists cliente_id text references public.loja_online_clientes(id) on delete set null;

create unique index if not exists idx_loja_online_ugc_criadores_cliente
  on public.loja_online_ugc_criadores (cliente_id)
  where cliente_id is not null;
