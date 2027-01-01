-- Avaliações trazidas de fora da loja online (API de integração): guarda de onde vieram.
-- Seguro de rodar mais de uma vez; não altera linhas existentes.
alter table public.loja_online_avaliacoes add column if not exists origem text;
