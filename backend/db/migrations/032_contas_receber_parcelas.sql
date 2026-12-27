-- Uma venda a prazo pode ter várias parcelas, e existem contas avulsas (sem venda) lançadas pela API.
-- O SQLite não remove UNIQUE/NOT NULL de coluna: recria a tabela mantendo os dados.
CREATE TABLE contas_receber_nova (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  venda_id TEXT REFERENCES vendas(id),
  cliente_id TEXT NOT NULL REFERENCES clientes(id),
  valor REAL NOT NULL,
  vencimento TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE','RECEBIDA','CANCELADA')),
  recebido_em TEXT,
  recebimento_caixa_id TEXT REFERENCES caixas(id),
  forma_recebimento TEXT,
  usuario_recebimento_id TEXT REFERENCES usuarios(id),
  created_at TEXT DEFAULT (datetime('now'))
);
INSERT INTO contas_receber_nova (id, empresa_id, venda_id, cliente_id, valor, vencimento, status, recebido_em, recebimento_caixa_id, forma_recebimento, usuario_recebimento_id, created_at)
  SELECT id, empresa_id, venda_id, cliente_id, valor, vencimento, status, recebido_em, recebimento_caixa_id, forma_recebimento, usuario_recebimento_id, created_at FROM contas_receber;
DROP TABLE contas_receber;
ALTER TABLE contas_receber_nova RENAME TO contas_receber;
CREATE INDEX IF NOT EXISTS idx_contas_receber_empresa_cliente ON contas_receber(empresa_id, cliente_id);
CREATE INDEX IF NOT EXISTS idx_contas_receber_empresa_status ON contas_receber(empresa_id, status);
CREATE INDEX IF NOT EXISTS idx_contas_receber_venda ON contas_receber(venda_id);
