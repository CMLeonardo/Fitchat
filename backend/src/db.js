const { Pool, types } = require('pg');

// Mantém colunas DATE como string 'YYYY-MM-DD' (evita deslocamento de fuso)
types.setTypeParser(1082, (v) => v);
// NUMERIC como número
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));

// Fuso usado nas consultas SQL; validado para nunca injetar texto arbitrário
const FUSO = /^[A-Za-z_]+(?:\/[A-Za-z_]+)*$/.test(process.env.TZ_APP || '')
  ? process.env.TZ_APP
  : 'America/Sao_Paulo';

const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL || 'postgres://fitchat:fitchat@localhost:5432/fitchat'
});

const SCHEMA = `
CREATE TABLE IF NOT EXISTS usuarios (
  id          SERIAL PRIMARY KEY,
  nome        VARCHAR(120) NOT NULL,
  email       VARCHAR(180) NOT NULL UNIQUE,
  senha_hash  VARCHAR(100) NOT NULL,
  peso_kg     NUMERIC(5,1) NOT NULL DEFAULT 70,
  chat_estado VARCHAR(30)  NOT NULL DEFAULT 'idle',
  criado_em   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Incrementada no logout: invalida tokens emitidos antes
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS sessao_versao INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS atividades (
  id           SERIAL PRIMARY KEY,
  usuario_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  descricao    TEXT NOT NULL,
  tipo         VARCHAR(60) NOT NULL,
  duracao_min  INTEGER NOT NULL,
  distancia_km NUMERIC(6,2),
  bpm          INTEGER,
  calorias     INTEGER NOT NULL,
  data         DATE NOT NULL,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_atividades_usuario_data ON atividades (usuario_id, data);

CREATE TABLE IF NOT EXISTS mensagens (
  id         SERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  remetente  VARCHAR(3) NOT NULL CHECK (remetente IN ('me', 'bot')),
  texto      TEXT NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mensagens_usuario ON mensagens (usuario_id, id);

CREATE TABLE IF NOT EXISTS eventos (
  id         SERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo       VARCHAR(40) NOT NULL,
  descricao  TEXT NOT NULL,
  detalhes   JSONB,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_eventos_usuario ON eventos (usuario_id, criado_em DESC);
`;

async function init(tentativas = 20) {
  for (let i = 1; i <= tentativas; i++) {
    try {
      await pool.query(SCHEMA);
      console.log('[db] schema pronto');
      return;
    } catch (err) {
      if (i === tentativas) throw err;
      console.log(`[db] aguardando banco (${i}/${tentativas}): ${err.message}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

async function registrarEvento(usuarioId, tipo, descricao, detalhes = null) {
  await pool.query(
    'INSERT INTO eventos (usuario_id, tipo, descricao, detalhes) VALUES ($1, $2, $3, $4)',
    [usuarioId, tipo, descricao, detalhes]
  );
}

module.exports = { pool, init, registrarEvento, FUSO };
