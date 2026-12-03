-- Produção: filtro de mensagens negativas.
ALTER TABLE cobrancas ADD COLUMN moderacao TEXT NOT NULL DEFAULT 'ok';
ALTER TABLE recados ADD COLUMN moderacao TEXT NOT NULL DEFAULT 'ok';
ALTER TABLE recados ADD COLUMN motivo TEXT;
ALTER TABLE mensagens_lua ADD COLUMN moderacao TEXT NOT NULL DEFAULT 'ok';
ALTER TABLE mensagens_lua ADD COLUMN motivo TEXT;
