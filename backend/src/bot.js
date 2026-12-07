/***********************************************
 * Bot do FitChat — menu de opções (1–4) com estado salvo no banco
 ***********************************************/
const { pool, registrarEvento, FUSO } = require('./db');
const { estimar, normalizar } = require('./calorias');

const MENU =
  'Escolha uma opção:\n\n*1* - Cadastrar Nova Atividade\n*2* - Consultar Atividade do Dia\n*3* - Consultar Atividade do Mês\n*4* - Excluir uma Atividade';

const MENU_CURTO =
  'O que deseja fazer agora?\n*1* - Cadastrar\n*2* - Consultar dia\n*3* - Consultar mês\n*4* - Excluir';

function boasVindas(nome) {
  const primeiro = (nome || '').split(' ')[0];
  return `Olá, *${primeiro}*! Tudo bem?\n\nSeja bem-vindo ao FitChat - seu gerenciador de bem-estar inteligente!\n\n${MENU}\n\n_Digite *0* a qualquer momento para voltar ao menu._`;
}

/* ---------- Datas (sempre no fuso do Brasil) ---------- */
function isoNoFuso(date = new Date()) {
  // en-CA formata como YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function hojeIso() {
  return isoNoFuso();
}

function ontemIso() {
  const [a, m, d] = hojeIso().split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d - 1));
  return dt.toISOString().slice(0, 10);
}

function isoParaBr(iso) {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

function dataValida(a, m, d) {
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Converte "hoje", "ontem", "dd/mm" ou "dd/mm/aaaa" em ISO. */
function interpretarData(texto) {
  const t = normalizar(texto.trim());
  if (/\bhoje\b/.test(t)) return hojeIso();
  if (/\bontem\b/.test(t)) return ontemIso();
  const m = t.match(/(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?/);
  if (!m) return null;
  const d = parseInt(m[1], 10);
  const mes = parseInt(m[2], 10);
  let ano = m[3] ? parseInt(m[3], 10) : parseInt(hojeIso().slice(0, 4), 10);
  if (ano < 100) ano += 2000;
  if (!dataValida(ano, mes, d)) return null;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const NOMES_MES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
];

function fmtDuracao(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`;
}

function fmtKm(km) {
  return `${Number(km).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km`;
}

function linhaAtividade(a) {
  const partes = [`#${a.id} • *${a.tipo}*`, fmtDuracao(a.duracao_min)];
  if (a.distancia_km) partes.push(fmtKm(a.distancia_km));
  partes.push(`🔥 ${a.calorias} kcal`);
  return partes.join(' • ');
}

/* ---------- Handlers por etapa ---------- */
async function cadastrar(usuario, texto) {
  // Data opcional dentro do texto ("ontem", "05/10")
  const t = normalizar(texto);
  let data = hojeIso();
  if (/\bontem\b/.test(t)) data = ontemIso();
  const dataNoTexto = texto.match(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/);
  if (dataNoTexto) data = interpretarData(dataNoTexto[0]) || data;

  const est = estimar(texto, Number(usuario.peso_kg));

  if (est.erro === 'duracao') {
    return {
      respostas: [
        '⚠️ Não consegui identificar *quanto tempo* durou a atividade.\n\nTente algo como:\n_"Corri 5 km em 30 minutos, me senti bem"_\n_"Musculação por 1h10, treino pesado"_\n\nOu digite *0* para voltar ao menu.'
      ],
      proximo: 'cadastro'
    };
  }
  if (est.erro === 'duracao_invalida') {
    return {
      respostas: ['⚠️ A duração informada parece inválida (mais de 24h). Pode revisar?\n\nOu digite *0* para voltar ao menu.'],
      proximo: 'cadastro'
    };
  }

  const { rows } = await pool.query(
    `INSERT INTO atividades (usuario_id, descricao, tipo, duracao_min, distancia_km, bpm, calorias, data)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [usuario.id, texto, est.tipo, est.duracaoMin, est.distanciaKm, est.bpm, est.calorias, data]
  );
  const a = rows[0];

  await registrarEvento(usuario.id, 'atividade_cadastrada', `${a.tipo} • ${a.calorias} kcal`, {
    atividade_id: a.id,
    tipo: a.tipo,
    calorias: a.calorias,
    duracao_min: a.duracao_min,
    data: a.data
  });

  let detalhe = `✅ *Atividade registrada!*\n\n🆔 ID: *#${a.id}*\n🏃 Tipo: *${a.tipo}*\n⏱️ Duração: ${fmtDuracao(a.duracao_min)}${est.duracaoEstimada ? ' (estimada pela distância)' : ''}`;
  if (a.distancia_km) detalhe += `\n📍 Distância: ${fmtKm(a.distancia_km)}`;
  if (a.bpm) detalhe += `\n❤️ Batimentos: ${a.bpm} bpm`;
  detalhe += `\n📅 Data: ${isoParaBr(a.data)}\n🔥 Calorias estimadas: *${a.calorias} kcal*`;
  if (est.intensidade > 1) detalhe += '\n\n_Intensidade alta detectada (+15%)._';
  if (est.intensidade < 1) detalhe += '\n\n_Intensidade leve detectada (-15%)._';
  if (est.generica) detalhe += '\n\n_Não reconheci o tipo do exercício, usei uma estimativa genérica._';
  detalhe += `\n\n_Cálculo: MET ${est.met} × ${usuario.peso_kg} kg × tempo._`;

  return { respostas: [detalhe, MENU_CURTO], proximo: 'idle' };
}

async function consultarDia(usuario, texto) {
  const data = interpretarData(texto);
  if (!data) {
    return {
      respostas: ['⚠️ Data inválida. Informe no formato *dd/mm/aaaa*, ou digite *hoje* / *ontem*.\n\nOu *0* para voltar ao menu.'],
      proximo: 'consulta_dia'
    };
  }

  const { rows } = await pool.query(
    'SELECT * FROM atividades WHERE usuario_id = $1 AND data = $2 ORDER BY id',
    [usuario.id, data]
  );

  await registrarEvento(usuario.id, 'consulta_dia', `Consultou o dia ${isoParaBr(data)}`, {
    data,
    resultados: rows.length
  });

  if (rows.length === 0) {
    return {
      respostas: [`📭 Nenhuma atividade registrada em *${isoParaBr(data)}*.`, MENU_CURTO],
      proximo: 'idle'
    };
  }

  const total = rows.reduce((s, a) => s + a.calorias, 0);
  const tempo = rows.reduce((s, a) => s + a.duracao_min, 0);
  const lista = rows.map(linhaAtividade).join('\n');
  return {
    respostas: [
      `📅 *Atividades de ${isoParaBr(data)}*\n\n${lista}\n\n⏱️ Tempo total: *${fmtDuracao(tempo)}*\n🔥 Total: *${total} kcal*`,
      MENU_CURTO
    ],
    proximo: 'idle'
  };
}

async function consultarMes(usuario) {
  const hoje = hojeIso();
  const [ano, mes] = hoje.split('-').map(Number);
  const inicio = `${ano}-${String(mes).padStart(2, '0')}-01`;

  const { rows } = await pool.query(
    `SELECT data, COUNT(*)::int AS qtd, SUM(calorias)::int AS kcal, SUM(duracao_min)::int AS minutos
       FROM atividades
      WHERE usuario_id = $1 AND data >= $2 AND data <= $3
      GROUP BY data ORDER BY data`,
    [usuario.id, inicio, hoje]
  );
  const { rows: top } = await pool.query(
    `SELECT tipo, COUNT(*)::int AS qtd FROM atividades
      WHERE usuario_id = $1 AND data >= $2 AND data <= $3
      GROUP BY tipo ORDER BY qtd DESC, tipo LIMIT 1`,
    [usuario.id, inicio, hoje]
  );

  const nomeMes = `${NOMES_MES[mes - 1]} de ${ano}`;
  await registrarEvento(usuario.id, 'consulta_mes', `Consultou o mês de ${nomeMes}`, {
    mes: `${ano}-${String(mes).padStart(2, '0')}`,
    dias_ativos: rows.length
  });

  if (rows.length === 0) {
    return {
      respostas: [`📭 Você ainda não registrou atividades em *${nomeMes}*. Que tal começar agora com a opção *1*? 💪`, MENU_CURTO],
      proximo: 'idle'
    };
  }

  const total = rows.reduce((s, r) => s + r.kcal, 0);
  const qtd = rows.reduce((s, r) => s + r.qtd, 0);
  const minutos = rows.reduce((s, r) => s + r.minutos, 0);
  const dias = rows
    .map((r) => `• ${isoParaBr(r.data).slice(0, 5)} — ${r.qtd} atividade(s) • ${r.kcal} kcal`)
    .join('\n');

  return {
    respostas: [
      `📊 *Resumo de ${nomeMes}*\n\n${dias}\n\n✅ Atividades: *${qtd}*\n📆 Dias ativos: *${rows.length}*\n⏱️ Tempo total: *${fmtDuracao(minutos)}*\n🔥 Calorias: *${total} kcal*\n📈 Média por dia ativo: *${Math.round(total / rows.length)} kcal*${top[0] ? `\n🏆 Mais praticada: *${top[0].tipo}*` : ''}`,
      MENU_CURTO
    ],
    proximo: 'idle'
  };
}

async function excluir(usuario, texto) {
  const m = texto.match(/\d+/);
  if (!m || m[0].length > 9) {
    return {
      respostas: ['⚠️ Informe apenas o *número do ID* da atividade (ex.: *12*).\n\nOu *0* para voltar ao menu.'],
      proximo: 'excluir'
    };
  }
  const id = parseInt(m[0], 10);
  const { rows } = await pool.query(
    'DELETE FROM atividades WHERE id = $1 AND usuario_id = $2 RETURNING *',
    [id, usuario.id]
  );
  if (rows.length === 0) {
    return {
      respostas: [`❌ Não encontrei a atividade *#${id}* na sua conta.`, MENU_CURTO],
      proximo: 'idle'
    };
  }
  const a = rows[0];
  await registrarEvento(usuario.id, 'atividade_excluida', `Excluiu #${a.id} • ${a.tipo}`, {
    atividade_id: a.id,
    tipo: a.tipo,
    calorias: a.calorias,
    data: a.data
  });
  return {
    respostas: [`🗑️ Atividade *#${a.id}* (${a.tipo} de ${isoParaBr(a.data)}) excluída com sucesso.`, MENU_CURTO],
    proximo: 'idle'
  };
}

async function abrirExclusao(usuario) {
  const { rows } = await pool.query(
    'SELECT * FROM atividades WHERE usuario_id = $1 ORDER BY data DESC, id DESC LIMIT 5',
    [usuario.id]
  );
  if (rows.length === 0) {
    return {
      respostas: ['A opção selecionada foi: \n*4 - Excluir uma Atividade*.\n\n📭 Você ainda não possui atividades para excluir.', MENU_CURTO],
      proximo: 'idle'
    };
  }
  const lista = rows.map((a) => `${linhaAtividade(a)} • ${isoParaBr(a.data)}`).join('\n');
  return {
    respostas: [
      `A opção selecionada foi: \n*4 - Excluir uma Atividade*.\n\nSuas atividades mais recentes:\n${lista}\n\nPor favor, digite o *ID* do exercício que deseja deletar.`
    ],
    proximo: 'excluir'
  };
}

/* ---------- Roteador principal ---------- */
async function processar(usuario, texto) {
  const estado = usuario.chat_estado || 'idle';
  const t = normalizar(texto.trim());

  // Voltar ao menu a qualquer momento
  if (t === '0' || t === 'menu' || t === 'voltar' || t === 'cancelar') {
    return { respostas: [MENU], proximo: 'idle' };
  }

  if (estado === 'idle') {
    switch (t) {
      case '1':
        return {
          respostas: [
            'A opção selecionada foi: \n*1 - Cadastrar Nova Atividade*.\n\nVamos dar continuidade ao processo. Por favor, responda à pergunta abaixo:\n*Qual exercício você deseja cadastrar?*\n\nForneça um breve resumo com as seguintes informações:\n- Qual foi a atividade realizada?\n- Quanto tempo durou?\n- Como se sentiu durante o exercício?\n- Distância percorrida (se aplicável)?\n- Batimentos cardíacos (se souber)?\n\n_Exemplo: "Corri 5 km em 32 minutos, me senti cansado, 150 bpm"_'
          ],
          proximo: 'cadastro'
        };
      case '2':
        return {
          respostas: ['A opção selecionada foi: \n*2 - Consultar Atividade do Dia*.\n\nPor favor, informe o dia no formato: *dd/mm/aaaa* (ou digite *hoje* / *ontem*).'],
          proximo: 'consulta_dia'
        };
      case '3': {
        const r = await consultarMes(usuario);
        r.respostas.unshift('A opção selecionada foi: \n*3 - Consultar Atividade do Mês*.\n\nEstamos processando as informações solicitadas. Aguarde um momento, por favor.');
        return r;
      }
      case '4':
        return abrirExclusao(usuario);
      default:
        return { respostas: [`Por favor, escolha uma opção válida:\n\n${MENU}`], proximo: 'idle' };
    }
  }

  switch (estado) {
    case 'cadastro':
      return cadastrar(usuario, texto);
    case 'consulta_dia':
      return consultarDia(usuario, texto);
    case 'excluir':
      return excluir(usuario, texto);
    default:
      return { respostas: [MENU], proximo: 'idle' };
  }
}

module.exports = { processar, boasVindas };
