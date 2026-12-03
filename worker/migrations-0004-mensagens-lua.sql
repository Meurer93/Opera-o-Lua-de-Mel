-- Produção: mensagens da lua de mel sem Pix.
CREATE TABLE IF NOT EXISTS mensagens_lua (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nome       TEXT NOT NULL,
  mensagem   TEXT NOT NULL,
  publico    INTEGER NOT NULL DEFAULT 1,
  oculto     INTEGER NOT NULL DEFAULT 0,
  origem     TEXT NOT NULL DEFAULT 'site',
  ip_hash    TEXT,
  criado_em  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mensagens_lua ON mensagens_lua(publico, oculto, criado_em);
