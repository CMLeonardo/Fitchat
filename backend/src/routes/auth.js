const express = require('express');
const bcrypt = require('bcryptjs');
const { pool, registrarEvento } = require('../db');
const { definirCookie, limparCookie, autenticar, sessaoValida } = require('../auth');
const { limitar } = require('../seguranca');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CUSTO_BCRYPT = 12;
// Hash usado quando o e-mail não existe, para o login levar o mesmo tempo
// e não revelar quais e-mails estão cadastrados
const HASH_FALSO = bcrypt.hashSync('senha-inexistente-fitchat', CUSTO_BCRYPT);

// Força bruta: 10 tentativas de login por IP+e-mail a cada 15 min
const limiteLogin = limitar({
  janelaMs: 15 * 60 * 1000,
  maximo: 10,
  mensagem: 'Muitas tentativas de login. Aguarde alguns minutos e tente novamente.',
  chave: (req) => String(req.body.email || '').trim().toLowerCase()
});
// ...e no máximo 30 por IP, mesmo variando o e-mail
const limiteLoginIp = limitar({
  janelaMs: 15 * 60 * 1000,
  maximo: 30,
  mensagem: 'Muitas tentativas de login. Aguarde alguns minutos e tente novamente.'
});
// Criação de contas: 5 por IP por hora
const limiteCadastro = limitar({
  janelaMs: 60 * 60 * 1000,
  maximo: 5,
  mensagem: 'Muitas contas criadas a partir desta rede. Tente novamente mais tarde.'
});

// Somente dados não sensíveis saem da API (nunca senha_hash, estado interno etc.)
function publico(u) {
  return { nome: u.nome, email: u.email, peso_kg: u.peso_kg };
}

function validarPeso(valor) {
  if (valor === undefined || valor === null || valor === '') return 70;
  const p = Number(String(valor).replace(',', '.'));
  return Number.isFinite(p) && p >= 25 && p <= 350 ? Math.round(p * 10) / 10 : null;
}

function validarNome(valor) {
  const nome = String(valor || '').trim().replace(/\s+/g, ' ');
  return nome.length >= 2 && nome.length <= 80 ? nome : null;
}

function validarSenha(senha) {
  if (senha.length < 8) return 'A senha deve ter pelo menos 8 caracteres.';
  // bcrypt só considera os primeiros 72 bytes
  if (Buffer.byteLength(senha, 'utf8') > 72) return 'A senha deve ter no máximo 72 caracteres.';
  if (!/[A-Za-z]/.test(senha) || !/\d/.test(senha)) return 'A senha deve conter letras e números.';
  return null;
}

router.post('/cadastro', limiteCadastro, async (req, res) => {
  const nome = validarNome(req.body.nome);
  const email = String(req.body.email || '').trim().toLowerCase();
  const senha = String(req.body.senha || '');
  const peso = validarPeso(req.body.peso_kg);

  if (!nome) return res.status(400).json({ erro: 'Informe seu nome (2 a 80 caracteres).' });
  if (email.length > 180 || !EMAIL_RE.test(email)) return res.status(400).json({ erro: 'E-mail inválido.' });
  const problemaSenha = validarSenha(senha);
  if (problemaSenha) return res.status(400).json({ erro: problemaSenha });
  if (peso === null) return res.status(400).json({ erro: 'Peso inválido (entre 25 e 350 kg).' });

  const hash = await bcrypt.hash(senha, CUSTO_BCRYPT);
  // ON CONFLICT evita a corrida entre "verificar" e "inserir"
  const { rows } = await pool.query(
    `INSERT INTO usuarios (nome, email, senha_hash, peso_kg) VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING RETURNING *`,
    [nome, email, hash, peso]
  );
  if (!rows[0]) return res.status(409).json({ erro: 'Este e-mail já está cadastrado.' });

  const usuario = rows[0];
  await registrarEvento(usuario.id, 'conta_criada', 'Conta criada no FitChat');
  definirCookie(res, usuario);
  res.status(201).json({ usuario: publico(usuario) });
});

router.post('/login', limiteLoginIp, limiteLogin, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase().slice(0, 180);
  const senha = String(req.body.senha || '').slice(0, 200);

  const { rows } = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);
  const usuario = rows[0];
  const senhaOk = await bcrypt.compare(senha, usuario ? usuario.senha_hash : HASH_FALSO);
  if (!usuario || !senhaOk) {
    return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
  }

  // Contas antigas com custo menor ganham um hash atualizado
  if (bcrypt.getRounds(usuario.senha_hash) < CUSTO_BCRYPT) {
    const novo = await bcrypt.hash(senha, CUSTO_BCRYPT);
    await pool.query('UPDATE usuarios SET senha_hash = $1 WHERE id = $2', [novo, usuario.id]);
  }

  await registrarEvento(usuario.id, 'login', 'Entrou na conta');
  definirCookie(res, usuario);
  res.json({ usuario: publico(usuario) });
});

// Encerra a sessão: invalida o token atual (e de outros dispositivos)
router.post('/logout', async (req, res) => {
  const id = await sessaoValida(req);
  if (id) {
    await pool.query('UPDATE usuarios SET sessao_versao = sessao_versao + 1 WHERE id = $1', [id]);
    await registrarEvento(id, 'logout', 'Saiu da conta');
  }
  limparCookie(res);
  res.json({ ok: true });
});

// Sempre responde 200: evita erros 401 no console para visitantes
router.get('/sessao', async (req, res) => {
  const id = await sessaoValida(req);
  if (!id) return res.json({ usuario: null });
  const { rows } = await pool.query('SELECT * FROM usuarios WHERE id = $1', [id]);
  res.json({ usuario: rows[0] ? publico(rows[0]) : null });
});

router.put('/perfil', autenticar, async (req, res) => {
  const nome = validarNome(req.body.nome);
  const peso = validarPeso(req.body.peso_kg);
  if (!nome) return res.status(400).json({ erro: 'Informe seu nome (2 a 80 caracteres).' });
  if (peso === null) return res.status(400).json({ erro: 'Peso inválido (entre 25 e 350 kg).' });

  const { rows } = await pool.query(
    'UPDATE usuarios SET nome = $1, peso_kg = $2 WHERE id = $3 RETURNING *',
    [nome, peso, req.usuarioId]
  );
  await registrarEvento(req.usuarioId, 'perfil_atualizado', `Perfil atualizado (peso ${peso} kg)`);
  res.json({ usuario: publico(rows[0]) });
});

module.exports = router;
