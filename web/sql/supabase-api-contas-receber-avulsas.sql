-- Contas a receber avulsas (sem venda), criadas pela API de integração.
-- Seguro de rodar mais de uma vez; não altera linhas existentes.
alter table public.contas_receber alter column venda_id drop not null;
alter table public.contas_receber add column if not exists descricao text;
