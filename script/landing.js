/***********************************************
 * Landing page: estado do login, animações de entrada
 ***********************************************/
(function () {
  document.getElementById('ano').textContent = new Date().getFullYear();
  FitAPI.montarNav(null);

  FitAPI.sessao().then((usuario) => {
    const logado = !!usuario;
    document.body.classList.toggle('logado', logado);
    FitAPI.montarNav(usuario);

    // CTA leva direto ao chat quando já existe sessão
    if (logado) {
      document.querySelectorAll('[data-cta-principal]').forEach((a) => {
        a.href = '/views/chat.html';
        if (a.firstChild && a.firstChild.nodeType === Node.TEXT_NODE) {
          a.firstChild.textContent = 'Abrir o chat ';
        }
      });
    }
  });

  // Revela as seções conforme a rolagem
  const itens = document.querySelectorAll('.revelar');
  if ('IntersectionObserver' in window) {
    const obs = new IntersectionObserver(
      (entradas) => {
        entradas.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('visivel');
            obs.unobserve(e.target);
          }
        });
      },
      { threshold: 0.15 }
    );
    itens.forEach((el, i) => {
      el.style.transitionDelay = `${(i % 4) * 80}ms`;
      obs.observe(el);
    });
  } else {
    itens.forEach((el) => el.classList.add('visivel'));
  }
})();
