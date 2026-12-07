/***********************************************
 * Estimativa de calorias a partir de texto livre
 * kcal = MET x peso (kg) x horas
 ***********************************************/

// Ordem importa: termos mais específicos primeiro
const ATIVIDADES = [
  { tipo: 'Pular corda', met: 11.0, termos: ['pular corda', 'pulei corda', 'corda'] },
  { tipo: 'Corrida', met: 9.8, kmh: 10, termos: ['corri', 'corrida', 'correr', 'running', 'cooper', 'trote'] },
  { tipo: 'Caminhada', met: 3.8, kmh: 5, termos: ['caminh', 'andei', 'andar', 'trilha'] },
  { tipo: 'Ciclismo', met: 7.5, kmh: 20, termos: ['bike', 'bicicleta', 'pedal', 'ciclismo', 'spinning'] },
  { tipo: 'Natação', met: 7.0, kmh: 2.5, termos: ['nadei', 'nadar', 'natacao', 'piscina'] },
  { tipo: 'Crossfit / HIIT', met: 8.0, termos: ['crossfit', 'hiit', 'funcional', 'tabata'] },
  { tipo: 'Musculação', met: 5.0, termos: ['muscula', 'academia', 'supino', 'agachamento', 'treino de forca', 'leg press'] },
  { tipo: 'Futebol', met: 7.0, termos: ['futebol', 'futsal', 'pelada', 'society'] },
  { tipo: 'Vôlei', met: 4.0, termos: ['volei'] },
  { tipo: 'Basquete', met: 6.5, termos: ['basquete'] },
  { tipo: 'Tênis', met: 7.3, termos: ['tenis', 'beach tennis', 'padel'] },
  { tipo: 'Lutas', met: 7.5, termos: ['luta', 'boxe', 'muay', 'jiu', 'judo', 'karate'] },
  { tipo: 'Dança', met: 5.0, termos: ['danca', 'dancei', 'zumba'] },
  { tipo: 'Yoga / Alongamento', met: 2.5, termos: ['yoga', 'ioga', 'alongamento', 'pilates'] }
];

const GENERICA = { tipo: 'Atividade física', met: 4.5 };

function normalizar(texto) {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function num(s) {
  return parseFloat(String(s).replace(',', '.'));
}

function extrairDuracaoMin(t) {
  if (/meia hora/.test(t)) return 30;

  let total = 0;
  let achou = false;
  let restante = t;

  const h = t.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hora|horas)(?![a-z])/);
  if (h) {
    total += num(h[1]) * 60;
    achou = true;
    let depois = t.slice(h.index + h[0].length);
    // "1h30" ou "1 hora e 30" (sem unidade de distância depois)
    const colado = depois.match(/^\s*(?:e\s*)?(\d{1,2})(?!\s*(?:[.,]\d|km|k\b|metros))/);
    if (colado) {
      total += num(colado[1]);
      depois = depois.slice(colado[0].length).replace(/^\s*(?:min|minutos?)/, '');
    }
    restante = t.slice(0, h.index) + ' ' + depois;
  }

  const m = restante.match(/(\d+)\s*(?:min|mins|minuto|minutos)(?![a-z])/);
  if (m) {
    total += num(m[1]);
    achou = true;
  }

  return achou ? Math.round(total) : null;
}

function extrairDistanciaKm(t) {
  const km = t.match(/(\d+(?:[.,]\d+)?)\s*(?:km|quilometros?|kilometros?)(?![a-z])/);
  if (km) return num(km[1]);
  const m = t.match(/(\d+)\s*(?:metros)(?![a-z])/);
  if (m) return num(m[1]) / 1000;
  return null;
}

function extrairBpm(t) {
  const m = t.match(/(\d{2,3})\s*(?:bpm|batimentos)/) || t.match(/batimentos?[^\d]{0,25}(\d{2,3})/);
  if (!m) return null;
  const v = parseInt(m[1], 10);
  return v >= 40 && v <= 220 ? v : null;
}

function detectarAtividade(t) {
  for (const a of ATIVIDADES) {
    if (a.termos.some((termo) => t.includes(termo))) return a;
  }
  return null;
}

function fatorIntensidade(t) {
  if (/(exaust|muito cansad|intens|pesad|forte|puxad|dificil)/.test(t)) return 1.15;
  if (/(leve|tranquil|devagar|calm|facil)/.test(t)) return 0.85;
  return 1;
}

/**
 * Analisa a descrição e devolve a estimativa ou { erro }.
 */
function estimar(descricao, pesoKg = 70) {
  const t = normalizar(descricao);
  const atividade = detectarAtividade(t) || GENERICA;
  const distanciaKm = extrairDistanciaKm(t);
  const bpm = extrairBpm(t);
  let duracaoMin = extrairDuracaoMin(t);
  let duracaoEstimada = false;

  if (!duracaoMin && distanciaKm && atividade.kmh) {
    duracaoMin = Math.round((distanciaKm / atividade.kmh) * 60);
    duracaoEstimada = true;
  }

  if (!duracaoMin || duracaoMin <= 0) {
    return { erro: 'duracao' };
  }
  if (duracaoMin > 24 * 60) {
    return { erro: 'duracao_invalida' };
  }

  const intensidade = fatorIntensidade(t);
  const calorias = Math.round(atividade.met * intensidade * pesoKg * (duracaoMin / 60));

  return {
    tipo: atividade.tipo,
    generica: atividade === GENERICA,
    met: atividade.met,
    intensidade,
    duracaoMin,
    duracaoEstimada,
    distanciaKm,
    bpm,
    calorias
  };
}

module.exports = { estimar, normalizar };
