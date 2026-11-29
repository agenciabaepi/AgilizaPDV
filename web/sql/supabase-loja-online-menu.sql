-- Menu de categorias do topo da loja online (barra abaixo do cabeçalho, menu lateral e rodapé).
-- JSON: { "modo": "auto" | "personalizado", "itens": [{ "categoria_id": "...", "rotulo": "..." }],
--         "mostrar_todos": true, "mostrar_outros": true }
-- NULL = automático (grupos principais com produtos).

ALTER TABLE public.empresas_config
  ADD COLUMN IF NOT EXISTS loja_online_menu_json TEXT;

COMMENT ON COLUMN public.empresas_config.loja_online_menu_json IS
  'Menu de categorias da loja online: modo auto/personalizado, itens (categoria_id, rotulo), mostrar_todos, mostrar_outros';
