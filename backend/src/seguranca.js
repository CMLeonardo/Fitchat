/***********************************************
 * Middlewares de segurança (sem dependências externas)
 ***********************************************/

// Cabeçalhos HTTP de proteção (equivalente ao essencial do helmet)
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

function cabecalhos(req, res, next) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}

// Respostas da API nunca devem ficar em cache (dados pessoais)
function semCache(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * Proteção CSRF: requisições que alteram dados precisam
 *  - vir da mesma origem (cabeçalho Origin, quando presente)
 *  - usar Content-Type JSON (formulários de outros sites não conseguem)
 */
function mesmaOrigem(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const origem = req.headers.origin;
  if (origem) {
    let host;
    try { host = new URL(origem).host; } catch { host = null; }
    if (host !== req.headers.host) {
      return res.status(403).json({ erro: 'Origem não permitida.' });
    }
  }
  // Confere o cabeçalho (e não o corpo) para valer também em DELETE sem corpo
  const tipo = String(req.headers['content-type'] || '').toLowerCase();
  if (!tipo.startsWith('application/json')) {
    return res.status(415).json({ erro: 'Envie os dados como JSON.' });
  }
  next();
}

/**
 * Limitador de requisições em memória, por IP (+ chave opcional).
 * Suficiente para uma única instância da aplicação.
 */
function limitar({ janelaMs, maximo, mensagem, chave = () => '' }) {
  const registros = new Map();

  setInterval(() => {
    const agora = Date.now();
    for (const [k, r] of registros) if (r.expira <= agora) registros.delete(k);
  }, janelaMs).unref();

  return (req, res, next) => {
    const k = `${req.ip}|${chave(req)}`;
    const agora = Date.now();
    let r = registros.get(k);
    if (!r || r.expira <= agora) {
      r = { total: 0, expira: agora + janelaMs };
      registros.set(k, r);
    }
    r.total += 1;
    if (r.total > maximo) {
      res.setHeader('Retry-After', Math.ceil((r.expira - agora) / 1000));
      return res.status(429).json({ erro: mensagem });
    }
    next();
  };
}

function lerCookies(req) {
  const saida = {};
  const bruto = req.headers.cookie;
  if (!bruto) return saida;
  for (const parte of bruto.split(';')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    const nome = parte.slice(0, i).trim();
    try {
      saida[nome] = decodeURIComponent(parte.slice(i + 1).trim());
    } catch {
      /* cookie malformado: ignora */
    }
  }
  return saida;
}

module.exports = { cabecalhos, semCache, mesmaOrigem, limitar, lerCookies };
