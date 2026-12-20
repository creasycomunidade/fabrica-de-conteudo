// Montagem: linha do tempo dos vídeos criados pela fábrica.
// The preview is the page the render films (iframe), so what is on screen is what gets exported.
import { $, $$, esc, ico, pintarIcones, api, aviso, falhou, enviar, acompanhar, tela, slideHtml, lerSlides, fmtT, S, carregarClientes } from './app.js';

const NOMES = { deco: 'Enfeite', gigante: 'Palavra gigante', topo: 'Topo', faixa: 'Faixa', eyebrow: 'Texto pequeno', num: 'Número', titulo: 'Título', texto: 'Texto', produto: 'Imagem', item: 'Item', estrela: 'Estrela', selo: 'Selo', preco: 'Preço', cta: 'Botão', barra: 'Progresso' };
const ENTRADAS = { '': 'Padrão do modelo', sobe: 'Sobe', desce: 'Desce', esquerda: 'Vem da esquerda', direita: 'Vem da direita', cresce: 'Cresce', gira: 'Gira', surge: 'Surge (só aparece)', nenhum: 'Sem animação' };
const TRANSICOES = { '': 'Automática', cortina: 'Cortina', lateral: 'Lateral', circulo: 'Círculo', corte: 'Corte seco' };
const SONS = ['whoosh', 'pop', 'ding', 'click'];
const IMAGENS = 'image/png,image/jpeg,image/webp';
const copia = o => JSON.parse(JSON.stringify(o));
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const r2 = v => +v.toFixed(2);

export async function telaMontagem(q) {
  const pasta = q.get('pasta');
  const pc = await api(`/api/peca?pasta=${encodeURIComponent(pasta)}`);
  if (!pc.spec?.cenas?.length) throw new Error('Esta peça não é um vídeo criado pela fábrica.');
  if (pc.cliente !== S.cliente) { S.cliente = pc.cliente; await carregarClientes(); }
  const marca = await api(`/api/clientes/${pc.cliente}`);
  const produtos = marca.produtosLista || [];
  let cenas = copia(pc.spec.cenas), musica = pc.spec.musica || null;
  const hist = [];
  let m = null; // current preview: page window, durations, scene starts, elements, audio
  let t = 1.2, tocando = false, relogio = 0, atual = 0, pxs = 80;
  let sel = null; // { tipo: 'item', chave } (of the current scene) | { tipo: 'som', cena, i }

  tela.innerHTML = `<div class="cab"><div><a class="sub" href="#/peca?pasta=${encodeURIComponent(pasta)}">${ico('voltar')} Peça</a><h1 style="margin-top:6px">${esc(pasta.split('/').pop().replace(/^\d{4}-\d{2}-\d{2}-/, ''))}</h1><p class="sub">Clique num item do vídeo para mover, aumentar ou trocar · espaço = play/pausa · Ctrl+Z = desfazer</p></div>
      <div class="linha"><button class="btn ghost" id="mDesfazer">${ico('desfazer')}Desfazer</button><button class="btn" id="mGerar">${ico('baixar')}Gerar vídeo</button></div></div>
    <div class="ed mo"><div class="ed-palco"><div class="mo-quadro" id="mQuadro"><div class="mo-toque" id="mToque"><div class="mo-caixa" id="mCaixa" hidden><i id="mAlca" title="Arraste para mudar o tamanho"></i></div></div><div class="mo-carga" id="mCarga">Montando a prévia…</div></div>
        <div class="ed-ctl"><button class="icobtn ed-play" id="mPlay" title="Play/pausa" aria-label="Play ou pausa">${ico('play')}</button><b id="mTempo">0:00.0</b><span class="sub" id="mTotal"></span></div></div>
      <div class="ed-lado"><div class="ed-ferr">
          <span class="ed-som"><select class="inp peq" id="mEfeito" aria-label="Efeito sonoro">${SONS.map(e => `<option>${e}</option>`).join('')}</select><button class="btn ghost peq" id="mSom">${ico('som')}Som aqui</button></span>
          <button class="btn ghost peq" id="mMusica">${ico('audio')}Pôr música</button><span class="sub" id="mSalvo" role="status"></span></div>
        <div id="mAvisos"></div><div id="mItem"></div><div id="mCena"></div></div></div>
    <div class="ed-tl"><div class="ed-rot" id="mRot"></div><div class="ed-tl-sc" id="mSc"><div class="ed-tl-in" id="mTl"></div></div></div>`;
  const quadro = $('#mQuadro'), toque = $('#mToque'), tl = $('#mTl'), sc = $('#mSc');
  const vivo = () => document.body.contains(quadro);

  // ---- saving: every change goes to peca.json; the MP4 only changes on "Gerar vídeo" ----
  let sujo = false, tSalvar;
  const agendarSalvar = ms => { clearTimeout(tSalvar); tSalvar = setTimeout(() => salvar().catch(() => {}), ms); };
  async function salvar() {
    clearTimeout(tSalvar);
    if (!sujo) return;
    sujo = false;
    try {
      await api('/api/montagem', { method: 'PUT', body: { pasta, cenas, musica } });
      if (vivo()) $('#mSalvo').textContent = 'Salvo. Falta gerar o vídeo.';
    } catch (e) {
      sujo = true;
      falhou(e);
      if (vivo()) { $('#mSalvo').textContent = 'Não salvo'; agendarSalvar(5000); }
      throw e;
    }
  }
  const estado = () => JSON.stringify({ cenas, musica });
  function depois(painel = true) {
    sujo = true;
    atual = Math.min(atual, cenas.length - 1);
    $('#mSalvo').textContent = 'Salvando…';
    agendarSalvar(500); agendarMontar(); desenharTL();
    if (painel) desenharPainel();
  }
  const mudar = (fn, painel) => { const antes = estado(); fn(); if (estado() === antes) return; hist.push(antes); depois(painel); };
  const desfazer = () => { if (!hist.length) return aviso('Nada para desfazer'); ({ cenas, musica } = JSON.parse(hist.pop())); sel = null; depois(); aviso('Desfeito'); };
  const ajusteDe = chave => cenas[atual]?.ajustes?.[chave] || {};
  const ajustar = (chave, campos, painel) => mudar(() => {
    const c = cenas[atual], a = { ...ajusteDe(chave), ...campos };
    for (const k of Object.keys(a)) if (a[k] === undefined || a[k] === '' || a[k] === false) delete a[k];
    c.ajustes = { ...c.ajustes, [chave]: a };
    if (!Object.keys(a).length) delete c.ajustes[chave];
    if (!Object.keys(c.ajustes).length) delete c.ajustes;
  }, painel);

  // ---- preview: builds the new page behind the current one and swaps when ready ----
  let vez = 0, tMontar;
  const agendarMontar = () => { clearTimeout(tMontar); tMontar = setTimeout(montar, 250); };
  async function montar() {
    const minha = ++vez;
    const velha = () => minha !== vez || !vivo();
    let f;
    try {
      const r = await api('/api/montagem/previa', { body: { pasta, cenas, musica } });
      if (velha()) return;
      f = Object.assign(document.createElement('iframe'), { title: 'Prévia do vídeo', tabIndex: -1 });
      f.style.cssText = `width:${r.w}px;height:${r.h}px;opacity:0`;
      quadro.style.aspectRatio = `${r.w}/${r.h}`;
      quadro.style.setProperty('--prop', r.w / r.h);
      const carregou = new Promise(ok => { f.onload = ok; setTimeout(ok, 8000); });
      f.srcdoc = r.html;
      quadro.prepend(f);
      await carregou;
      if (velha()) return f.remove();
      const b = await f.contentWindow.__build(r.cfg);
      if (velha()) return f.remove();
      m?.sons.forEach(x => x.pause());
      let s = 0;
      m = { ...r, ...b, win: f.contentWindow, duracoes: r.cfg.duracoes, somas: r.cfg.duracoes.map(d => (s += d) - d) };
      m.falas = r.audios.map(a => ({ ...a, som: new Audio(a.arquivo) }));
      m.trilha = r.musica ? Object.assign(new Audio(r.musica), { volume: r.audios.length ? 0.16 : 1 }) : null; // same levels as the render
      m.sons = [...m.falas.map(a => a.som), ...(m.trilha ? [m.trilha] : [])];
      escalar(); ir(t);
      f.style.opacity = 1;
      $$('iframe', quadro).forEach(x => x !== f && x.remove());
      $('#mCarga').hidden = true;
      $('#mAvisos').innerHTML = [...b.avisos, ...(r.pendentes.length ? [`Cena ${r.pendentes.map(i => i + 1).join(', ')}: narração nova. Ela só é criada ao gerar o vídeo (usa créditos da ElevenLabs).`] : [])].map(a => `<div class="nota">${esc(a)}</div>`).join('');
      desenharTL(); desenharPainel(true);
    } catch (e) {
      f?.remove();
      if (velha()) return;
      if (!m) $('#mCarga').textContent = 'Não consegui montar a prévia.';
      falhou(e);
    }
  }
  const zoom = () => quadro.clientWidth / m.w;
  const escalar = () => m && $$('iframe', quadro).forEach(f => (f.style.transform = `scale(${zoom()})`));
  const cenaEm = x => { let i = 0; m.somas.forEach((s, j) => { if (x >= s - 0.001) i = j; }); return i; };
  const fimDe = i => m.somas[i] + m.duracoes[i];
  function ir(x) {
    t = limitar(x, 0.01, m.duracao - 0.03); // the timeline shows nothing at exactly 0
    m.win.TL.seek(t, false);
    relogio = performance.now() - t * 1000;
    const c = cenaEm(t);
    if (c !== atual) { atual = Math.min(c, cenas.length - 1); if (sel?.tipo === 'item') sel = null; desenharTL(); desenharPainel(); }
  }
  const alvo = chave => m?.win.document.querySelector(`.cena[data-i="${atual}"] [data-chave="${chave}"]`);
  const itemDe = chave => m.itens.find(x => x.cena === atual && x.chave === chave);
  // Jumps to a moment when the element is already settled on screen.
  function mostrar(chave) { const it = itemDe(chave); if (it) ir(limitar(m.inicios[atual] + it.entra + 1.2, m.somas[atual] + 0.5, Math.max(m.somas[atual], fimDe(atual) - 0.5))); }

  // ---- timeline ----
  function desenharTL() {
    if (!m) return;
    const dur = m.duracao;
    pxs = Math.max((sc.clientWidth - 24) / dur, 40);
    const X = x => `${(x * pxs).toFixed(1)}px`, W = d => `${Math.max(4, d * pxs).toFixed(1)}px`;
    const itens = m.itens.filter(x => x.cena === atual);
    const sons = cenas.flatMap((c, i) => (c.sons || []).map((s, j) => ({ ...s, cena: i, i: j }))).filter(s => m.inicios[s.cena] !== undefined);
    let regua = '';
    for (let s = 0; s <= dur; s++) regua += `<span class="ed-tick" style="left:${X(s)}">${fmtT(s).replace(/\.\d$/, '')}</span>`;
    const on = it => (sel?.tipo === 'item' && sel.chave === it.chave ? 'on' : '');
    const nome = it => `${NOMES[it.nome] || it.nome}${it.chave.includes(':') ? ` ${+it.chave.split(':')[1] + 1}` : ''}`;
    $('#mRot').innerHTML = `<span>Tempo</span><span>Cenas</span>${itens.map(it => `<button type="button" data-item="${it.chave}" class="${on(it)}" title="${esc(it.texto)}">${esc(nome(it))}</button>`).join('')}<span>Sons</span><span>Narração</span>`;
    tl.style.width = `${dur * pxs + 24}px`;
    tl.innerHTML = `<div class="ed-tr regua">${regua}</div>
      <div class="ed-tr fala">${cenas.slice(0, m.somas.length).map((c, i) => `<div class="mo-cena ${i === atual ? 'on' : ''}" style="left:${X(m.somas[i])};width:${W(m.duracoes[i])}">${i + 1}. ${esc(String(c.titulo || '').replace(/\*/g, '').replace(/\n/g, ' '))}<i data-borda="${i}" title="Arraste para mudar a duração"></i></div>`).join('')}</div>
      ${itens.map(it => `<div class="ed-tr"><div class="ed-b mo-item ${on(it)} ${ajusteDe(it.chave).oculto ? 'off' : ''}" data-item="${it.chave}" style="left:${X(m.inicios[atual] + it.entra)};width:${W(fimDe(atual) - m.inicios[atual] - it.entra)}" title="Arraste para mudar quando entra">${esc(it.texto || nome(it))}</div></div>`).join('')}
      <div class="ed-tr">${sons.map(s => `<div class="ed-b som ${sel?.tipo === 'som' && sel.cena === s.cena && sel.i === s.i ? 'on' : ''}" data-som="${s.cena}:${s.i}" style="left:${X(m.inicios[s.cena] + s.em)}">${esc(s.efeito)}</div>`).join('')}</div>
      <div class="ed-tr">${m.falas.map(a => `<div class="ed-b zoom" style="left:${X(a.ini)};width:${W(a.dur)}">${esc(cenas[a.cena]?.fala || '')}</div>`).join('')}${m.pendentes.map(i => `<div class="ed-b zoom mo-nova" style="left:${X(m.somas[i])};width:${W(m.duracoes[i])}">narração nova</div>`).join('')}</div>
      <div class="ed-ph" id="mPh" style="left:${X(t)}"></div>`;
  }
  $('#mRot').addEventListener('click', ev => {
    const b = ev.target.closest('[data-item]'); if (!b) return;
    pausar(); sel = { tipo: 'item', chave: b.dataset.item }; mostrar(sel.chave); desenharTL(); desenharPainel();
  });

  let arrasto = null;
  const tDe = ev => (ev.clientX - tl.getBoundingClientRect().left) / pxs;
  tl.addEventListener('pointerdown', ev => {
    if (!m || ev.button) return;
    pausar();
    const borda = ev.target.closest('[data-borda]'), som = ev.target.closest('[data-som]'), item = ev.target.closest('[data-item]');
    arrasto = { x0: ev.clientX, t0: tDe(ev), tipo: 'tempo', mexeu: false };
    if (borda) Object.assign(arrasto, { tipo: 'borda', i: +borda.dataset.borda, el: borda.parentElement });
    else if (som) { const [c, i] = som.dataset.som.split(':').map(Number); Object.assign(arrasto, { tipo: 'som', c, i, el: som, base: m.inicios[c] + cenas[c].sons[i].em }); }
    else if (item) Object.assign(arrasto, { tipo: 'item', chave: item.dataset.item, el: item, base: itemDe(item.dataset.item).entra });
    else ir(arrasto.t0);
    tl.setPointerCapture(ev.pointerId);
  });
  tl.addEventListener('pointermove', ev => {
    const a = arrasto; if (!a) return;
    if (Math.abs(ev.clientX - a.x0) > 3) a.mexeu = true;
    if (!a.mexeu) return;
    const d = tDe(ev) - a.t0;
    if (a.tipo === 'tempo') ir(tDe(ev));
    if (a.tipo === 'borda') { a.v = limitar(m.duracoes[a.i] + d, 0.8, 60); a.el.style.width = `${a.v * pxs}px`; $('#mTempo').textContent = `${a.v.toFixed(1)} s`; }
    if (a.tipo === 'item') { a.v = limitar(a.base + d, 0, Math.max(0, m.duracoes[atual] - 0.3)); a.el.style.left = `${(m.inicios[atual] + a.v) * pxs}px`; }
    if (a.tipo === 'som') { a.v = limitar(a.base + d, 0, m.duracao - 0.05); a.el.style.left = `${a.v * pxs}px`; }
  });
  const soltar = ev => {
    const a = arrasto; arrasto = null;
    if (!a || a.tipo === 'tempo') return;
    if (ev.type === 'pointercancel') return desenharTL();
    if (a.tipo === 'borda') return a.mexeu ? mudar(() => { cenas[a.i].duracao = r2(a.v); }) : undefined;
    if (a.tipo === 'item') {
      sel = { tipo: 'item', chave: a.chave };
      if (a.mexeu) return ajustar(a.chave, { entra: r2(a.v) });
      mostrar(a.chave);
    }
    if (a.tipo === 'som') {
      if (a.mexeu) return mudar(() => {
        const [s] = cenas[a.c].sons.splice(a.i, 1);
        if (!cenas[a.c].sons.length) delete cenas[a.c].sons;
        porSom(a.v, s.efeito);
      });
      ir(a.base); sel = { tipo: 'som', cena: a.c, i: a.i };
    }
    desenharTL(); desenharPainel();
  };
  tl.addEventListener('pointerup', soltar);
  tl.addEventListener('pointercancel', soltar);
  function porSom(x, efeito) {
    const c = cenaEm(x), s = (cenas[c].sons ||= []);
    s.push({ em: r2(x - m.inicios[c]), efeito });
    sel = { tipo: 'som', cena: c, i: s.length - 1 };
  }
  function tirarSom() { const s = sel; mudar(() => { const l = cenas[s.cena].sons; l.splice(s.i, 1); if (!l.length) delete cenas[s.cena].sons; sel = null; }); }
  const ouvir = e => new Audio(m.sfx[e]).play().catch(() => {});

  // ---- stage: click selects, drag moves, corner resizes ----
  let mover = null;
  const noVideo = ev => { const r = quadro.getBoundingClientRect(); return [(ev.clientX - r.left) / zoom(), (ev.clientY - r.top) / zoom()]; };
  toque.addEventListener('pointerdown', ev => {
    if (!m || ev.button) return;
    pausar();
    const [x, y] = noVideo(ev);
    if (ev.target.id === 'mAlca') {
      const b = alvo(sel.chave).getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      mover = { escala: true, chave: sel.chave, base: ajusteDe(sel.chave), cx, cy, d0: Math.hypot(x - cx, y - cy) || 1 };
    } else {
      const el = m.win.document.elementsFromPoint(x, y).map(e => e.closest('[data-chave]')).find(e => e && +e.closest('.cena').dataset.i === atual);
      sel = el ? { tipo: 'item', chave: el.dataset.chave } : null;
      desenharTL(); desenharPainel();
      if (!el) return;
      mover = { chave: el.dataset.chave, base: ajusteDe(el.dataset.chave), x, y };
    }
    toque.setPointerCapture(ev.pointerId);
  });
  toque.addEventListener('pointermove', ev => {
    if (!mover) return;
    const [x, y] = noVideo(ev), b = mover.base;
    if (mover.escala) mover.v = { escala: r2(limitar((b.escala || 1) * Math.hypot(x - mover.cx, y - mover.cy) / mover.d0, 0.2, 4)) };
    else if (mover.v || Math.hypot(x - mover.x, y - mover.y) > 12) mover.v = { x: r2((b.x || 0) + (x - mover.x) / m.w * 100), y: r2((b.y || 0) + (y - mover.y) / m.h * 100) };
    const el = alvo(mover.chave);
    if (mover.v && el) m.win.posicionar(el, { ...b, ...mover.v });
  });
  const largar = ev => { const a = mover; mover = null; if (!a?.v) return; if (ev.type === 'pointercancel') return montar(); ajustar(a.chave, a.v); };
  toque.addEventListener('pointerup', largar);
  toque.addEventListener('pointercancel', largar);

  // ---- side panel ----
  const lado = $('.mo .ed-lado');
  function desenharPainel(preservar = false) {
    if (!m) return;
    if (preservar && lado.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; // user is typing
    $('#mMusica').innerHTML = `${ico('audio')}${musica ? 'Remover música' : 'Pôr música'}`;
    const el = $('#mItem'), it = sel?.tipo === 'item' && itemDe(sel.chave), som = sel?.tipo === 'som' && cenas[sel.cena]?.sons?.[sel.i];
    if (som) {
      el.innerHTML = `<div class="card form"><b>Som da cena ${sel.cena + 1}</b><div class="mo-campos"><label>Efeito<select class="inp peq" data-som-k="efeito">${SONS.map(e => `<option ${e === som.efeito ? 'selected' : ''}>${e}</option>`).join('')}</select></label>
        <label>Quando (s da cena)<input class="inp peq" type="number" step="0.05" data-som-k="em" value="${som.em}"></label></div>
        <div class="linha"><button class="btn ghost peq" data-a="ouvir">${ico('play')}Ouvir</button><button class="btn ghost peq" data-a="tirar-som">${ico('lixo')}Remover som</button></div></div>`;
    } else if (it) {
      const a = ajusteDe(sel.chave);
      const num = (k, rot, v, passo) => `<label>${rot}<input class="inp peq" type="number" step="${passo}" data-aj="${k}" value="${v}"></label>`;
      el.innerHTML = `<div class="card form"><b>${esc(NOMES[it.nome] || it.nome)}${it.texto ? ` <span class="sub" style="font-weight:400">${esc(it.texto)}</span>` : ''}</b>
        <div class="mo-campos">${num('escala', 'Tamanho (%)', Math.round((a.escala || 1) * 100), 5)}${num('giro', 'Giro (graus)', a.giro || 0, 1)}${num('x', 'Horizontal (%)', a.x || 0, 1)}${num('y', 'Vertical (%)', a.y || 0, 1)}${num('entra', 'Entra em (s)', r2(it.entra), 0.05)}
          <label>Como entra<select class="inp peq" data-aj="efeito">${Object.entries(ENTRADAS).map(([v, n]) => `<option value="${v}" ${v === (a.efeito || '') ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
        <div class="linha">${it.nome === 'produto' ? `<button class="btn ghost peq" data-a="trocar">${ico('imagem')}Trocar imagem</button>` : ''}<button class="btn ghost peq" data-a="ocultar">${ico(a.oculto ? 'olho' : 'olhoX')}${a.oculto ? 'Mostrar' : 'Esconder'}</button>${Object.keys(a).length ? `<button class="btn ghost peq" data-a="restaurar">${ico('desfazer')}Voltar ao original</button>` : ''}</div></div>`;
    } else el.innerHTML = '';
    const c = cenas[atual];
    $('#mCena').innerHTML = `<div class="card form"><div class="mo-campos"><label>Transição de entrada<select class="inp peq" id="mTrans" ${atual ? '' : 'disabled'}>${Object.entries(TRANSICOES).map(([v, n]) => `<option value="${v}" ${v === (c.transicao || '') ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class="linha"><button class="btn ghost peq" data-a="fundo">${ico('imagem')}${c.fundo ? 'Trocar fundo' : 'Imagem de fundo'}</button>${c.fundo ? `<button class="btn ghost peq" data-a="tirar-fundo">${ico('x')}Tirar fundo</button>` : ''}</div></div>${slideHtml(c, atual, cenas.length, true, produtos)}`;
    $('#mCena .slide').open = true;
    pintarIcones(lado);
  }
  const escolher = (accept, tipo, fn) => {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept });
    inp.onchange = async () => { try { aviso('Enviando…'); fn((await enviar(inp.files[0], pc.cliente, tipo)).caminho); } catch (e) { falhou(e); } };
    inp.click();
  };
  function trocarImagem(c, caminho) {
    if (['mockup', 'topico', 'cards', 'comente'].includes(c.layout) || (c.layout === 'capa' && !c.produto)) { c.imagem = caminho; return; }
    // The price comes from the registered product; keep it when only the picture changes.
    const p = produtos.find(x => x.chave === c.produto);
    if (p && (c.mostrarPreco || c.layout === 'oferta')) { if (p.preco) c.preco ??= p.preco; if (p.precoDe) c.de ??= p.precoDe; }
    c.produto = caminho;
  }
  $('#mItem').addEventListener('change', ev => {
    const { aj, somK } = ev.target.dataset, v = ev.target.value;
    if (somK) return mudar(() => { cenas[sel.cena].sons[sel.i][somK] = somK === 'em' ? Math.max(0, +v || 0) : v; }, false);
    if (!aj) return;
    if (aj === 'efeito') return ajustar(sel.chave, { efeito: v });
    const n = +v || 0;
    const certo = { escala: limitar(n / 100, 0.2, 4), entra: limitar(n, 0, Math.max(0, m.duracoes[atual] - 0.3)) }[aj] ?? n;
    const neutro = v === '' || (aj === 'escala' ? certo === 1 : aj !== 'entra' && certo === 0);
    ajustar(sel.chave, { [aj]: neutro ? undefined : r2(certo) }, false);
  });
  $('#mItem').addEventListener('click', ev => {
    const a = ev.target.closest('[data-a]')?.dataset.a, i = atual;
    if (a === 'ouvir') ouvir(cenas[sel.cena].sons[sel.i].efeito);
    if (a === 'tirar-som') tirarSom();
    if (a === 'ocultar') ajustar(sel.chave, { oculto: !ajusteDe(sel.chave).oculto });
    if (a === 'restaurar') ajustar(sel.chave, Object.fromEntries(Object.keys(ajusteDe(sel.chave)).map(x => [x, undefined])));
    if (a === 'trocar') escolher(IMAGENS, 'anexo', cam => mudar(() => trocarImagem(cenas[i], cam)));
  });
  const daCena = $('#mCena');
  daCena.addEventListener('change', ev => {
    if (ev.target.id === 'mTrans') return mudar(() => { if (ev.target.value) cenas[atual].transicao = ev.target.value; else delete cenas[atual].transicao; });
    const k = ev.target.dataset.k; if (!k) return;
    mudar(() => {
      const antes = cenas[atual].duracao;
      cenas = lerSlides(daCena, cenas);
      const c = cenas[atual];
      if (c.duracao === undefined || (c.duracao >= 0.5 && c.duracao <= 60)) return;
      aviso('A duração vai de 0,5 a 60 segundos', true);
      if (antes === undefined) delete c.duracao; else c.duracao = antes;
    }, k === 'layout');
  });
  daCena.addEventListener('click', ev => {
    const a = ev.target.closest('[data-a]')?.dataset.a, acao = ev.target.closest('[data-acao]')?.dataset.acao, i = atual;
    if (a === 'fundo') return escolher(IMAGENS, 'anexo', cam => mudar(() => { cenas[i].fundo = cam; }));
    if (a === 'tirar-fundo') return mudar(() => { delete cenas[i].fundo; });
    if (!acao) return;
    ev.preventDefault();
    sel = null;
    mudar(() => {
      if (acao === 'subir' && i > 0) { [cenas[i - 1], cenas[i]] = [cenas[i], cenas[i - 1]]; atual = i - 1; t = m.somas[i - 1] + 0.5; }
      if (acao === 'descer' && i < cenas.length - 1) { [cenas[i + 1], cenas[i]] = [cenas[i], cenas[i + 1]]; atual = i + 1; t = m.somas[i] + m.duracoes[i + 1] + 0.5; }
      if (acao === 'duplicar') cenas.splice(i + 1, 0, copia(cenas[i]));
      if (acao === 'remover' && cenas.length > 1) cenas.splice(i, 1);
    });
  });

  // ---- tools ----
  $('#mDesfazer').onclick = desfazer;
  $('#mSom').onclick = () => { if (!m) return; const e = $('#mEfeito').value; ouvir(e); mudar(() => porSom(t, e)); };
  $('#mMusica').onclick = () => (musica ? mudar(() => { musica = null; }) : escolher('.mp3,.wav,.m4a', 'audio', cam => mudar(() => { musica = cam; })));
  $('#mGerar').onclick = async () => {
    if (!m) return;
    pausar();
    if (m.pendentes.length && !confirm(`${m.pendentes.length} cena(s) têm narração nova, que usa créditos da ElevenLabs. Gerar o vídeo?`)) return;
    try {
      await salvar();
      const { spec, legenda } = await api(`/api/peca?pasta=${encodeURIComponent(pasta)}`);
      const { job } = await api('/api/peca/render', { body: { pasta, spec: { ...spec, legenda, hashtags: [] } } });
      acompanhar(job, { titulo: 'Gerando o vídeo', aoTerminar: j => { if (j.status !== 'ok' || !vivo()) return; if (sujo) return agendarSalvar(0); $('#mSalvo').textContent = 'Vídeo atualizado'; montar(); } });
    } catch (e) { falhou(e); }
  };

  // ---- playback ----
  function pausar() { if (!tocando) return; tocando = false; m.sons.forEach(s => s.pause()); $('#mPlay').innerHTML = ico('play'); }
  function tocar() {
    if (!m) return;
    if (tocando) return pausar();
    if (t >= m.duracao - 0.1) ir(0);
    tocando = true; relogio = performance.now() - t * 1000; $('#mPlay').innerHTML = ico('pausa');
  }
  $('#mPlay').onclick = tocar;
  const tecla = ev => {
    if (!vivo() || !m || !$('#modal').hidden || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (ev.code === 'Space' && !document.activeElement?.closest('button,a,summary')) { ev.preventDefault(); tocar(); }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); desfazer(); }
    if (ev.key === 'Delete' && sel) { if (sel.tipo === 'som') tirarSom(); else ajustar(sel.chave, { oculto: true }); }
    const seta = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[ev.key];
    if (seta && sel?.tipo === 'item') { ev.preventDefault(); const a = ajusteDe(sel.chave); ajustar(sel.chave, { x: r2((a.x || 0) + seta[0]) || undefined, y: r2((a.y || 0) + seta[1]) || undefined }); }
  };
  const medir = () => { escalar(); desenharTL(); };
  window.addEventListener('keydown', tecla);
  window.addEventListener('resize', medir);

  (function passo() {
    if (!vivo()) { // left the screen: stop sounds, drop listeners, save what is pending
      m?.sons.forEach(s => s.pause());
      window.removeEventListener('keydown', tecla); window.removeEventListener('resize', medir);
      salvar().catch(() => {});
      return;
    }
    requestAnimationFrame(passo);
    if (!m) return;
    if (tocando) {
      const antes = t, agora = (performance.now() - relogio) / 1000;
      if (agora >= m.duracao) { pausar(); ir(m.duracao); } else {
        ir(agora);
        for (const a of m.falas) if (t >= a.ini && t < a.ini + a.dur && a.som.paused) { a.som.currentTime = t - a.ini; a.som.play().catch(() => {}); }
        if (m.trilha?.paused && !m.trilha.ended) { m.trilha.currentTime = t; m.trilha.play().catch(() => {}); }
        cenas.forEach((c, i) => (c.sons || []).forEach(s => { const x = m.inicios[i] + s.em; if (x > antes && x <= t) ouvir(s.efeito); }));
      }
      const x = t * pxs;
      if (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft) sc.scrollLeft = x - 60;
    }
    $('#mPh').style.left = `${t * pxs}px`;
    if (!(arrasto?.mexeu && arrasto.tipo === 'borda')) $('#mTempo').textContent = fmtT(t);
    $('#mTotal').textContent = `de ${fmtT(m.duracao)} · cena ${atual + 1} de ${cenas.length}`;
    const caixa = $('#mCaixa'), el = sel?.tipo === 'item' && !tocando ? alvo(sel.chave) : null;
    caixa.hidden = !el;
    if (el) { // kept inside the frame, so the resize handle is always reachable
      const b = el.getBoundingClientRect(), z = zoom(), x = v => limitar(v, 6, m.w - 6 / z) * z, y = v => limitar(v, 6, m.h - 6 / z) * z;
      caixa.style.cssText = `left:${x(b.left)}px;top:${y(b.top)}px;width:${x(b.right) - x(b.left)}px;height:${y(b.bottom) - y(b.top)}px`;
    }
  })();
  montar();
}
