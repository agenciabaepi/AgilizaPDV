-- =============================================================================
-- Agiliza PDV — Plano ANUAL com desconto (contratos, aceite, multa e avisos)
--
-- Onde executar: Supabase > SQL Editor > New query > colar e Run (pode rodar mais de uma vez)
-- Pré-requisito: supabase-assinaturas.sql
-- Rodar ANTES do deploy. Não altera preço, período nem status de nenhuma assinatura existente.
-- =============================================================================

-- Cadastro da assinatura: formato e forma de pagamento (todas as atuais continuam 'mensal').
alter table public.empresa_assinaturas add column if not exists formato text not null default 'mensal';
alter table public.empresa_assinaturas add column if not exists forma_pagamento text;
alter table public.empresa_assinaturas add column if not exists somente_leitura boolean not null default false;

alter table public.empresa_assinaturas drop constraint if exists empresa_assinaturas_formato_check;
alter table public.empresa_assinaturas add constraint empresa_assinaturas_formato_check
  check (formato in ('mensal', 'anual'));

-- Um registro por contrato anual, com o aceite e a foto dos valores na data da contratação.
create table if not exists public.assinatura_contratos_anuais (
  id text primary key,
  empresa_id text not null references public.empresas(id) on delete cascade,
  plano text not null check (plano in ('basic', 'pro', 'ultra')),
  plano_nome text not null,
  valor_mensal_cheio numeric(10,2) not null,
  valor_mensal_anual numeric(10,2) not null,
  valor_total numeric(10,2) not null,
  forma_pagamento text not null check (forma_pagamento in ('pix', 'cartao')),
  parcelas integer not null default 1,
  status text not null default 'aguardando_pagamento' check (status in (
    'aguardando_pagamento', 'ativo', 'suspenso', 'cancelado', 'rescindido', 'concluido', 'expirado'
  )),
  vencimento date not null,
  inicio timestamptz,
  fim timestamptz,

  asaas_payment_id text,
  asaas_installment_id text,
  asaas_invoice_url text,

  inadimplente_desde date,
  em_revisao boolean not null default false,
  motivo_revisao text,

  -- Aceite digital
  aceite_em timestamptz not null,
  aceite_ip text,
  aceite_user_agent text,
  aceite_usuario_id text not null,
  aceite_usuario_nome text,
  termos_versao text not null,
  termos_hash text not null,
  termos_texto text not null,

  -- Cancelamento antecipado / rescisão
  encerrado_em timestamptz,
  encerrado_por text,
  encerramento_calculo jsonb,
  multa_payment_id text,
  multa_invoice_url text,
  multa_valor numeric(10,2),
  multa_paga_em timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_contratos_anuais_empresa on public.assinatura_contratos_anuais (empresa_id);
create index if not exists idx_contratos_anuais_status on public.assinatura_contratos_anuais (status, fim);
create index if not exists idx_contratos_anuais_installment on public.assinatura_contratos_anuais (asaas_installment_id);
-- No máximo uma contratação em aberto por empresa (evita cobrança dupla em clique duplo).
create unique index if not exists idx_contratos_anuais_um_pendente
  on public.assinatura_contratos_anuais (empresa_id) where status = 'aguardando_pagamento';

-- Avisos enviados (renovação 30/15/7 dias, atraso, suspensão, rescisão): um de cada por contrato.
create table if not exists public.assinatura_avisos (
  contrato_id text not null references public.assinatura_contratos_anuais(id) on delete cascade,
  tipo text not null,
  destinatario text,
  enviado_em timestamptz,
  erro text,
  updated_at timestamptz not null default now(),
  primary key (contrato_id, tipo)
);

-- Contrato e aceite têm valor de prova: só o servidor (service role, rotas em /api) lê e grava.
alter table public.assinatura_contratos_anuais enable row level security;
alter table public.assinatura_avisos enable row level security;
revoke all on public.assinatura_contratos_anuais from anon, authenticated;
revoke all on public.assinatura_avisos from anon, authenticated;

notify pgrst, 'reload schema';
