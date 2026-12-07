/***********************************************
 * FitChat — simulador de WhatsApp ligado ao backend
 * O estado da conversa e as mensagens ficam salvos no servidor.
 ***********************************************/
FitAPI.exigirLogin().then((usuario) => usuario && iniciarChat(usuario));

function iniciarChat(usuario) {
  const messagesEl = document.getElementById('messages');
  const inputEl = document.getElementById('input');
  const sendBtn = document.getElementById('send');
  const statusEl = document.getElementById('status');

  let enviando = false;
  let ultimoDia = null;

  FitAPI.montarNav(usuario);

  /* ------------------------------------ */
  /* Renderização                         */
  /* ------------------------------------ */
  function chaveDia(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }

  function rotuloDia(ts) {
    const d = new Date(ts);
    const hoje = new Date();
    const ontem = new Date();
    ontem.setDate(hoje.getDate() - 1);
    if (chaveDia(d) === chaveDia(hoje)) return 'Hoje';
    if (chaveDia(d) === chaveDia(ontem)) return 'Ontem';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  }

  function hora(ts) {
    return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function adicionarSeparadorSeNecessario(ts) {
    const chave = chaveDia(ts);
    if (chave === ultimoDia) return;
    ultimoDia = chave;
    const sep = document.createElement('div');
    sep.className = 'separador-dia';
    sep.innerHTML = `<span>${rotuloDia(ts)}</span>`;
    messagesEl.appendChild(sep);
  }

  function renderMensagem(m) {
    adicionarSeparadorSeNecessario(m.criado_em);
    const node = document.createElement('div');
    node.className = 'msg ' + (m.remetente === 'me' ? 'me' : 'bot');
    node.dataset.id = m.id || '';
    node.innerHTML = `
      <div class="content">${formatarWhats(m.texto)}</div>
      <div class="meta">
        <span>${hora(m.criado_em)}</span>${m.remetente === 'me' ? '<span class="check" aria-label="enviada">✓✓</span>' : ''}
      </div>`;
    messagesEl.appendChild(node);
    return node;
  }

  function scrollToBottom() {
    const body = document.getElementById('chatBody');
    body.scrollTop = body.scrollHeight;
  }

  function mostrarDigitando() {
    const el = document.createElement('div');
    el.className = 'msg bot';
    el.id = 'typingIndicator';
    el.innerHTML = '<div class="typing"><div class="dot"></div><div class="dot"></div><div class="dot"></div></div>';
    messagesEl.appendChild(el);
    statusEl.textContent = 'digitando...';
    scrollToBottom();
  }

  function removerDigitando() {
    const el = document.getElementById('typingIndicator');
    if (el) el.remove();
    statusEl.textContent = 'online';
  }

  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ------------------------------------ */
  /* Carregar conversa salva              */
  /* ------------------------------------ */
  async function carregar() {
    try {
      const { mensagens } = await FitAPI.req('/chat/mensagens');
      messagesEl.innerHTML = '';
      ultimoDia = null;
      mensagens.forEach(renderMensagem);
      scrollToBottom();
    } catch (err) {
      messagesEl.innerHTML = `<div class="carregando erro">❌ ${escaparHtml(err.message)}</div>`;
    }
  }

  /* ------------------------------------ */
  /* Envio                                */
  /* ------------------------------------ */
  async function enviar(textoForcado) {
    const texto = (textoForcado ?? inputEl.value).trim();
    if (!texto || enviando) return;

    enviando = true;
    sendBtn.disabled = true;
    inputEl.value = '';
    ajustarAltura();
    inputEl.focus();

    // Mostra a mensagem imediatamente (otimista)
    const provisoria = renderMensagem({ remetente: 'me', texto, criado_em: new Date().toISOString() });
    scrollToBottom();
    mostrarDigitando();

    try {
      const [resposta] = await Promise.all([
        FitAPI.req('/chat/mensagens', { method: 'POST', body: { texto } }),
        esperar(500) // pequena pausa para parecer uma conversa real
      ]);
      provisoria.dataset.id = resposta.enviada.id;
      removerDigitando();

      for (let i = 0; i < resposta.respostas.length; i++) {
        if (i > 0) {
          mostrarDigitando();
          await esperar(450);
          removerDigitando();
        }
        renderMensagem(resposta.respostas[i]);
        scrollToBottom();
      }
    } catch (err) {
      removerDigitando();
      provisoria.classList.add('falhou');
      renderMensagem({ remetente: 'bot', texto: `❌ ${err.message}`, criado_em: new Date().toISOString() });
      scrollToBottom();
    } finally {
      enviando = false;
      sendBtn.disabled = false;
    }
  }

  function ajustarAltura() {
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(inputEl.scrollHeight, 140) + 'px';
  }

  /* ------------------------------------ */
  /* Eventos                              */
  /* ------------------------------------ */
  sendBtn.addEventListener('click', () => enviar());
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      enviar();
    }
  });
  inputEl.addEventListener('input', ajustarAltura);
  document.querySelectorAll('[data-atalho]').forEach((b) =>
    b.addEventListener('click', () => enviar(b.dataset.atalho))
  );

  carregar();
}
