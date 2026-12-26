-- =============================================================================
-- Agiliza — Painel SaaS: último acesso, atividade e histórico das assinaturas
--
-- Onde executar: Supabase > SQL Editor > New query > colar e Run (pode rodar mais de uma vez)
-- Pré-requisitos: supabase-assinaturas.sql, supabase-plano-anual.sql, supabase-venda-online.sql
--
-- Não altera nenhuma tabela, preço, status ou período existente. Sem este script o painel continua
-- abrindo: só "último acesso" e "histórico da assinatura" ficam vazios, com um aviso na tela.
-- Nada é preenchido para trás: a coleta começa quando o script roda.
-- =============================================================================

begin;

-- 1) Último acesso ao sistema, uma linha por empresa (gravado por /api/saas/acesso).
create table if not exists public.empresa_acessos (
  empresa_id text primary key references public.empresas(id) on delete cascade,
  usuario_id text,
  primeiro_acesso_em timestamptz not null default now(),
  ultimo_acesso_em timestamptz not null default now()
);

-- 2) Histórico da assinatura: uma linha por mudança de status, plano, formato, valor ou prazo.
create table if not exists public.empresa_assinatura_historico (
  id bigint generated always as identity primary key,
  empresa_id text not null references public.empresas(id) on delete cascade,
  status text,
  plano text,
  formato text,
  valor_mensal numeric(10,2),
  trial_fim timestamptz,
  periodo_fim timestamptz,
  status_anterior text,
  plano_anterior text,
  registrado_em timestamptz not null default now()
);

create index if not exists idx_assinatura_historico_empresa
  on public.empresa_assinatura_historico (empresa_id, registrado_em desc);

create or replace function public.registrar_historico_assinatura()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
    and new.status is not distinct from old.status
    and new.plano is not distinct from old.plano
    and new.formato is not distinct from old.formato
    and new.valor_mensal is not distinct from old.valor_mensal
    and new.trial_fim is not distinct from old.trial_fim
    and new.periodo_fim is not distinct from old.periodo_fim
  then
    return null;
  end if;

  insert into public.empresa_assinatura_historico
    (empresa_id, status, plano, formato, valor_mensal, trial_fim, periodo_fim, status_anterior, plano_anterior)
  values (
    new.empresa_id, new.status, new.plano, new.formato, new.valor_mensal::numeric, new.trial_fim, new.periodo_fim,
    case when tg_op = 'UPDATE' then old.status end,
    case when tg_op = 'UPDATE' then old.plano end
  );
  return null;
exception when others then
  -- O histórico nunca pode impedir um cadastro ou um pagamento.
  raise warning 'historico da assinatura: %', sqlerrm;
  return null;
end;
$$;

drop trigger if exists trg_historico_assinatura on public.empresa_assinaturas;
create trigger trg_historico_assinatura
  after insert or update on public.empresa_assinaturas
  for each row execute function public.registrar_historico_assinatura();

-- 3) Última venda e último caixa da loja (dados que já existem). Venda da loja online não conta:
--    quem comprou foi o cliente, não a equipe usando o sistema.
create or replace view public.saas_empresa_atividade as
select
  e.id as empresa_id,
  (select max(v.created_at) from public.vendas v
    where v.empresa_id = e.id and v.venda_online = 0) as ultima_venda_em,
  (select max(greatest(c.aberto_em, c.fechado_em)) from public.caixas c
    where c.empresa_id = e.id) as ultimo_caixa_em,
  a.primeiro_acesso_em,
  a.ultimo_acesso_em
from public.empresas e
left join public.empresa_acessos a on a.empresa_id = e.id;

-- Só o servidor (service role, rotas em /api) lê e grava.
alter table public.empresa_acessos enable row level security;
alter table public.empresa_assinatura_historico enable row level security;
revoke all on public.empresa_acessos from public, anon, authenticated;
revoke all on public.empresa_assinatura_historico from public, anon, authenticated;
revoke all on public.saas_empresa_atividade from public, anon, authenticated;
revoke all on function public.registrar_historico_assinatura() from public, anon, authenticated;
grant select, insert, update, delete on public.empresa_acessos to service_role;
grant select, insert, update, delete on public.empresa_assinatura_historico to service_role;
grant select on public.saas_empresa_atividade to service_role;

commit;

notify pgrst, 'reload schema';

-- Para desfazer:
--   drop trigger if exists trg_historico_assinatura on public.empresa_assinaturas;
--   drop function if exists public.registrar_historico_assinatura();
--   drop view if exists public.saas_empresa_atividade;
--   drop table if exists public.empresa_assinatura_historico, public.empresa_acessos;
