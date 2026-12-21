// Telas do Planner com o visual do Estúdio. O Planner é só o motor: login, contas, fila, publicação e limites do plano.
import { $, $$, S, esc, ico, pintarIcones, api, aviso, falhou, modal, quando, ehVideo, acompanhar, tela } from './app.js';

const ABAS = [['painel', 'Resumo'], ['calendario', 'Calendário'], ['fila', 'Fila'], ['rascunhos', 'Rascunhos'], ['campanhas', 'Campanhas'], ['rotulos', 'Rótulos'], ['legendas', 'Legendas'], ['arquivos', 'Arquivos'], ['marca', "Marca d'água"], ['canais', 'Canais']];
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
  const aba = ABAS.find(([k]) => k === q.get('aba'))?.[0] || (q.get('mes') ? 'calendario' : 'painel');
  const p = await api('/api/planner');
  const completo = `http://${location.hostname}:${p.porta}/portal/dashboard`;
  tela.innerHTML = `<div class="cab"><div><h1>Planner</h1><p class="sub">Agenda, fila, campanhas, legendas e arquivos das suas redes.</p></div>
    <div class="linha"><a class="btn ghost" href="${completo}" target="_blank" rel="noopener" title="RSS, importação em lote, Estúdio de IA, equipe e plano">Painel completo</a><a class="btn" href="#/pecas">${ico('mais')}Agendar peça</a></div></div>
    <div class="chips" style="margin-bottom:16px">${ABAS.map(([k, n]) => `<a class="chip ${k === aba ? 'on' : ''}" href="#/planner?aba=${k}">${n}</a>`).join('')}</div><div id="pl"><div class="sub">Carregando…</div></div>`;
  const el = $('#pl');
  comLogin(el, () => ({ painel: () => painel(el), calendario: () => calendario(el, q.get('mes')), fila: () => fila(el, q.get('filtro') || ''), rascunhos: () => rascunhos(el), campanhas: () => grupos(el, 'campanhas'), rotulos: () => grupos(el, 'rotulos'), legendas: () => legendas(el), arquivos: () => arquivos(el), marca: () => marca(el), canais: () => canais(el, p) })[aba]()); // not awaited: the header shows at once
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
const dataBr = s => { const m = (s || '').match(/(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)/); return m ? new Date(m[3], m[2] - 1, m[1], m[4], m[5]) : null; };
const naFila = x => !x.motivo && /fila/i.test(x.status);
const FILTROS = { '': ['Todos', () => true], fila: ['Na fila', naFila], atrasados: ['Atrasados', x => naFila(x) && dataBr(x.quando) < new Date()], falha: ['Com falha', x => !!x.motivo || /falha/i.test(x.status)], publicando: ['Publicando', x => /process/i.test(x.status)] };
async function fila(el, filtro) {
  const todos = await api('/api/planner/fila'), [, teste] = FILTROS[filtro] || FILTROS[''], f = todos.filter(teste);
  if (!desenhar(el, `<div class="chips" style="margin-bottom:12px">${Object.entries(FILTROS).map(([k, [n, t]]) => `<a class="chip ${k === filtro ? 'on' : ''}" href="#/planner?aba=fila${k ? `&filtro=${k}` : ''}">${n} ${todos.filter(t).length}</a>`).join('')}</div>
    ${f.length ? `<div class="lista">${f.map(x => linha(x, `<span class="tag ${x.motivo ? 'erro' : 'ok'}">${esc(x.status)}</span>`)).join('')}</div>` : '<div class="card vazio">Nada aqui. Abra uma peça e clique em Agendar.</div>'}
    ${f.some(x => x.motivo) ? '<p class="sub" style="margin-top:10px">Para tentar de novo um post que falhou, abra o post, confira a legenda e salve com uma nova data.</p>' : ''}`)) return;
  ligar(el, f, () => comLogin(el, () => fila(el, filtro)));
}
async function rascunhos(el) {
  const r = await api('/api/planner/rascunhos');
  if (!desenhar(el, r.length ? `<div class="lista">${r.map(x => linha(x, '<span class="tag">Rascunho</span>')).join('')}</div>` : '<div class="card vazio">Nenhum rascunho.</div>')) return;
  ligar(el, r, () => comLogin(el, () => rascunhos(el)), { rascunho: true });
}
// ---------- resumo ----------
const num = (n, rot, link, alerta) => `<a class="card pl-num ${alerta && n ? 'alerta' : ''}" ${link ? `href="${link}"` : ''}><b>${n ?? '–'}</b><span>${rot}</span></a>`;
async function painel(el) {
  const [r, f] = await Promise.all([api('/api/planner/painel'), api('/api/planner/fila')]);
  const proximos = f.filter(naFila).filter(x => dataBr(x.quando) >= new Date()).sort((a, b) => dataBr(a.quando) - dataBr(b.quando)).slice(0, 5);
  if (!desenhar(el, `<div class="grade auto" style="margin-bottom:16px">${num(r.atrasados, 'Atrasados', '#/planner?aba=fila&filtro=atrasados', true)}${num(r.falhas, 'Com falha', '#/planner?aba=fila&filtro=falha', true)}${num(r.rascunhos, 'Rascunhos', '#/planner?aba=rascunhos')}</div>
    ${r.mes ? `<h2 style="margin-bottom:10px">Este mês</h2><div class="grade auto" style="margin-bottom:16px">${num(r.mes.publicados, 'Publicados')}${num(r.mes.agendados, 'Agendados', `#/planner?aba=calendario&mes=${dataLocal(new Date()).slice(0, 7)}`)}${num(r.mes.rascunhos, 'Rascunhos criados')}${num(r.mes.falhas, 'Falharam', '', true)}</div>` : ''}
    <h2 style="margin-bottom:10px">Próximos posts</h2>${proximos.length ? `<div class="lista">${proximos.map(x => linha(x, `<span class="tag ok">${esc(x.status)}</span>`)).join('')}</div>` : '<div class="card vazio">Nada agendado. Abra uma peça e clique em Agendar.</div>'}
    ${r.plano ? `<p class="sub" style="margin-top:16px">Plano ${esc(r.plano.nome)}, até ${esc(new Date(`${r.plano.expira}T12:00`).toLocaleDateString('pt-BR'))}. Créditos de IA: ${esc(r.creditos || '–')}.</p>` : ''}`)) return;
  ligar(el, proximos, () => comLogin(el, () => painel(el)));
}

// Runs an action of a modal: locks its buttons, closes and redraws when it works.
const acao = (c, fechar, refazer) => async (fn, ok) => { $$('button', c).forEach(b => (b.disabled = true)); try { await fn(); fechar(); aviso(ok); refazer(); } catch (e) { falhou(e); $$('button', c).forEach(b => (b.disabled = false)); } };
// Loads an item into a modal; null when it failed or the modal was closed meanwhile.
async function carregar(url) {
  modal('<div class="sub">Abrindo…</div>');
  try { const d = await api(url); return $('#modal').hidden ? null : d; } catch (e) { $('#modal').hidden = true; falhou(e); return null; }
}
const rodape = (id, salvar) => `<div class="linha" style="justify-content:space-between">${id ? `<button class="btn perigo" data-excluir>${ico('lixo')}Excluir</button>` : '<span></span>'}<div class="linha"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn" data-salvar>${ico('check')}${salvar || 'Salvar'}</button></div></div>`;
const opcoes = (lista, atual) => lista.map(k => `<option value="${k}" ${k === atual ? 'selected' : ''}>${STATUS_GRUPO[k]}</option>`).join('');

// ---------- campanhas e rótulos ----------
const STATUS_GRUPO = { active: 'Ativo', draft: 'Rascunho', completed: 'Concluído', archived: 'Arquivado' };
const GRUPO = {
  campanhas: { um: 'a campanha', novo: 'Nova campanha', vazio: 'Agrupe posts com uma meta e um período, como "Black Friday".', status: ['active', 'draft', 'completed', 'archived'] },
  rotulos: { um: 'o rótulo', novo: 'Novo rótulo', vazio: 'Marque posts para achar depois, como "Promoção" ou "Depoimento".', status: ['active', 'draft', 'archived'] },
};
async function grupos(el, tipo) {
  const g = GRUPO[tipo], itens = await api(`/api/planner/grupos/${tipo}`), refazer = () => comLogin(el, () => grupos(el, tipo));
  if (!desenhar(el, `<div class="linha" style="justify-content:space-between;margin-bottom:12px"><p class="sub">${g.vazio} Escolha no post, ao agendar.</p><button class="btn" id="plNovo">${ico('mais')}${g.novo}</button></div>
    ${itens.length ? `<div class="lista">${itens.map(x => `<button class="item" style="text-align:left;cursor:pointer;width:100%" data-id="${esc(x.id)}"><span class="pl-dot" style="background:${/^#[0-9a-f]{6}$/i.test(x.cor) ? x.cor : 'var(--fraco)'}"></span><span class="grow"><b>${esc(x.nome)}</b><div class="sub">${esc([x.descricao, x.periodo].filter(Boolean).join(' · '))}</div></span><span class="tag">${esc(STATUS_GRUPO[x.status] || x.status)}</span></button>`).join('')}</div>` : `<div class="card vazio">Nada criado ainda.</div>`}`)) return;
  $('#plNovo', el).onclick = () => editarGrupo(tipo, null, refazer);
  $$('[data-id]', el).forEach(b => (b.onclick = () => editarGrupo(tipo, b.dataset.id, refazer)));
}
async function editarGrupo(tipo, id, refazer) {
  const g = GRUPO[tipo], camp = tipo === 'campanhas', url = `/api/planner/grupos/${tipo}${id ? `/${id}` : ''}`;
  const d = id ? await carregar(url) : { name: '', status: 'active', color: '#ff7a00', description: '', notes: '', starts_on: '', ends_on: '' };
  if (!d) return;
  modal(`<h2>${id ? esc(d.name) : g.novo}</h2><div class="form" style="margin-top:14px">
    <div class="linha" style="align-items:flex-start"><label class="campo" style="flex:1">Nome<input class="inp" id="gNome" value="${esc(d.name)}" maxlength="120"></label><label class="campo">Cor<input class="inp" type="color" id="gCor" value="${esc(/^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#ff7a00')}" style="width:64px;padding:4px"></label>
    <label class="campo">Status<select class="inp" id="gStatus">${opcoes(g.status, d.status)}</select></label></div>
    ${camp ? `<div class="linha"><label class="campo" style="flex:1">Começa em<input class="inp" type="date" id="gIni" value="${esc(d.starts_on || '')}"></label><label class="campo" style="flex:1">Termina em<input class="inp" type="date" id="gFim" value="${esc(d.ends_on || '')}"></label></div>` : ''}
    <label class="campo">Descrição<textarea class="inp" id="gDesc" rows="3">${esc(d.description || '')}</textarea></label>
    ${camp ? `<label class="campo">Anotações internas<textarea class="inp" id="gNotas" rows="2">${esc(d.notes || '')}</textarea></label>` : ''}
    ${rodape(id)}</div>`, (c, fechar) => {
    const agir = acao(c, fechar, refazer);
    $('[data-salvar]', c).onclick = () => {
      const b = { name: $('#gNome', c).value.trim(), color: $('#gCor', c).value, status: $('#gStatus', c).value, description: $('#gDesc', c).value, ...(camp ? { starts_on: $('#gIni', c).value, ends_on: $('#gFim', c).value, notes: $('#gNotas', c).value } : {}) };
      if (!b.name) return aviso('Dê um nome', true);
      agir(() => api(url, { method: id ? 'PUT' : 'POST', body: b }), 'Salvo no Planner');
    };
    if (id) $('[data-excluir]', c).onclick = () => confirm(`Excluir ${g.um} "${d.name}" do Planner? Os posts continuam, só perdem a marcação.`) && agir(() => api(url, { method: 'DELETE' }), 'Excluído');
  });
}

// ---------- legendas salvas ----------
async function legendas(el) {
  const itens = await api('/api/planner/legendas'), refazer = () => comLogin(el, () => legendas(el));
  if (!desenhar(el, `<div class="linha" style="justify-content:space-between;margin-bottom:12px"><input class="inp" id="plBusca" style="max-width:340px" placeholder="Buscar legenda" aria-label="Buscar legenda"><button class="btn" id="plNovo">${ico('mais')}Nova legenda</button></div>
    ${itens.length ? `<div class="grade auto">${itens.map(x => `<div class="card pl-leg"><div class="linha" style="justify-content:space-between"><b>${esc(x.nome)}</b><span class="tag">${esc(STATUS_GRUPO[x.status] || x.status)}${x.ia ? ' · IA' : ''}</span></div><p>${esc(x.texto)}</p>
      <div class="linha"><button class="btn ghost peq" data-copiar="${esc(x.id)}">Copiar</button><button class="btn ghost peq" data-id="${esc(x.id)}">${ico('editar')}Editar</button></div></div>`).join('')}</div>` : '<div class="card vazio">Guarde aqui legendas, chamadas e assinaturas que você usa sempre.</div>'}`)) return;
  pintarIcones(el);
  $('#plBusca', el).oninput = e => buscar($$('.pl-leg', el), e.target.value);
  $('#plNovo', el).onclick = () => editarLegenda(null, refazer);
  $$('[data-id]', el).forEach(b => (b.onclick = () => editarLegenda(b.dataset.id, refazer)));
  $$('[data-copiar]', el).forEach(b => (b.onclick = async () => { try { await navigator.clipboard.writeText((await api(`/api/planner/legendas/${b.dataset.copiar}`)).texto); aviso('Legenda copiada'); } catch (e) { falhou(e); } }));
}
async function editarLegenda(id, refazer) {
  const url = `/api/planner/legendas${id ? `/${id}` : ''}`, d = id ? await carregar(url) : { nome: '', texto: '', tags: '', notas: '', status: 'active' };
  if (!d) return;
  modal(`<h2>${id ? 'Legenda salva' : 'Nova legenda'}</h2><div class="form" style="margin-top:14px">
    <div class="linha" style="align-items:flex-start"><label class="campo" style="flex:1">Nome<input class="inp" id="lNome" value="${esc(d.nome)}" maxlength="120"></label><label class="campo">Status<select class="inp" id="lStatus">${opcoes(['active', 'draft', 'archived'], d.status)}</select></label></div>
    <label class="campo">Legenda<textarea class="inp" id="lTexto" rows="7">${esc(d.texto)}</textarea></label>
    <label class="campo">Tags, separadas por vírgula<input class="inp" id="lTags" value="${esc(d.tags || '')}"></label>
    <label class="campo">Anotações internas<textarea class="inp" id="lNotas" rows="2">${esc(d.notas || '')}</textarea></label>
    ${rodape(id)}</div>`, (c, fechar) => {
    const agir = acao(c, fechar, refazer);
    $('[data-salvar]', c).onclick = () => {
      const b = { nome: $('#lNome', c).value.trim(), texto: $('#lTexto', c).value, tags: $('#lTags', c).value, notas: $('#lNotas', c).value, status: $('#lStatus', c).value };
      if (!b.nome || !b.texto.trim()) return aviso('Preencha o nome e a legenda', true);
      agir(() => api(url, { method: id ? 'PUT' : 'POST', body: b }), 'Legenda salva no Planner');
    };
    if (id) $('[data-excluir]', c).onclick = () => confirm(`Excluir a legenda "${d.nome}" do Planner? Não dá para desfazer.`) && agir(() => api(url, { method: 'DELETE' }), 'Legenda excluída');
  });
}

// ---------- arquivos ----------
async function arquivos(el, busca = '') {
  const refazer = () => comLogin(el, () => arquivos(el, busca)), url = n => `/api/planner/arquivos?pagina=${n}&busca=${encodeURIComponent(busca)}`;
  let pagina = 1, r = await api(url(1));
  const cartao = a => `<div class="card pl-arq">${a.imagem ? mini(a.id) : `<span class="pl-mini">${ico('video')}</span>`}<div class="grow" style="min-width:0"><b title="${esc(a.nome)}">${esc(a.nome)}</b><div class="sub">${esc([a.tamanho, a.data].filter(Boolean).join(' · '))}</div>
    <div class="linha" style="margin-top:6px"><a class="btn ghost peq" href="/planner-midia/${esc(a.id)}" download="${esc(a.nome)}">${ico('baixar')}Baixar</a><button class="btn ghost peq perigo" data-del="${esc(a.id)}" data-nome="${esc(a.nome)}" aria-label="Excluir ${esc(a.nome)}">${ico('lixo')}</button></div></div></div>`;
  if (!desenhar(el, `<div class="linha" style="justify-content:space-between;margin-bottom:12px"><form id="plBuscaF" style="flex:1"><input class="inp" id="plBusca" style="max-width:340px" placeholder="Buscar arquivo e Enter" aria-label="Buscar arquivo" value="${esc(busca)}"></form>
    <label class="btn" tabindex="0">${ico('mais')}Enviar arquivos<input type="file" id="plSubir" accept="image/*,video/*" multiple hidden></label></div>
    <p class="sub" style="margin-bottom:12px">A biblioteca de mídias do Planner. As peças agendadas pela Fábrica também aparecem aqui.</p>
    <div class="grade auto" id="plArqs">${r.itens.map(cartao).join('') || '<div class="card vazio">Nenhum arquivo.</div>'}</div>
    <div style="text-align:center;margin-top:12px"><button class="btn ghost" id="plMais" ${r.mais ? '' : 'hidden'}>Carregar mais</button></div>`)) return;
  const ligarDel = () => $$('[data-del]', el).forEach(b => (b.onclick = async () => {
    if (!confirm(`Excluir "${b.dataset.nome}" do Planner? Posts que usam este arquivo podem ficar sem a mídia. Não dá para desfazer.`)) return;
    try { await api(`/api/planner/arquivos/${b.dataset.del}`, { method: 'DELETE' }); aviso('Arquivo excluído'); refazer(); } catch (e) { falhou(e); }
  }));
  pintarIcones(el); ligarDel();
  $('#plBuscaF', el).onsubmit = e => { e.preventDefault(); const v = $('#plBusca', el).value.trim(); el.innerHTML = '<div class="sub">Carregando…</div>'; comLogin(el, () => arquivos(el, v)); };
  $('#plMais', el).onclick = async e => {
    e.target.disabled = true;
    try { r = await api(url(++pagina)); $('#plArqs', el).insertAdjacentHTML('beforeend', r.itens.map(cartao).join('')); pintarIcones(el); ligarDel(); e.target.hidden = !r.mais; } catch (x) { falhou(x); }
    e.target.disabled = false;
  };
  $('#plSubir', el).onchange = async e => {
    const lista = [...e.target.files]; if (!lista.length) return;
    aviso(`Enviando ${lista.length} arquivo(s) ao Planner…`);
    let ok = 0;
    for (const f of lista) { try { await api(`/api/planner/subir?nome=${encodeURIComponent(f.name)}`, { method: 'POST', body: f }); ok++; } catch (x) { falhou(new Error(`${f.name}: ${x.message}`)); } }
    if (ok) { aviso(`${ok} arquivo(s) enviado(s)`); refazer(); }
  };
}

// ---------- marca d'água ----------
const CORES = { white: 'Branco', dark: 'Escuro', 'brand-gradient': 'Degradê da marca', 'sunset-gradient': 'Degradê pôr do sol', 'ocean-gradient': 'Degradê oceano' };
const POSICOES = { 'top-left': 'Em cima, à esquerda', 'top-right': 'Em cima, à direita', center: 'No centro', 'bottom-left': 'Embaixo, à esquerda', 'bottom-right': 'Embaixo, à direita' };
const sel = (id, mapa, atual) => `<select class="inp" id="${id}">${Object.entries(mapa).map(([k, n]) => `<option value="${k}" ${k === atual ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
async function marca(el, conta = '') {
  const [contas, d] = await Promise.all([api('/api/planner/contas'), api(`/api/planner/marca?conta=${encodeURIComponent(conta)}`)]), refazer = () => comLogin(el, () => marca(el, conta));
  const imagem = d.existe && d.tipo === 'image';
  if (!desenhar(el, `<p class="sub" style="margin-bottom:12px">O Planner coloca a marca d'água nas imagens na hora de publicar. Pode ser uma para todas as contas ou uma diferente por conta.</p>
    <div class="pl-duas"><div class="form">
    <label class="campo">Conta<select class="inp" id="mConta"><option value="">Todas as contas</option>${contas.map(c => `<option value="${esc(c.id)}" ${c.id === conta ? 'selected' : ''}>${esc(c.nome)} (${esc(nomeRede(c.rede))}) nº ${esc(c.id)}</option>`).join('')}</select></label>
    ${imagem ? "<div class=\"nota info\">Esta conta usa uma imagem como marca d'água. Salvar aqui troca por texto.</div>" : d.existe ? '' : "<div class=\"nota info\">Ainda não há marca d'água aqui.</div>"}
    <label class="campo">Texto<input class="inp" id="mTexto" value="${esc(imagem ? '' : d.texto || '')}" maxlength="80" placeholder="@suamarca"></label>
    <div class="linha" style="align-items:flex-start"><label class="campo" style="flex:1">Cor${sel('mCor', CORES, d.cor)}</label><label class="campo" style="flex:1">Posição${sel('mPos', POSICOES, d.posicao)}</label></div>
    <label class="campo">Opacidade <span id="mOpV"></span><input type="range" id="mOp" min="10" max="100" value="${+d.opacidade || 72}"></label>
    <label class="campo">Tamanho <span id="mTamV"></span><input type="range" id="mTam" min="5" max="60" value="${+d.tamanho || 24}"></label>
    <div class="linha" style="justify-content:space-between">${d.existe ? `<button class="btn perigo" id="mExcluir">${ico('lixo')}Remover</button>` : '<span></span>'}<button class="btn" id="mSalvar">${ico('check')}Salvar</button></div></div>
    <div><div class="pl-marca" id="mPrev" aria-hidden="true"><span></span></div><p class="sub" style="margin-top:8px">Prévia aproximada. Marca d'água com imagem: use o painel completo do Planner.</p></div></div>`)) return;
  const prev = () => {
    const s = $('#mPrev span', el), [v, h] = $('#mPos', el).value.split('-'), meio = v === 'center';
    s.textContent = $('#mTexto', el).value || '@suamarca'; s.className = `cor-${$('#mCor', el).value}`;
    Object.assign(s.style, { opacity: $('#mOp', el).value / 100, fontSize: `${8 + $('#mTam', el).value * 0.6}px`, top: v === 'top' ? '6%' : meio ? '50%' : '', bottom: v === 'bottom' ? '6%' : '', left: h === 'left' ? '6%' : meio ? '50%' : '', right: h === 'right' ? '6%' : '', transform: meio ? 'translate(-50%,-50%)' : '' });
    $('#mOpV', el).textContent = `${$('#mOp', el).value}%`; $('#mTamV', el).textContent = `${$('#mTam', el).value}%`;
  };
  ['#mTexto', '#mCor', '#mPos', '#mOp', '#mTam'].forEach(k => ($(k, el).oninput = prev)); prev();
  $('#mConta', el).onchange = e => { const v = e.target.value; el.innerHTML = '<div class="sub">Carregando…</div>'; comLogin(el, () => marca(el, v)); }; // drop the old form at once, so Salvar never goes to the previous account
  const travar = v => $$('button', el).forEach(b => (b.disabled = v));
  $('#mSalvar', el).onclick = async () => {
    const texto = $('#mTexto', el).value.trim(); if (!texto) return aviso("Escreva o texto da marca d'água", true);
    travar(true);
    try { await api('/api/planner/marca', { method: 'PUT', body: { conta, tipo: 'text', texto, cor: $('#mCor', el).value, posicao: $('#mPos', el).value, opacidade: +$('#mOp', el).value, tamanho: +$('#mTam', el).value } }); aviso("Marca d'água salva no Planner"); refazer(); }
    catch (e) { falhou(e); travar(false); }
  };
  if (d.existe) $('#mExcluir', el).onclick = async () => {
    if (!confirm("Remover a marca d'água? Os próximos posts saem sem ela.")) return;
    travar(true);
    try { await api(`/api/planner/marca?conta=${encodeURIComponent(conta)}`, { method: 'DELETE' }); aviso("Marca d'água removida"); refazer(); } catch (e) { falhou(e); travar(false); }
  };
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
// Campaign and labels of a post. A field is sent only when it is on screen, so nothing changes when the Planner has none.
const listaGrupos = () => Promise.all(['campanhas', 'rotulos'].map(t => api(`/api/planner/grupos/${t}`).then(l => l.filter(x => x.status !== 'archived')).catch(() => [])));
const camposGrupos = ([cs, rs], campanha = '', rotulos = []) => `${cs.length ? `<label class="campo" style="flex:1">Campanha<select class="inp" id="plCamp"><option value="">Nenhuma</option>${cs.map(c => `<option value="${esc(c.id)}" ${c.id === campanha ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>` : ''}
  ${rs.length ? `<div class="campo" style="flex:1"><b>Rótulos</b><div class="chips" id="plRot" style="margin-top:6px">${rs.map(r => `<label class="chip"><input type="checkbox" value="${esc(r.id)}" ${rotulos.includes(r.id) ? 'checked' : ''}> ${esc(r.nome)}</label>`).join('')}</div></div>` : ''}`;
const lerGrupos = c => ({ ...($('#plCamp', c) ? { campanha: $('#plCamp', c).value } : {}), ...($('#plRot', c) ? { rotulos: $$('#plRot input:checked', c).map(i => i.value) } : {}) });
const nomes = cs => cs.map(c => `${c.nome} (${nomeRede(c.rede)})`).join(', ');

async function abrirPost(x, refazer) {
  if (!x.editavel) return modal(`<h2>${esc(STATUS[x.status] || 'Post')}</h2><p style="margin:14px 0;white-space:pre-wrap">${esc(x.titulo)}</p><p class="sub">${esc([x.conta, nomeRede(x.rede), quando(`${x.data}T${x.hora}`)].filter(Boolean).join(' · '))}</p><div class="linha" style="justify-content:flex-end;margin-top:16px"><button class="btn ghost" data-fechar>Fechar</button></div>`);
  modal('<div class="sub">Abrindo o post…</div>');
  let d, gs; try { [d, gs] = await Promise.all([api(`/api/planner/post/${x.id}`), listaGrupos()]); } catch (e) { $('#modal').hidden = true; return falhou(e); }
  if ($('#modal').hidden) return; // closed while loading
  modal(`<h2>${x.rascunho ? 'Rascunho' : 'Post agendado'}</h2><p class="sub" style="margin-bottom:14px">${esc(nomes(d.contas))}</p><div class="form">
    ${d.midias.length ? `<div class="linha">${d.midias.map(m => m.imagem ? mini(m.id) : `<span class="tag">${ico('video')} ${esc(m.nome)}</span>`).join('')}</div>` : ''}
    <label class="campo">Legenda<textarea class="inp" id="plLeg" rows="6">${esc(d.legenda)}</textarea></label>${camposModo(x.rascunho ? 'rascunho' : 'agendar', d.quando)}
    <div class="linha" style="align-items:flex-start">${camposGrupos(gs, d.campanha, d.rotulos)}</div>
    <div class="linha" style="justify-content:space-between"><button class="btn perigo" id="plExcluir">${ico('lixo')}Excluir</button><div class="linha"><button class="btn ghost" data-fechar>Cancelar</button><button class="btn" id="plSalvar">${ico('check')}Salvar</button></div></div></div>`, (c, fechar) => {
    ligarModo(c);
    const agir = acao(c, fechar, refazer);
    $('#plSalvar', c).onclick = () => { const m = lerModo(c); if (m && (m.modo !== 'agora' || confirm(`Publicar agora em ${nomes(d.contas)}?`))) agir(() => api(`/api/planner/post/${x.id}`, { method: 'PUT', body: { legenda: $('#plLeg', c).value, ...m, ...lerGrupos(c) } }), 'Post salvo no Planner'); };
    $('#plExcluir', c).onclick = () => confirm('Excluir este post do Planner? Não dá para desfazer.') && agir(() => api(`/api/planner/post/${x.id}`, { method: 'DELETE' }), 'Post excluído');
  });
}

// "Agendar" tab of a piece.
export async function painelAgendar(el, pc, atual) {
  el.innerHTML = '<div class="sub">Buscando suas contas…</div>';
  await comLogin(el, async () => {
    const [contas, gs] = await Promise.all([api('/api/planner/contas'), listaGrupos()]), ch = `planner:${pc.cliente}`, ultimas = JSON.parse(localStorage.getItem(ch) || '[]');
    const amanha = new Date(Date.now() + 864e5), u = pc.planner, video = ehVideo(atual);
    contas.sort((a, b) => ultimas.includes(b.id) - ultimas.includes(a.id)); // accounts last used for this client come first
    if (!desenhar(el, `<div class="form">${u ? `<div class="nota info">Último envio em ${quando(u.em)}: ${esc(nomes(u.contas))}${u.quando ? `, para ${quando(u.quando)}` : u.modo === 'agora' ? ', publicado na hora' : ', como rascunho'}.</div>` : ''}
      <div class="campo"><b>Onde publicar</b><input class="inp" id="plBusca" style="margin:6px 0" placeholder="Buscar conta ou rede" aria-label="Buscar conta ou rede"><div class="lista pl-contas">${contas.map(c => `<label class="item"><input type="checkbox" value="${esc(c.id)}" ${ultimas.includes(c.id) ? 'checked' : ''}><span class="grow"><b>${esc(c.nome)}</b><div class="sub">${esc(nomeRede(c.rede))} · nº ${esc(c.id)}</div></span></label>`).join('') || '<div class="sub">Nenhuma conta conectada. Conecte em Planner → Canais.</div>'}</div></div>
      ${camposModo('agendar', `${dataLocal(amanha)}T12:00`)}
      <div class="linha" style="align-items:flex-start">${camposGrupos(gs)}</div>
      <div class="linha" style="justify-content:space-between"><span class="sub">${video ? `Vai o vídeo que está na tela (${esc(atual)})` : `${pc.arquivos.filter(a => !ehVideo(a)).length} imagem(ns)`} e a legenda salva.</span><button class="btn grande" id="plEnviar">${ico('calendario')}Confirmar</button></div></div>`)) return;
    ligarModo(el);
    $('#plBusca', el).oninput = e => buscar($$('.pl-contas .item', el), e.target.value);
    $('#plEnviar', el).onclick = async () => {
      const ids = $$('.pl-contas input:checked', el).map(i => i.value), m = lerModo(el), cs = contas.filter(c => ids.includes(c.id));
      if (!ids.length) return aviso('Escolha ao menos uma conta', true);
      if (!m || (m.modo !== 'rascunho' && !confirm(`${m.modo === 'agora' ? 'Publicar agora' : `Agendar para ${quando(m.quando)}`} em ${nomes(cs)}?`))) return;
      try {
        const { job } = await api('/api/planner/enviar', { body: { pasta: pc.pasta, ids, ...m, ...lerGrupos(el), arquivo: video ? atual : '' } });
        localStorage.setItem(ch, JSON.stringify(ids));
        acompanhar(job, { titulo: 'Enviando ao Planner', aoTerminar: async j => { if (j.status === 'ok') { pc.planner = (await api(`/api/peca?pasta=${encodeURIComponent(pc.pasta)}`)).planner; if (el.isConnected && $('#plEnviar', el)) painelAgendar(el, pc, atual); } } });
      } catch (e) { falhou(e); }
    };
  });
}
