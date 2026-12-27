-- Uma venda a prazo pode ter várias parcelas, e existem contas avulsas (sem venda) lançadas pela API.
ALTER TABLE contas_receber DROP CONSTRAINT IF EXISTS contas_receber_venda_id_key;
ALTER TABLE contas_receber ALTER COLUMN venda_id DROP NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contas_receber_venda ON contas_receber(venda_id);
