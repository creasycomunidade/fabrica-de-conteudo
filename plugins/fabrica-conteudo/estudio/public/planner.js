// Telas do Planner com o visual do Estúdio. O Planner é só o motor: login, contas, fila, publicação e limites do plano.
import { $, $$, S, esc, ico, pintarIcones, api, aviso, falhou, modal, quando, ehVideo, acompanhar, tela } from './app.js';

const ABAS = [['calendario', 'Calendário'], ['fila', 'Fila'], ['rascunhos', 'Rascunhos'], ['canais', 'Canais']];
const REDES = { instagram: 'Instagram', instagram_unofficial: 'Instagram (não oficial)', facebook: 'Facebook', x: 'X', tiktok: 'TikTok', linkedin: 'LinkedIn', linkedin_profile: 'LinkedIn', linkedin_page: 'LinkedIn (página)' };
const nomeRede = r => REDES[r] || r;
const STATUS = { Published: 'Publicado', Processing: 'Publicando', Failed: 'Falhou', Pending: 'Agendado' };
const doisDig = n => String(n).padStart(2, '0');
const dataLocal = d => `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}`;
const mini = id => id ? `<img class="pl-mini" src="/planner-midia/${esc(id)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'pl-mini'}))">` : `<span class="pl-mini">${ico('imagem')}</span>`;
const semLogin = e => /pediu login/.test(e.message);

// The Planner's own login page: the password never passes through the Estúdio.
function pedirLogin(el, p, aoEntrar) {
  const base = `http://${location.hostname}:${p.porta}`; // same host name as this page, otherwise the browser drops the login
  el.innerHTML = `<div class="nota info" style="margin-bottom:12px">Entre uma vez com seu usuário e senha do Planner. Marque <b>Manter conectado</b> para não precisar repetir.</div>
    <iframe class="pl-login" title="Entrar no Planner" src="${base}/login" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe>`;
  const quadro = $('iframe', el);
  window.onmessage = e => { if (e.origin === base && e.source === quadro.contentWindow && e.data?.tipo === 'planner-pagina' && /^\/(portal|admin)(\/|$)/.test(e.data.caminho)) { window.onmessage = null; aoEntrar(); } };
}
// Runs `fn`; without a login shows the login page and tries again after it.
async function comLogin(el, fn) {
  try { await fn(); } catch (e) {
    if (!el.isConnected) return;
    if (!semLogin(e)) { el.innerHTML = `<div class="card vazio"><h2>O Planner não respondeu</h2><p class="sub">${esc(e.message)}</p></div>`; return; }
    const p = await api('/api/planner');
    if (el.isConnected) pedirLogin(el, p, () => { el.innerHTML = '<div class="sub">Carregando…</div>'; comLogin(el, fn); });
  }
}

export async function telaPlanner(q) {
  const aba = ABAS.find(([k]) => k === q.get('aba'))?.[0] || 'calendario';
  const p = await api('/api/planner');
  const completo = `http://${location.hostname}:${p.porta}/portal/dashboard`;
  tela.innerHTML = `<div class="cab"><div><h1>Planner</h1><p class="sub">O que está agendado, publicado e em rascunho nas suas redes.</p></div>
    <div class="linha"><a class="btn ghost" href="${completo}" target="_blank" rel="noopener" title="RSS, importação em lote, equipe, plano e outros recursos">Painel completo</a><a class="btn" href="#/pecas">${ico('mais')}Agendar peça</a></div></div>
    <div class="chips" style="margin-bottom:16px">${ABAS.map(([k, n]) => `<a class="chip ${k === aba ? 'on' : ''}" href="#/planner?aba=${k}">${n}</a>`).join('')}</div><div id="pl"><div class="sub">Carregando…</div></div>`;
  const el = $('#pl');
  comLogin(el, () => ({ calendario: () => calendario(el, q.get('mes')), fila: () => fila(el), rascunhos: () => rascunhos(el), canais: () => canais(el, p) })[aba]()); // not awaited: the header shows at once
}
// Draws only if the user is still on this screen.
const desenhar = (el, html) => { if (!el.isConnected) return false; el.innerHTML = html; return true; };

async function calendario(el, mes) {
  const hoje = dataLocal(new Date());
  if (!/^\d{4}-\d{2}$/.test(mes || '')) mes = hoje.slice(0, 7);
  const posts = await api(`/api/planner/agenda?mes=${mes}`);
  const [a, m] = mes.split('-').map(Number), vizinho = n => dataLocal(new Date(a, m - 1 + n, 1)).slice(0, 7);
  const ini = new Date(a, m - 1, 1); ini.setDate(1 - ini.getDay());
  const semanas = Math.ceil((new Date(a, m - 1, 1).getDay() + new Date(a, m, 0).getDate()) / 7);
  const dias = Array.from({ length: semanas * 7 }, (_, i) => dataLocal(new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i)));
  if (!desenhar(el, `<div class="linha" style="margin-bottom:12px"><a class="btn ghost peq" href="#/planner?mes=${vizinho(-1)}" aria-label="Mês anterior">‹</a><h2 class="pl-titulo">${new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</h2><a class="btn ghost peq" href="#/planner?mes=${vizinho(1)}" aria-label="Próximo mês">›</a><a class="btn ghost peq" href="#/planner">Hoje</a></div>
    <div class="pl-mes">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(d => `<div class="pl-sem">${d}</div>`).join('')}
    ${dias.map(d => { const ps = posts.filter(x => x.data === d); return `<div class="pl-dia ${d.startsWith(mes) ? '' : 'fora'} ${d === hoje ? 'hoje' : ''} ${ps.length ? '' : 'vago'}"><b>${+d.slice(8)}</b>${ps.map(x => `<button class="pl-post ${x.status}" data-id="${esc(x.id)}" title="${esc(STATUS[x.status] || '')}">${esc(x.hora)} · ${esc(nomeRede(x.rede))}<span>${esc(x.titulo)}</span></button>`).join('')}</div>`; }).join('')}</div>
    <p class="sub" style="margin-top:10px">Laranja: agendado. Verde: publicado. Vermelho: falhou.</p>`)) return;
  $$('[data-id]', el).forEach(b => (b.onclick = () => abrirPost(posts.find(x => x.id === b.dataset.id), () => comLogin(el, () => calendario(el, mes)))));
}

const linha = (x, tag) => `<button class="item" style="text-align:left;cursor:pointer;width:100%" data-id="${esc(x.id)}">${'midia' in x ? mini(x.midia) : ''}<span class="grow"><b>${esc(x.titulo || 'Sem legenda')}</b><div class="sub">${esc([x.conta, nomeRede(x.rede), x.quando].filter(Boolean).join(' · '))}</div>${x.motivo ? `<div class="sub">${esc(x.motivo)}</div>` : ''}</span>${tag}</button>`;
const ligar = (el, itens, refazer, extra) => $$('[data-id]', el).forEach(b => (b.onclick = () => abrirPost({ ...itens.find(x => x.id === b.dataset.id), editavel: true, ...extra }, refazer)));
async function fila(el) {
  const f = await api('/api/planner/fila');
  if (!desenhar(el, f.length ? `<div class="lista">${f.map(x => linha(x, `<span class="tag ${x.motivo ? 'erro' : 'ok'}">${esc(x.status)}</span>`)).join('')}</div>` : '<div class="card vazio">Nada na fila. Abra uma peça e clique em Agendar.</div>')) return;
  ligar(el, f, () => comLogin(el, () => fila(el)));
}
async function rascunhos(el) {
  const r = await api('/api/planner/rascunhos');
  if (!desenhar(el, r.length ? `<div class="lista">${r.map(x => linha(x, '<span class="tag">Rascunho</span>')).join('')}</div>` : '<div class="card vazio">Nenhum rascunho.</div>')) return;
  ligar(el, r, () => comLogin(el, () => rascunhos(el)), { rascunho: true });
}
async function canais(el, p) {
  const c = await api('/api/planner/contas'), redes = [...new Set(c.map(x => x.rede))];
  if (!desenhar(el, `<div class="linha" style="justify-content:space-between;margin-bottom:12px"><input class="inp" id="plBusca" style="max-width:340px" placeholder="Buscar conta ou rede" aria-label="Buscar conta ou rede"><div class="linha"><button class="btn ghost" id="plSair">Sair do Planner</button><a class="btn" href="${esc(p.url)}/portal/channels" target="_blank" rel="noopener" title="As redes sociais só aceitam a conexão no site do Planner">${ico('mais')}Conectar canal</a></div></div>
    <p class="sub" style="margin-bottom:12px">${c.length} conta(s): ${redes.map(r => `${esc(nomeRede(r))} ${c.filter(x => x.rede === r).length}`).join(' · ')}</p>
    <div class="grade auto">${c.map(x => `<div class="card" style="padding:14px"><b>${esc(x.nome)}</b><div class="sub">${esc(nomeRede(x.rede))} · nº ${esc(x.id)}</div></div>`).join('')}</div>`)) return;
  $('#plBusca', el).oninput = e => buscar($$('.grade > .card', el), e.target.value);
  $('#plSair', el).onclick = async () => { try { await api('/api/planner/sair', { method: 'POST' }); comLogin(el, () => canais(el, p)); } catch (e) { falhou(e); } };
}
const buscar = (itens, t) => itens.forEach(i => (i.hidden = !i.textContent.toLowerCase().includes(t.toLowerCase())));

const MODOS = { agendar: 'Agendar', agora: 'Publicar agora', rascunho: 'Salvar como rascunho' };
const camposModo = (modo, data) => `<div class="linha" style="align-items:flex-start"><label class="campo" style="flex:1">O que fazer<select class="inp" id="plModo">${Object.entries(MODOS).map(([k, n]) => `<option value="${k}" ${k === modo ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <label class="campo" style="flex:1" id="plData">Data e hora<input class="inp" type="datetime-local" id="plQuando" min="${dataLocal(new Date())}T00:00" value="${esc(data)}"></label></div>`;
const ligarModo = c => { const f = () => ($('#plData', c).hidden = $('#plModo', c).value !== 'agendar'); $('#plModo', c).onchange = f; f(); };
const lerModo = c => { const modo = $('#plModo', c).value, data = $('#plQuando', c).value; if (modo === 'agendar' && !(new Date(data) > new Date())) { aviso('Escolha uma data futura', true); return null; } return { modo, quando: data }; };
const nomes = cs => cs.map(c => `${c.nome} (${nomeRede(c.rede)})`).join(', ');

async function abrirPost(x, refazer) {
  if (!x.editavel) return modal(`<h2>${esc(STATUS[x.status] || 'Post')}</h2><p style="margin:14px 0;white-space:pre-wrap">${esc(x.titulo)}</p><p class="sub">${esc([x.conta, nomeRede(x.rede), quando(`${x.data}T${x.hora}`)].filter(Boolean).join(' · '))}</p><div class="linha" style="justify-content:flex-end;margin-top:16px"><button class="btn ghost" data-fechar>Fechar</button></div>`);
  modal('<div class="sub">Abrindo o post…</div>');
  let d; try { d = await api(`/api/planner/post/${x.id}`); } catch (e) { $('#modal').hidden = true; return falhou(e); }
  if ($('#modal').hidden) return; // closed while loading
  modal(`<h2>${x.rascunho ? 'Rascunho' : 'Post agendado'}</h2><p class="sub" style="margin-bottom:14px">${esc(nomes(d.contas))}</p><div class="form">
    ${d.midias.length ? `<div class="linha">${d.midias.map(m => m.imagem ? mini(m.id) : `<span class="tag">${ico('video')} ${esc(m.nome)}</span>`).join('')}</div>` : ''}
    <label class="campo">Legenda<textarea class="inp" id="plLeg" rows="6">${esc(d.legenda)}</textarea></label>${camposModo(x.rascunho ? 'rascunho' : 'agendar', d.quando)}
    <div class="linha" style="justify-content:space-between"><button class="btn perigo" id="plExcluir">${ico('lixo')}Excluir</button><div class="linha"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn" id="plSalvar">${ico('check')}Salvar</button></div></div></div>`, (c, fechar) => {
    ligarModo(c);
    const agir = async (fn, ok) => { $$('button', c).forEach(b => (b.disabled = true)); try { await fn(); fechar(); aviso(ok); refazer(); } catch (e) { falhou(e); $$('button', c).forEach(b => (b.disabled = false)); } };
    $('#plSalvar', c).onclick = () => { const m = lerModo(c); if (m && (m.modo !== 'agora' || confirm(`Publicar agora em ${nomes(d.contas)}?`))) agir(() => api(`/api/planner/post/${x.id}`, { method: 'PUT', body: { legenda: $('#plLeg', c).value, ...m } }), 'Post salvo no Planner'); };
    $('#plExcluir', c).onclick = () => confirm('Excluir este post do Planner? Não dá para desfazer.') && agir(() => api(`/api/planner/post/${x.id}`, { method: 'DELETE' }), 'Post excluído');
  });
}

// "Agendar" tab of a piece.
export async function painelAgendar(el, pc, atual) {
  el.innerHTML = '<div class="sub">Buscando suas contas…</div>';
  await comLogin(el, async () => {
    const contas = await api('/api/planner/contas'), ch = `planner:${pc.cliente}`, ultimas = JSON.parse(localStorage.getItem(ch) || '[]');
    const amanha = new Date(Date.now() + 864e5), u = pc.planner, video = ehVideo(atual);
    contas.sort((a, b) => ultimas.includes(b.id) - ultimas.includes(a.id)); // accounts last used for this client come first
    if (!desenhar(el, `<div class="form">${u ? `<div class="nota info">Último envio em ${quando(u.em)}: ${esc(nomes(u.contas))}${u.quando ? `, para ${quando(u.quando)}` : u.modo === 'agora' ? ', publicado na hora' : ', como rascunho'}.</div>` : ''}
      <div class="campo"><b>Onde publicar</b><input class="inp" id="plBusca" style="margin:6px 0" placeholder="Buscar conta ou rede" aria-label="Buscar conta ou rede"><div class="lista pl-contas">${contas.map(c => `<label class="item"><input type="checkbox" value="${esc(c.id)}" ${ultimas.includes(c.id) ? 'checked' : ''}><span class="grow"><b>${esc(c.nome)}</b><div class="sub">${esc(nomeRede(c.rede))} · nº ${esc(c.id)}</div></span></label>`).join('') || '<div class="sub">Nenhuma conta conectada. Conecte em Planner → Canais.</div>'}</div></div>
      ${camposModo('agendar', `${dataLocal(amanha)}T12:00`)}
      <div class="linha" style="justify-content:space-between"><span class="sub">${video ? `Vai o vídeo que está na tela (${esc(atual)})` : `${pc.arquivos.filter(a => !ehVideo(a)).length} imagem(ns)`} e a legenda salva.</span><button class="btn grande" id="plEnviar">${ico('calendario')}Confirmar</button></div></div>`)) return;
    ligarModo(el);
    $('#plBusca', el).oninput = e => buscar($$('.pl-contas .item', el), e.target.value);
    $('#plEnviar', el).onclick = async () => {
      const ids = $$('.pl-contas input:checked', el).map(i => i.value), m = lerModo(el), cs = contas.filter(c => ids.includes(c.id));
      if (!ids.length) return aviso('Escolha ao menos uma conta', true);
      if (!m || (m.modo !== 'rascunho' && !confirm(`${m.modo === 'agora' ? 'Publicar agora' : `Agendar para ${quando(m.quando)}`} em ${nomes(cs)}?`))) return;
      try {
        const { job } = await api('/api/planner/enviar', { body: { pasta: pc.pasta, ids, ...m, arquivo: video ? atual : '' } });
        localStorage.setItem(ch, JSON.stringify(ids));
        acompanhar(job, { titulo: 'Enviando ao Planner', aoTerminar: async j => { if (j.status === 'ok') { pc.planner = (await api(`/api/peca?pasta=${encodeURIComponent(pc.pasta)}`)).planner; if (el.isConnected && $('#plEnviar', el)) painelAgendar(el, pc, atual); } } });
      } catch (e) { falhou(e); }
    };
  });
}
