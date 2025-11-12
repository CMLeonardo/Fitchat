/***********************************************
 * FitChat com menu de opções (1–4) e controle de fluxo
 ***********************************************/

const messagesEl = document.getElementById('messages');
const inputEl = document.getElementById('input');
const sendBtn = document.getElementById('send');
const apiEndpointEl = document.getElementById('apiEndpoint');
const apiKeyEl = document.getElementById('apiKey');

// Estado principal do chat
let state = {
  id: 'default',
  messages: JSON.parse(localStorage.getItem('chat_messages_v1') || '[]'),
  loading: false
};

// Estado da conversa (menu interativo)
let conversationState = {
  step: 'idle', // idle | cadastro | consulta_dia | consulta_mes | excluir
  lastChoice: null
};

/* ------------------------------------ */
/* Funções utilitárias e renderização   */
/* ------------------------------------ */
function renderMessages() {
  messagesEl.innerHTML = '';
  for (const m of state.messages) messagesEl.appendChild(renderMessageNode(m));
  scrollToBottom();
}

function renderMessageNode(m) {
  const node = document.createElement('div');
  node.className = 'msg ' + (m.from === 'me' ? 'me' : 'bot');
  node.dataset.id = m.id || '';
  node.innerHTML = `
    <div class="content">${escapeHtml(m.text)}</div>
    <div class="meta">
      <span>${m.from === 'me' ? 'Você' : 'FitChat'}</span><span>•</span><span>${formatTimestamp(m.ts)}</span>
    </div>`;
  return node;
}

function formatTimestamp(ts) {
  const d = new Date(ts);
  return d.toLocaleString();
}

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

function scrollToBottom() {
  const body = document.getElementById('chatBody');
  body.scrollTop = body.scrollHeight;
}

function saveState() {
  localStorage.setItem('chat_messages_v1', JSON.stringify(state.messages));
}

function addMessage(from, text, opts = {}) {
  const m = {
    id: 'm_' + Date.now() + '_' + Math.floor(Math.random() * 9999),
    from,
    text,
    ts: Date.now(),
    ...opts
  };
  state.messages.push(m);
  messagesEl.appendChild(renderMessageNode(m));
  saveState();
  scrollToBottom();
  return m;
}

function showTyping() {
  const el = document.createElement('div');
  el.className = 'msg bot';
  el.id = 'typingIndicator';
  el.innerHTML = `
    <div class="typing">
      <div class="dot"></div><div class="dot"></div><div class="dot"></div>
    </div>
    <div class="meta">
      <span>FitChat</span><span>•</span><span>${formatTimestamp(Date.now())}</span>
    </div>`;
  messagesEl.appendChild(el);
  scrollToBottom();
}

function removeTyping() {
  const el = document.getElementById('typingIndicator');
  if (el) el.remove();
}

/* ------------------------------------ */
/* Chamada de API                       */
/* ------------------------------------ */
async function callApi(step, userInput = null) {
  showTyping();
  try {
    let apiUrl = '';
    let bodyData = {};

    switch (step) {
      case 'cadastro':
        apiUrl = 'https://4pd15vzr1m.execute-api.sa-east-1.amazonaws.com/teste/exercicios';
        method = 'POST';
        bodyData = {
          body: {
            id_usuario: '1234',
            resposta: userInput
          }
        };
        break;

      case 'consulta_dia':
        apiUrl = 'https://4pd15vzr1m.execute-api.sa-east-1.amazonaws.com/teste/exercicios/consulta';
        method = 'POST';
        bodyData = {
          body: {
            id_usuario: '1234',
            dia: userInput
          }
        };
        break;

      case 'consulta_mes':
        apiUrl = 'https://4pd15vzr1m.execute-api.sa-east-1.amazonaws.com/teste/exercicios/consulta';
        method = 'POST';
        bodyData = {
          body: {
            id_usuario: '1234'
          }
        };
        break;

      case 'excluir':
        apiUrl = 'https://4pd15vzr1m.execute-api.sa-east-1.amazonaws.com/teste/apagar';
        method = 'POST';
        bodyData = {
          body: {
            id_usuario: '1234',
            id_registro: userInput
          }
        };
        break;

      default:
        throw new Error('Etapa desconhecida.');
    }

    const res = await fetch(apiUrl, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyData)
    });

    removeTyping();

    if (!res.ok) {
      const errText = await res.text();
      addMessage('bot', `❌ Erro: ${errText}`);
    } else {
      const data = await res.json();
      const reply = data.body?.resposta || data.message || data.reply || JSON.stringify(data);
      addMessage('bot', `✅ ${reply}`);
    }

  } catch (err) {
    removeTyping();
    addMessage('bot', `❌ Erro ao chamar API: ${err.message}`);
  } finally {
    conversationState = { step: 'idle', lastChoice: null };
    addMessage(
      'bot',
      'O que deseja fazer agora?\n1 - Cadastrar\n2 - Consultar dia\n3 - Consultar mês\n4 - Excluir'
    );
  }
}

/* ------------------------------------ */
/* Controle principal de envio          */
/* ------------------------------------ */
async function handleSend() {
  const text = inputEl.value.trim();
  if (!text) return;
  inputEl.value = '';
  inputEl.focus();
  addMessage('me', text);

  // Etapa 1: menu principal
  if (conversationState.step === 'idle') {
    if (['1', '2', '3', '4'].includes(text)) {
      switch (text) {
        case '1':
          conversationState.step = 'cadastro';
          addMessage(
            'bot',
            'A opção selecionada foi: \n*1 - Cadastrar Nova Atividade*.\n\nVamos dar continuidade ao processo. Por favor, responda à pergunta abaixo:\n*Qual exercício você deseja cadastrar?*\n\nForneça um breve resumo com as seguintes informações:\n- Qual foi a atividade realizada?\n- Quanto tempo durou?\n- Como se sentiu durante o exercício?\n- Distância percorrida (se aplicável)?\n- Comeu algo antes?\n- Batimentos cardíacos (se souber)?'
          );
          break;

        case '2':
          conversationState.step = 'consulta_dia';
          addMessage(
            'bot',
            'A opção selecionada foi: \n*2 - Consultar Atividade do Dia*.\n\nPor favor, informe o dia no formato: dd/mm/aaaa'
          );
          break;

        case '3':
          conversationState.step = 'consulta_mes';
          addMessage(
            'bot',
            'A opção selecionada foi: \n*3 - Consultar Atividade do Mês*.\n\nEstamos processando as informações solicitadas. Aguarde um momento, por favor.'
          );
          // 👇 Chama automaticamente a API
          await callApi('consulta_mes');
          return;

        case '4':
          conversationState.step = 'excluir';
          addMessage(
            'bot',
            'A opção selecionada foi: \n*4 - Excluir uma Atividade*.\n\nPor favor, digite o ID do exercício que deseja deletar.'
          );
          break;
      }
      return;
    } else {
      addMessage(
        'bot',
        'Por favor, escolha uma opção válida:\n1 - Cadastrar\n2 - Consultar dia\n3 - Consultar mês\n4 - Excluir'
      );
      return;
    }
  }

  // Etapa 2: conforme o estado atual
  await callApi(conversationState.step, text);
}

/* ------------------------------------ */
/* Eventos e inicialização              */
/* ------------------------------------ */
sendBtn.addEventListener('click', handleSend);
inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    handleSend();
  }
});

renderMessages();

// Resetar mensagens ao recarregar
window.addEventListener('load', () => {
  localStorage.setItem('chat_messages_v1', JSON.stringify([]));
});

// Mensagem inicial de boas-vindas
if (state.messages.length === 0) {
  addMessage(
    'bot',
    'Olá, tudo bem?\n\nSeja bem-vindo ao FitChat - seu gerenciador de bem-estar inteligente!\n\nEscolha uma opção:\n\n*1* - Cadastrar Nova Atividade\n*2* - Consultar Atividade do Dia\n*3* - Consultar Atividade do Mês\n*4* - Excluir uma Atividade\n\n*FitChat*: prático, eficiente e *feito para você*'
  );
}