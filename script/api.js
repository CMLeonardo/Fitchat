/***********************************************
 * FitChat — cliente da API e sessão do usuário
 *
 * A sessão fica num cookie HttpOnly definido pelo servidor:
 * o JavaScript da página não tem acesso ao token, e nada
 * de sensível é guardado no localStorage/sessionStorage.
 ***********************************************/
const FitAPI = (() => {
  // Remove dados deixados por versões antigas (token e conversa no navegador)
  try {
    ['fitchat_token', 'fitchat_usuario', 'chat_messages_v1'].forEach((k) => localStorage.removeItem(k));
  } catch { /* armazenamento indisponível */ }

  let sessaoAtual; // Promise<usuario|null>, consultada uma vez por página

  async function req(caminho, { method = 'GET', body } = {}) {
    let res;
    try {
      res = await fetch(`/api${caminho}`, {
        method,
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch {
      throw new Error('Não foi possível conectar ao servidor.');
    }

    let dados = {};
    try { dados = await res.json(); } catch { /* sem corpo */ }

    // Sessão expirou durante o uso: volta para o login
    // (rotas de /auth tratam o próprio 401, ex.: senha incorreta)
    if (res.status === 401 && !caminho.startsWith('/auth/')) {
      irParaLogin();
      throw new Error(dados.erro || 'Sessão expirada.');
    }
    if (!res.ok) throw new Error(dados.erro || `Erro ${res.status}`);
    return dados;
  }

  /** Usuário logado (nome, e-mail, peso) ou null. */
  function sessao() {
    if (!sessaoAtual) {
      sessaoAtual = req('/auth/sessao')
        .then((r) => r.usuario)
        .catch(() => null);
    }
    return sessaoAtual;
  }

  function atualizarUsuario(u) {
    sessaoAtual = Promise.resolve(u);
  }

  function irParaLogin() {
    const proximo = encodeURIComponent(location.pathname + location.search);
    location.href = `/views/login.html?next=${proximo}`;
  }

  /** Bloqueia a página para quem não está logado. Resolve com o usuário. */
  async function exigirLogin() {
    const u = await sessao();
    if (!u) {
      irParaLogin();
      return null;
    }
    return u;
  }

  async function sair() {
    try { await req('/auth/logout', { method: 'POST' }); } catch { /* ignora */ }
    sessaoAtual = Promise.resolve(null);
    location.href = '/';
  }

  function toast(msg, erro = false) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.toggle('erro', erro);
    el.classList.add('visivel');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('visivel'), 3200);
  }

  /** Preenche a navbar: nome do usuário, botão sair e menu mobile. */
  function montarNav(u) {
    document.querySelectorAll('[data-usuario-nome]').forEach((el) => {
      el.textContent = u ? `Olá, ${u.nome.split(' ')[0]}` : '';
    });
    // Os listeners só são registrados uma vez
    if (montarNav.pronto) return;
    montarNav.pronto = true;
    document.querySelectorAll('[data-sair]').forEach((el) =>
      el.addEventListener('click', (e) => { e.preventDefault(); sair(); })
    );
    const toggle = document.querySelector('.menu-toggle');
    const links = document.querySelector('.nav-links');
    if (toggle && links) {
      toggle.addEventListener('click', () => {
        const aberto = links.classList.toggle('aberto');
        toggle.setAttribute('aria-expanded', String(aberto));
      });
      links.querySelectorAll('a').forEach((a) =>
        a.addEventListener('click', () => links.classList.remove('aberto'))
      );
    }
  }

  // Objeto congelado: scripts de terceiros/console não conseguem trocar as funções
  return Object.freeze({ req, sessao, atualizarUsuario, exigirLogin, sair, toast, montarNav });
})();

/** Escapa HTML e aplica a formatação do WhatsApp (*negrito* e _itálico_). */
function formatarWhats(str) {
  if (!str) return '';
  return escaparHtml(str)
    .replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,!?])/g, '$1<em>$2</em>')
    .replace(/\n/g, '<br>');
}

function escaparHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
