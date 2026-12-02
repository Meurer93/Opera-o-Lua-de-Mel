-- Produção: aplicar UMA vez, depois executar casamento.sql (idempotente).
ALTER TABLE cobrancas ADD COLUMN tipo TEXT NOT NULL DEFAULT 'lua';
