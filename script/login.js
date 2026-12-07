/***********************************************
 * Tela de login / cadastro
 ***********************************************/
(function () {
  const params = new URLSearchParams(location.search);

  // Só aceita redirecionar para páginas deste mesmo site
  // (evita links maliciosos do tipo ?next=//site-falso.com ou /\site-falso.com)
  function destinoSeguro(valor) {
    try {
      const url = new URL(valor || '', location.origin);
      if (url.origin === location.origin && url.pathname.startsWith('/views/')) {
        return url.pathname + url.search;
      }
    } catch { /* inválido */ }
    return '/views/chat.html';
  }
  const proximo = destinoSeguro(params.get('next'));

  FitAPI.sessao().then((u) => { if (u) location.replace(proximo); });

  const formEntrar = document.getElementById('form-entrar');
  const formCadastro = document.getElementById('form-cadastro');
  const abas = document.querySelectorAll('[data-aba]');

  function mostrar(aba) {
    abas.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === aba)));
    formEntrar.hidden = aba !== 'entrar';
    formCadastro.hidden = aba !== 'cadastro';
    const form = aba === 'entrar' ? formEntrar : formCadastro;
    form.querySelector('input').focus();
  }

  abas.forEach((b) => b.addEventListener('click', () => mostrar(b.dataset.aba)));
  document.querySelectorAll('[data-ir]').forEach((a) =>
    a.addEventListener('click', (e) => { e.preventDefault(); mostrar(a.dataset.ir); })
  );

  mostrar(params.get('modo') === 'cadastro' ? 'cadastro' : 'entrar');

  async function enviar(form, caminho, validar) {
    const erroEl = form.querySelector('.form-erro');
    const botao = form.querySelector('button[type="submit"]');
    const dados = Object.fromEntries(new FormData(form).entries());
    erroEl.textContent = '';

    const problema = validar(dados);
    if (problema) {
      erroEl.textContent = problema;
      return;
    }

    const textoOriginal = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Aguarde...';
    try {
      // O servidor responde com o cookie de sessão (HttpOnly)
      await FitAPI.req(caminho, { method: 'POST', body: dados });
      location.replace(proximo);
    } catch (err) {
      erroEl.textContent = err.message;
      botao.disabled = false;
      botao.textContent = textoOriginal;
      form.senha.value = '';
    }
  }

  formEntrar.addEventListener('submit', (e) => {
    e.preventDefault();
    enviar(formEntrar, '/auth/login', (d) => {
      if (!d.email || !d.senha) return 'Preencha e-mail e senha.';
    });
  });

  formCadastro.addEventListener('submit', (e) => {
    e.preventDefault();
    enviar(formCadastro, '/auth/cadastro', (d) => {
      if (!d.nome || d.nome.trim().length < 2) return 'Informe seu nome.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return 'Informe um e-mail válido.';
      if (!d.senha || d.senha.length < 8) return 'A senha deve ter pelo menos 8 caracteres.';
      if (!/[A-Za-z]/.test(d.senha) || !/\d/.test(d.senha)) return 'A senha deve conter letras e números.';
    });
  });
})();
