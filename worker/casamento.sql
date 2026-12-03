-- Casamento (convite, confirmação, lista de presentes, fotos). Idempotente.

-- Textos e parâmetros do evento editáveis no painel (chave -> JSON).
CREATE TABLE IF NOT EXISTS config (
  chave  TEXT PRIMARY KEY,
  valor  TEXT NOT NULL
);

-- Um convite por família. "teto" = assentos que a família pode usar sem pedir ao casal.
CREATE TABLE IF NOT EXISTS convites (
  codigo         TEXT PRIMARY KEY,
  familia        TEXT NOT NULL,
  tipo           TEXT NOT NULL DEFAULT 'padrao',     -- padrao (4) | grande (7)
  papel          TEXT NOT NULL DEFAULT 'convidado',  -- convidado | padrinhos | pais
  mensagem       TEXT,                               -- mensagem personalizada (só padrinhos/pais)
  teto           INTEGER NOT NULL,
  prazo          TEXT NOT NULL,                      -- último dia para confirmar (AAAA-MM-DD, horário de Brasília)
  status         TEXT NOT NULL DEFAULT 'pendente',   -- pendente | confirmado | recusado
  pessoas        TEXT NOT NULL DEFAULT '[]',         -- JSON: nomes confirmados (1 por assento)
  criancas       INTEGER NOT NULL DEFAULT 0,         -- crianças de colo (não ocupam assento)
  arquivado      INTEGER NOT NULL DEFAULT 0,
  criado_em      TEXT NOT NULL,
  atualizado_em  TEXT NOT NULL,
  respondido_em  TEXT
);
CREATE INDEX IF NOT EXISTS idx_convites_status ON convites(arquivado, status);

-- Pedidos de mais assentos (a família pede, o casal aprova).
CREATE TABLE IF NOT EXISTS pedidos (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo        TEXT NOT NULL,
  quantidade    INTEGER NOT NULL,                    -- total de assentos desejado
  motivo        TEXT,
  status        TEXT NOT NULL DEFAULT 'pendente',    -- pendente | aprovado | recusado
  criado_em     TEXT NOT NULL,
  resolvido_em  TEXT
);

-- Itens da lista de presentes. cotas = 1 -> item comum; cotas > 1 -> item caro dividido em cotas (só Pix).
CREATE TABLE IF NOT EXISTS itens (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  nome            TEXT NOT NULL,
  descricao       TEXT,
  cor             TEXT,
  voltagem        TEXT,
  link            TEXT,
  foto            TEXT,
  valor_centavos  INTEGER NOT NULL,
  cotas           INTEGER NOT NULL DEFAULT 1,
  ordem           INTEGER NOT NULL DEFAULT 0,
  ativo           INTEGER NOT NULL DEFAULT 1,
  criado_em       TEXT NOT NULL
);

-- Escolhas de presente. modo: reserva (compra onde quiser) | pix.
-- Ocupa cotas se: status='reservado' OU pix pago OU pix pendente dentro do prazo.
CREATE TABLE IF NOT EXISTS presentes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     INTEGER NOT NULL,
  codigo      TEXT NOT NULL,
  modo        TEXT NOT NULL,
  cotas       INTEGER NOT NULL DEFAULT 1,
  valor_centavos INTEGER NOT NULL DEFAULT 0,
  entrega     TEXT,                                   -- dia | envio (só reserva)
  nome        TEXT,
  mensagem    TEXT,
  txid        TEXT,
  status      TEXT NOT NULL,                          -- reservado | pendente | pago | cancelado | expirado
  criado_em   TEXT NOT NULL,
  expira_em   TEXT
);
CREATE INDEX IF NOT EXISTS idx_presentes_item ON presentes(item_id, status);
CREATE INDEX IF NOT EXISTS idx_presentes_txid ON presentes(txid);

-- Fotos enviadas pelos convidados (arquivo no R2). Só aprovadas aparecem no mural.
CREATE TABLE IF NOT EXISTS fotos (
  id         TEXT PRIMARY KEY,
  nome       TEXT,
  codigo     TEXT,
  tipo       TEXT NOT NULL,
  tamanho    INTEGER NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pendente',        -- pendente | aprovada | rejeitada
  ip_hash    TEXT,
  criado_em  TEXT NOT NULL,
  decidido_em TEXT
);
CREATE INDEX IF NOT EXISTS idx_fotos_status ON fotos(status, criado_em);

-- Recados para os noivos (mural). publico=1: autorizou aparecer no mural; oculto=1: casal escondeu.
CREATE TABLE IF NOT EXISTS recados (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo     TEXT NOT NULL,
  nome       TEXT NOT NULL,
  mensagem   TEXT NOT NULL,
  publico    INTEGER NOT NULL DEFAULT 1,
  oculto     INTEGER NOT NULL DEFAULT 0,
  moderacao  TEXT NOT NULL DEFAULT 'ok',   -- ok | pendente (filtro de teor negativo) | recusada
  motivo     TEXT,
  criado_em  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_recados_mural ON recados(publico, oculto, criado_em);
