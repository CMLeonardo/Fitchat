const express = require('express');
const { pool } = require('../db');
const { autenticar } = require('../auth');
const { processar, boasVindas } = require('../bot');

const router = express.Router();
router.use(autenticar);

async function carregarUsuario(id) {
  const { rows } = await pool.query('SELECT * FROM usuarios WHERE id = $1', [id]);
  return rows[0];
}

async function salvarMensagem(usuarioId, remetente, texto) {
  const { rows } = await pool.query(
    'INSERT INTO mensagens (usuario_id, remetente, texto) VALUES ($1, $2, $3) RETURNING id, remetente, texto, criado_em',
    [usuarioId, remetente, texto]
  );
  return rows[0];
}

// Últimas mensagens da conversa (cria a saudação na primeira visita)
router.get('/mensagens', async (req, res) => {
  const usuario = await carregarUsuario(req.usuarioId);
  if (!usuario) return res.status(401).json({ erro: 'Usuário não encontrado.' });

  let { rows } = await pool.query(
    `SELECT * FROM (
       SELECT id, remetente, texto, criado_em FROM mensagens
        WHERE usuario_id = $1 ORDER BY id DESC LIMIT 100
     ) t ORDER BY id`,
    [usuario.id]
  );

  if (rows.length === 0) {
    rows = [await salvarMensagem(usuario.id, 'bot', boasVindas(usuario.nome))];
  }
  res.json({ mensagens: rows });
});

// Envia uma mensagem e recebe as respostas do bot
router.post('/mensagens', async (req, res) => {
  const texto = String(req.body.texto || '').trim();
  if (!texto) return res.status(400).json({ erro: 'Mensagem vazia.' });
  if (texto.length > 2000) return res.status(400).json({ erro: 'Mensagem muito longa (máx. 2000 caracteres).' });

  const usuario = await carregarUsuario(req.usuarioId);
  if (!usuario) return res.status(401).json({ erro: 'Usuário não encontrado.' });

  const enviada = await salvarMensagem(usuario.id, 'me', texto);
  const { respostas, proximo } = await processar(usuario, texto);

  const salvas = [];
  for (const r of respostas) salvas.push(await salvarMensagem(usuario.id, 'bot', r));
  await pool.query('UPDATE usuarios SET chat_estado = $1 WHERE id = $2', [proximo, usuario.id]);

  res.json({ enviada, respostas: salvas });
});

module.exports = router;
