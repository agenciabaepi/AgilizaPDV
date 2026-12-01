-- Fase 2 do isolamento por empresa: tokens de integração fora do alcance da chave pública.
-- Antes ficavam em empresas_config, que a chave anon (presente no código do site) consegue ler.
-- A tabela nova tem RLS ligado e NENHUMA política: só o servidor (service role, rotas em /api) lê e grava.
--
-- Ordem: 1) rodar a PARTE 1 (antes ou depois do deploy, tanto faz: o código lê das duas tabelas na transição).
--        2) depois do deploy, rodar a PARTE 2, que copia e apaga os tokens de empresas_config.

-- ============================== PARTE 1 ==============================
create table if not exists public.empresas_segredos (
  empresa_id text primary key references public.empresas(id) on delete cascade,
  loja_online_asaas_api_key text,
  loja_online_mercadopago_access_token text,
  loja_online_melhor_envio_token text,
  loja_online_meta_oauth_token text,
  updated_at timestamptz not null default now()
);

alter table public.empresas_segredos enable row level security;
-- Sem "create policy": anon e authenticated não leem nem gravam. Revoga também os privilégios por garantia.
revoke all on public.empresas_segredos from anon, authenticated;

-- ============================== PARTE 2 (depois do deploy) ==============================
-- Copia os tokens que ainda estão em empresas_config e apaga de lá.
-- insert into public.empresas_segredos (
--   empresa_id, loja_online_asaas_api_key, loja_online_mercadopago_access_token,
--   loja_online_melhor_envio_token, loja_online_meta_oauth_token
-- )
-- select empresa_id, loja_online_asaas_api_key, loja_online_mercadopago_access_token,
--        loja_online_melhor_envio_token, loja_online_meta_oauth_token
-- from public.empresas_config
-- where coalesce(loja_online_asaas_api_key, loja_online_mercadopago_access_token,
--                loja_online_melhor_envio_token, loja_online_meta_oauth_token) is not null
-- on conflict (empresa_id) do update set
--   loja_online_asaas_api_key = coalesce(excluded.loja_online_asaas_api_key, empresas_segredos.loja_online_asaas_api_key),
--   loja_online_mercadopago_access_token = coalesce(excluded.loja_online_mercadopago_access_token, empresas_segredos.loja_online_mercadopago_access_token),
--   loja_online_melhor_envio_token = coalesce(excluded.loja_online_melhor_envio_token, empresas_segredos.loja_online_melhor_envio_token),
--   loja_online_meta_oauth_token = coalesce(excluded.loja_online_meta_oauth_token, empresas_segredos.loja_online_meta_oauth_token),
--   updated_at = now();
--
-- update public.empresas_config set
--   loja_online_mp_pronto = case when loja_online_mercadopago_access_token is not null then 1 else loja_online_mp_pronto end,
--   loja_online_asaas_pronto = case when loja_online_asaas_api_key is not null then 1 else loja_online_asaas_pronto end,
--   loja_online_asaas_api_key = null,
--   loja_online_mercadopago_access_token = null,
--   loja_online_melhor_envio_token = null,
--   loja_online_meta_oauth_token = null;
