-- Carrossel "Marcas que trabalhamos" na home da loja online.
-- JSON: { "ativo": true, "titulo": "Marcas que trabalhamos",
--         "itens": [{ "marca_id": "...", "nome": "KAIDI", "logo": "https://..." }] }
-- NULL = desativado.

ALTER TABLE public.empresas_config
  ADD COLUMN IF NOT EXISTS loja_online_marcas_json TEXT;

COMMENT ON COLUMN public.empresas_config.loja_online_marcas_json IS
  'Carrossel de logos de marcas na home da loja online: ativo, titulo, itens (marca_id, nome, logo)';
