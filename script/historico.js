/***********************************************
 * Histórico do usuário: resumo, gráfico, atividades,
 * linha do tempo de ações e conversas salvas
 ***********************************************/
FitAPI.exigirLogin().then((usuario) => usuario && iniciarHistorico(usuario));

function iniciarHistorico(usuarioInicial) {
  const $ = (id) => document.getElementById(id);
  const fmtNum = (n) => Number(n || 0).toLocaleString('pt-BR');

  let usuario = usuarioInicial;
  FitAPI.montarNav(usuario);

  /* ---------------- Utilitários ---------------- */
  function isoParaBr(iso, comAno = true) {
    const [a, m, d] = iso.split('-');
    return comAno ? `${d}/${m}/${a}` : `${d}/${m}`;
  }

  function diaSemana(iso) {
    const [a, m, d] = iso.split('-').map(Number);
    return new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  }

  function fmtDuracao(min) {
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const r = min % 60;
    return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`;
  }

  function fmtDataHora(ts) {
    return new Date(ts).toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function tempoRelativo(ts) {
    const seg = Math.round((Date.now() - new Date(ts).getTime()) / 1000);
    if (seg < 60) return 'agora mesmo';
    if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
    if (seg < 86400) return `há ${Math.floor(seg / 3600)} h`;
    if (seg < 86400 * 7) return `há ${Math.floor(seg / 86400)} dia(s)`;
    return fmtDataHora(ts);
  }

  /* ---------------- Perfil ---------------- */
  const formPerfil = $('form-perfil');

  function mostrarSaudacao() {
    $('saudacao').textContent = `Olá, ${usuario.nome.split(' ')[0]}!`;
  }

  $('btn-perfil').addEventListener('click', () => {
    formPerfil.nome.value = usuario.nome;
    formPerfil.peso_kg.value = usuario.peso_kg;
    formPerfil.hidden = !formPerfil.hidden;
    if (!formPerfil.hidden) formPerfil.nome.focus();
  });
  $('cancelar-perfil').addEventListener('click', () => { formPerfil.hidden = true; });

  formPerfil.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      ({ usuario } = await FitAPI.req('/auth/perfil', {
        method: 'PUT',
        body: { nome: formPerfil.nome.value, peso_kg: formPerfil.peso_kg.value }
      }));
      FitAPI.atualizarUsuario(usuario);
      FitAPI.montarNav(usuario);
      mostrarSaudacao();
      formPerfil.hidden = true;
      FitAPI.toast('Perfil atualizado!');
      if (abaAtual === 'eventos') carregarEventos(true);
    } catch (err) {
      FitAPI.toast(err.message, true);
    }
  });

  /* ---------------- Resumo + gráfico ---------------- */
  async function carregarResumo() {
    try {
      const r = await FitAPI.req('/historico/resumo');
      $('ind-kcal').textContent = `${fmtNum(r.geral.calorias)} kcal`;
      $('ind-kcal-extra').textContent = r.geral.atividades
        ? `média de ${fmtNum(Math.round(r.geral.calorias / r.geral.atividades))} kcal por atividade`
        : 'registre sua primeira atividade no chat';
      $('ind-atividades').textContent = fmtNum(r.geral.atividades);
      $('ind-tempo').textContent = r.geral.minutos ? `${fmtDuracao(r.geral.minutos)} de exercício` : '';
      $('ind-kcal-mes').textContent = `${fmtNum(r.mes.calorias)} kcal`;
      $('ind-ativ-mes').textContent = `${fmtNum(r.mes.atividades)} atividade(s) este mês`;
      $('ind-dias-mes').textContent = fmtNum(r.mes.dias_ativos);
      $('ind-dias-total').textContent = `${fmtNum(r.geral.dias_ativos)} dia(s) ativos no total`;

      desenharGrafico(r.ultimos14dias);
      desenharRanking(r.porTipo);
    } catch (err) {
      FitAPI.toast(err.message, true);
    }
  }

  let ultimaSerie = null;
  let redimensionar;
  window.addEventListener('resize', () => {
    clearTimeout(redimensionar);
    redimensionar = setTimeout(() => ultimaSerie && desenharGrafico(ultimaSerie), 150);
  });

  function desenharGrafico(serie) {
    ultimaSerie = serie;
    const el = $('grafico');
    const tooltip = $('tooltip');
    const W = el.clientWidth || 640;
    const H = el.clientHeight || 240;
    const m = { top: 24, right: 8, bottom: 30, left: 44 };
    const iw = W - m.left - m.right;
    const ih = H - m.top - m.bottom;

    const max = Math.max(...serie.map((d) => d.calorias), 0);
    const passo = escalaAgradavel(max);
    const topo = Math.max(passo * 3, passo * Math.ceil(max / passo));
    const y = (v) => m.top + ih - (v / topo) * ih;
    const col = iw / serie.length;
    const larg = Math.max(6, Math.min(28, col - 2 * 2 - 8)); // barra fina com folga entre colunas

    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">`;

    // Grade recessiva
    svg += '<g class="grade">';
    for (let v = 0; v <= topo; v += passo) {
      svg += `<line x1="${m.left}" x2="${W - m.right}" y1="${y(v)}" y2="${y(v)}"></line>`;
      svg += `<text x="${m.left - 8}" y="${y(v) + 4}" text-anchor="end">${fmtNum(v)}</text>`;
    }
    svg += '</g>';

    // Barras: topo arredondado (4px), base reta na linha zero
    const iMax = serie.findIndex((d) => d.calorias === max && max > 0);
    serie.forEach((d, i) => {
      const cx = m.left + col * i + col / 2;
      const x = cx - larg / 2;
      const yTop = y(d.calorias);
      const h = m.top + ih - yTop;
      const r = Math.min(4, h, larg / 2);
      svg += `<g class="coluna" data-i="${i}">`;
      svg += `<rect class="alvo" x="${m.left + col * i}" y="${m.top}" width="${col}" height="${ih}"></rect>`;
      if (h > 0) {
        svg += `<path class="barra" d="M${x},${m.top + ih} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + larg - r} Q${x + larg},${yTop} ${x + larg},${yTop + r} V${m.top + ih} Z"></path>`;
      }
      if (i === iMax) {
        svg += `<text class="rotulo-valor" x="${cx}" y="${yTop - 6}" text-anchor="middle">${fmtNum(d.calorias)}</text>`;
      }
      svg += '</g>';
    });

    // Eixo X: rótulos alternados para não colidir
    svg += '<g class="eixo-x">';
    serie.forEach((d, i) => {
      if (i % 2 !== serie.length % 2 && i !== serie.length - 1) return;
      const cx = m.left + col * i + col / 2;
      const rot = i === serie.length - 1 ? 'hoje' : isoParaBr(d.data, false);
      svg += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${rot}</text>`;
    });
    svg += '</g>';

    if (max === 0) {
      svg += `<text class="vazio-grafico" x="${m.left + iw / 2}" y="${m.top + ih / 2}" text-anchor="middle">Nenhuma caloria registrada nas últimas duas semanas</text>`;
    }
    svg += '</svg>';
    el.innerHTML = svg;

    // Tooltip por coluna
    const svgEl = el.querySelector('svg');
    el.querySelectorAll('.coluna').forEach((g) => {
      g.addEventListener('mouseenter', () => {
        const d = serie[Number(g.dataset.i)];
        const rect = svgEl.getBoundingClientRect();
        const painel = el.parentElement.getBoundingClientRect();
        const escalaX = rect.width / W;
        const escalaY = rect.height / H;
        const cx = (m.left + col * Number(g.dataset.i) + col / 2) * escalaX + rect.left - painel.left;
        const topoY = Math.min(y(d.calorias), m.top + ih) * escalaY + rect.top - painel.top;
        tooltip.innerHTML = `<strong>${fmtNum(d.calorias)} kcal</strong>${diaSemana(d.data)}, ${isoParaBr(d.data)}`;
        tooltip.style.left = `${cx}px`;
        tooltip.style.top = `${topoY}px`;
        tooltip.hidden = false;
      });
      g.addEventListener('mouseleave', () => { tooltip.hidden = true; });
    });

    // Tabela acessível
    $('tabela-grafico').querySelector('tbody').innerHTML = serie
      .map((d) => `<tr><td>${diaSemana(d.data)}, ${isoParaBr(d.data)}</td><td>${fmtNum(d.calorias)} kcal</td></tr>`)
      .join('');
  }

  function escalaAgradavel(max) {
    if (max <= 0) return 100;
    const bruto = max / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(bruto)));
    const n = bruto / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
  }

  function desenharRanking(tipos) {
    const el = $('ranking');
    if (!tipos.length) {
      el.innerHTML = '<li class="vazio ranking-vazio">Sem atividades ainda.</li>';
      return;
    }
    el.innerHTML = tipos
      .map(
        (t, i) => `
        <li>
          <span class="pos">${i + 1}</span>
          <span class="nome">${escaparHtml(t.tipo)}<span class="qtd">${t.qtd} registro(s)</span></span>
          <span class="kcal">${fmtNum(t.calorias)} kcal</span>
        </li>`
      )
      .join('');
  }

  /* ---------------- Atividades ---------------- */
  const filtroMes = $('filtro-mes');

  async function carregarAtividades() {
    const q = filtroMes.value ? `?mes=${filtroMes.value}` : '';
    try {
      const { atividades } = await FitAPI.req(`/historico/atividades${q}`);
      $('vazio-atividades').hidden = atividades.length > 0;
      $('lista-atividades').innerHTML = atividades
        .map(
          (a) => `
          <tr>
            <td class="id">#${a.id}</td>
            <td>${isoParaBr(a.data)}</td>
            <td><span class="tipo">${escaparHtml(a.tipo)}</span><span class="descricao">${escaparHtml(a.descricao)}</span></td>
            <td>${fmtDuracao(a.duracao_min)}</td>
            <td>${a.distancia_km ? `${Number(a.distancia_km).toLocaleString('pt-BR')} km` : '—'}</td>
            <td class="num"><strong>${fmtNum(a.calorias)}</strong> kcal</td>
            <td>
              <button class="btn-excluir" data-excluir="${a.id}" title="Excluir atividade #${a.id}" aria-label="Excluir atividade #${a.id}">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>
              </button>
            </td>
          </tr>`
        )
        .join('');
    } catch (err) {
      FitAPI.toast(err.message, true);
    }
  }

  $('lista-atividades').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-excluir]');
    if (!btn) return;
    const id = btn.dataset.excluir;
    if (!confirm(`Excluir a atividade #${id}? Essa ação não pode ser desfeita.`)) return;
    try {
      await FitAPI.req(`/historico/atividades/${id}`, { method: 'DELETE' });
      FitAPI.toast(`Atividade #${id} excluída.`);
      carregarAtividades();
      carregarResumo();
    } catch (err) {
      FitAPI.toast(err.message, true);
    }
  });

  filtroMes.addEventListener('change', carregarAtividades);
  $('limpar-filtro').addEventListener('click', () => {
    filtroMes.value = '';
    carregarAtividades();
  });

  /* ---------------- Linha do tempo ---------------- */
  const ICONES = {
    conta_criada: '🎉',
    login: '🔑',
    logout: '👋',
    atividade_cadastrada: '🏃',
    atividade_excluida: '🗑️',
    consulta_dia: '📅',
    consulta_mes: '📊',
    perfil_atualizado: '⚙️'
  };
  let ultimoEventoId = null;

  async function carregarEventos(reiniciar = false) {
    if (reiniciar) {
      ultimoEventoId = null;
      $('timeline').innerHTML = '';
    }
    const q = ultimoEventoId ? `&antes=${ultimoEventoId}` : '';
    try {
      const { eventos, temMais } = await FitAPI.req(`/historico/eventos?limite=30${q}`);
      if (eventos.length) ultimoEventoId = eventos[eventos.length - 1].id;
      $('timeline').insertAdjacentHTML(
        'beforeend',
        eventos
          .map(
            (ev) => `
            <li>
              <span class="icone" aria-hidden="true">${ICONES[ev.tipo] || '•'}</span>
              <div>
                <p class="desc">${escaparHtml(ev.descricao)}</p>
                <span class="quando" title="${fmtDataHora(ev.criado_em)}">${tempoRelativo(ev.criado_em)}</span>
              </div>
            </li>`
          )
          .join('')
      );
      $('vazio-eventos').hidden = $('timeline').children.length > 0;
      $('mais-eventos').hidden = !temMais;
    } catch (err) {
      FitAPI.toast(err.message, true);
    }
  }

  $('mais-eventos').addEventListener('click', () => carregarEventos());

  /* ---------------- Conversas ---------------- */
  async function carregarConversas() {
    try {
      const { conversas } = await FitAPI.req('/historico/conversas');
      const lista = $('dias-conversa');
      if (!conversas.length) {
        lista.innerHTML = '';
        $('conversa-visor').innerHTML = '<p class="vazio">Você ainda não conversou com o FitChat.</p>';
        return;
      }
      lista.innerHTML = conversas
        .map(
          (c) => `
          <li><button data-dia="${c.data}">
            <strong>${diaSemana(c.data)}, ${isoParaBr(c.data)}</strong>
            <span>${c.mensagens} mensagens • ${c.enviadas} enviadas</span>
          </button></li>`
        )
        .join('');
      abrirConversa(conversas[0].data);
    } catch (err) {
      FitAPI.toast(err.message, true);
    }
  }

  async function abrirConversa(dia) {
    document.querySelectorAll('[data-dia]').forEach((b) =>
      b.setAttribute('aria-current', String(b.dataset.dia === dia))
    );
    const visor = $('conversa-visor');
    visor.innerHTML = '<p class="vazio">Carregando...</p>';
    try {
      const { mensagens } = await FitAPI.req(`/historico/conversas/${dia}`);
      visor.innerHTML = mensagens
        .map(
          (m) => `
          <div class="msg ${m.remetente === 'me' ? 'me' : 'bot'}">
            ${formatarWhats(m.texto)}
            <div class="meta">${new Date(m.criado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
          </div>`
        )
        .join('');
      visor.scrollTop = 0;
    } catch (err) {
      visor.innerHTML = `<p class="vazio">${escaparHtml(err.message)}</p>`;
    }
  }

  $('dias-conversa').addEventListener('click', (e) => {
    const b = e.target.closest('[data-dia]');
    if (b) abrirConversa(b.dataset.dia);
  });

  /* ---------------- Abas ---------------- */
  let abaAtual = 'atividades';
  const carregadas = new Set(['atividades']);

  document.querySelectorAll('[data-aba]').forEach((b) =>
    b.addEventListener('click', () => {
      abaAtual = b.dataset.aba;
      document.querySelectorAll('[data-aba]').forEach((x) =>
        x.setAttribute('aria-selected', String(x === b))
      );
      ['atividades', 'eventos', 'conversas'].forEach((n) => {
        $(`aba-${n}`).hidden = n !== abaAtual;
      });
      if (!carregadas.has(abaAtual)) {
        carregadas.add(abaAtual);
        if (abaAtual === 'eventos') carregarEventos(true);
        if (abaAtual === 'conversas') carregarConversas();
      }
    })
  );

  /* ---------------- Início ---------------- */
  mostrarSaudacao();
  carregarResumo();
  carregarAtividades();
}
