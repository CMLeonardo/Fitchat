const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { pool } = require('./db');
const { lerCookies } = require('./seguranca');

const COOKIE = 'fitchat_sessao';
const DURACAO_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias
// Em produção com HTTPS, defina COOKIE_SECURE=true
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';

/**
 * Segredo do JWT: nunca usa um valor padrão conhecido.
 * Sem JWT_SECRET forte, gera um aleatório (as sessões caem ao reiniciar).
 */
const JWT_SECRET = (() => {
  const s = process.env.JWT_SECRET || '';
  if (s.length >= 32 && !/troque|changeme|secret|segredo/i.test(s)) return s;
  console.warn(
    '[seguranca] JWT_SECRET ausente ou fraco: usando um segredo aleatório temporário. ' +
      'Defina JWT_SECRET (mín. 32 caracteres) no .env para manter as sessões entre reinícios.'
  );
  return crypto.randomBytes(48).toString('hex');
})();

function gerarToken(usuario) {
  // Só o mínimo no token: id e versão da sessão (sem nome, e-mail etc.)
  return jwt.sign({ sub: usuario.id, v: usuario.sessao_versao }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: Math.floor(DURACAO_MS / 1000)
  });
}

function definirCookie(res, usuario) {
  res.cookie(COOKIE, gerarToken(usuario), {
    httpOnly: true, // inacessível ao JavaScript da página
    sameSite: 'strict', // não é enviado por outros sites (CSRF)
    secure: COOKIE_SECURE,
    maxAge: DURACAO_MS,
    path: '/api'
  });
}

function limparCookie(res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'strict', secure: COOKIE_SECURE, path: '/api' });
}

/** Lê e valida a sessão; devolve o id do usuário ou null. */
async function sessaoValida(req) {
  const token = lerCookies(req)[COOKIE];
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  // Confere se o usuário ainda existe e se a sessão não foi encerrada (logout)
  const { rows } = await pool.query('SELECT sessao_versao FROM usuarios WHERE id = $1', [payload.sub]);
  if (!rows[0] || rows[0].sessao_versao !== payload.v) return null;
  return payload.sub;
}

// Middleware: exige sessão válida
async function autenticar(req, res, next) {
  try {
    const id = await sessaoValida(req);
    if (!id) {
      limparCookie(res);
      return res.status(401).json({ erro: 'Sessão expirada. Faça login novamente.' });
    }
    req.usuarioId = id;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { definirCookie, limparCookie, autenticar, sessaoValida };
