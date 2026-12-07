const express = require('express');
const { pool, registrarEvento, FUSO } = require('../db');
const { autenticar } = require('../auth');

const router = express.Router();
router.use(autenticar);

const MAX_INT = 2147483647;

/** Inteiro positivo dentro do limite do PostgreSQL, ou null. */
function idValido(valor) {
  if (!/^\d{1,10}$/.test(String(valor ?? ''))) return null;
  const n = Number(valor);
  return n >= 1 && n <= MAX_INT ? n : null;
}

/** Data 'AAAA-MM-DD' existente no calendário, ou null. */
function dataValida(valor) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(valor ?? ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
    ? valor
    : null;
}

const hojeSql = `(NOW() AT TIME ZONE '${FUSO}')::date`;

// Números gerais + série de calorias dos últimos 14 dias
router.get('/resumo', async (req, res) => {
  const id = req.usuarioId;
  const [geral, mes, serie, tipos] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS atividades,
              COALESCE(SUM(calorias), 0)::int AS calorias,
              COALESCE(SUM(duracao_min), 0)::int AS minutos,
              COUNT(DISTINCT data)::int AS dias_ativos
         FROM atividades WHERE usuario_id = $1`,
      [id]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS atividades,
              COALESCE(SUM(calorias), 0)::int AS calorias,
              COUNT(DISTINCT data)::int AS dias_ativos
         FROM atividades
        WHERE usuario_id = $1 AND date_trunc('month', data) = date_trunc('month', ${hojeSql})`,
      [id]
    ),
    pool.query(
      `SELECT d::date AS data, COALESCE(SUM(a.calorias), 0)::int AS calorias
         FROM generate_series(${hojeSql} - 13, ${hojeSql}, interval '1 day') d
         LEFT JOIN atividades a ON a.usuario_id = $1 AND a.data = d::date
        GROUP BY d ORDER BY d`,
      [id]
    ),
    pool.query(
      `SELECT tipo, COUNT(*)::int AS qtd, SUM(calorias)::int AS calorias
         FROM atividades WHERE usuario_id = $1
        GROUP BY tipo ORDER BY calorias DESC LIMIT 5`,
      [id]
    )
  ]);

  res.json({
    geral: geral.rows[0],
    mes: mes.rows[0],
    ultimos14dias: serie.rows,
    porTipo: tipos.rows
  });
});

// Atividades (opcional ?mes=YYYY-MM)
router.get('/atividades', async (req, res) => {
  const params = [req.usuarioId];
  let filtro = '';
  if (req.query.mes !== undefined && req.query.mes !== '') {
    const inicio = dataValida(`${req.query.mes}-01`);
    if (!inicio) return res.status(400).json({ erro: 'Mês inválido.' });
    params.push(inicio);
    filtro = `AND date_trunc('month', data) = date_trunc('month', $2::date)`;
  }
  const { rows } = await pool.query(
    `SELECT id, descricao, tipo, duracao_min, distancia_km, bpm, calorias, data, criado_em
       FROM atividades WHERE usuario_id = $1 ${filtro}
      ORDER BY data DESC, id DESC LIMIT 500`,
    params
  );
  res.json({ atividades: rows });
});

router.delete('/atividades/:id', async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ erro: 'ID inválido.' });

  const { rows } = await pool.query(
    'DELETE FROM atividades WHERE id = $1 AND usuario_id = $2 RETURNING *',
    [id, req.usuarioId]
  );
  if (!rows[0]) return res.status(404).json({ erro: 'Atividade não encontrada.' });

  const a = rows[0];
  await registrarEvento(req.usuarioId, 'atividade_excluida', `Excluiu #${a.id} • ${a.tipo} (pelo histórico)`, {
    atividade_id: a.id,
    tipo: a.tipo,
    calorias: a.calorias,
    data: a.data
  });
  res.json({ ok: true });
});

// Linha do tempo de ações (paginação por ?antes=<id>)
router.get('/eventos', async (req, res) => {
  const limite = Math.min(Math.max(parseInt(req.query.limite, 10) || 30, 1), 100);
  const params = [req.usuarioId, limite];
  let filtro = '';
  const antes = idValido(req.query.antes);
  if (antes) {
    params.push(antes);
    filtro = 'AND id < $3';
  }
  const { rows } = await pool.query(
    `SELECT id, tipo, descricao, criado_em FROM eventos
      WHERE usuario_id = $1 ${filtro}
      ORDER BY id DESC LIMIT $2`,
    params
  );
  res.json({ eventos: rows, temMais: rows.length === limite });
});

// Dias com conversa no chat
router.get('/conversas', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT (criado_em AT TIME ZONE '${FUSO}')::date AS data,
            COUNT(*)::int AS mensagens,
            COUNT(*) FILTER (WHERE remetente = 'me')::int AS enviadas
       FROM mensagens WHERE usuario_id = $1
      GROUP BY 1 ORDER BY 1 DESC LIMIT 60`,
    [req.usuarioId]
  );
  res.json({ conversas: rows });
});

// Mensagens de um dia específico (?data=YYYY-MM-DD)
router.get('/conversas/:data', async (req, res) => {
  if (!dataValida(req.params.data)) {
    return res.status(400).json({ erro: 'Data inválida.' });
  }
  const { rows } = await pool.query(
    `SELECT id, remetente, texto, criado_em FROM mensagens
      WHERE usuario_id = $1 AND (criado_em AT TIME ZONE '${FUSO}')::date = $2::date
      ORDER BY id`,
    [req.usuarioId, req.params.data]
  );
  res.json({ mensagens: rows });
});

module.exports = router;
