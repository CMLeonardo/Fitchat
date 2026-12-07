const path = require('path');
const express = require('express');
const db = require('./db');
const { cabecalhos, semCache, mesmaOrigem, limitar } = require('./seguranca');

const app = express();
const PORT = process.env.PORT || 3000;
// No Docker o frontend fica em /app/public; localmente usa a raiz do repositório
const PUBLIC_DIR = process.env.PUBLIC_DIR || path.resolve(__dirname, '..', '..');

app.disable('x-powered-by'); // não revela a tecnologia do servidor
// Atrás de um proxy reverso (nginx, load balancer), defina TRUST_PROXY=1
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

app.use(cabecalhos);

// Express 4 não captura rejeições de handlers async: embrulha cada rota
const asyncSafe = (router) => {
  router.stack.forEach((layer) => {
    if (!layer.route) return;
    layer.route.stack.forEach((s) => {
      const fn = s.handle;
      if (fn.length <= 3) s.handle = (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
    });
  });
  return router;
};

/* ---------------- API ---------------- */
app.use('/api', semCache, express.json({ limit: '20kb' }), mesmaOrigem);

// Limite geral da API: 300 requisições por minuto por IP
app.use('/api', limitar({ janelaMs: 60 * 1000, maximo: 300, mensagem: 'Muitas requisições. Aguarde um instante.' }));
// Chat: 40 mensagens por minuto por IP
app.post('/api/chat/mensagens', limitar({ janelaMs: 60 * 1000, maximo: 40, mensagem: 'Você está enviando mensagens rápido demais.' }));

app.get('/api/health', (req, res) => {
  db.pool
    .query('SELECT 1')
    .then(() => res.json({ ok: true }))
    .catch(() => res.status(503).json({ ok: false }));
});
app.use('/api/auth', asyncSafe(require('./routes/auth')));
app.use('/api/chat', asyncSafe(require('./routes/chat')));
app.use('/api/historico', asyncSafe(require('./routes/historico')));

app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

// Erros: detalhes só no log do servidor, nunca na resposta
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (status < 500) {
    const msg = err.type === 'entity.too.large' ? 'Requisição muito grande.' : 'Requisição inválida.';
    return res.status(status).json({ erro: msg });
  }
  console.error('[erro]', req.method, req.originalUrl, err.message);
  res.status(500).json({ erro: 'Erro interno no servidor.' });
});

/* ---------------- Frontend ---------------- */
// Serve apenas as pastas públicas (nunca código do backend ou arquivos de configuração)
const estatico = { dotfiles: 'deny', index: false };
['images', 'script', 'style', 'views'].forEach((pasta) =>
  app.use(`/${pasta}`, express.static(path.join(PUBLIC_DIR, pasta), estatico))
);
app.get('/style.css', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'style.css')));
app.get(['/', '/index.html'], (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
app.use((req, res) => res.status(404).type('text/plain').send('Página não encontrada.'));

db.init()
  .then(() => {
    app.listen(PORT, () => console.log(`FitChat rodando em http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('Falha ao iniciar o banco:', err.message);
    process.exit(1);
  });
