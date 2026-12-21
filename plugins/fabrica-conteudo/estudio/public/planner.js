// Telas do Planner com o visual do Estúdio. O Planner é só o motor: login, contas, fila, publicação e limites do plano.
import { $, $$, S, esc, ico, pintarIcones, api, aviso, falhou, modal, quando, ehVideo, acompanhar, tela } from './app.js';

const ABAS = [['painel', 'Resumo'], ['calendario', 'Calendário'], ['fila', 'Fila'], ['rascunhos', 'Rascunhos'], ['campanhas', 'Campanhas'], ['rotulos', 'Rótulos'], ['legendas', 'Legendas'], ['planilha', 'Planilha'], ['rss', 'RSS'], ['ia', 'Posts por IA'], ['arquivos', 'Arquivos'], ['marca', "Marca d'água"], ['canais', 'Canais'], ['uso', 'Uso e atividade'], ['suporte', 'Suporte']];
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
    if (/^Seu plano do Planner/.test(e.message)) {
      const p = await api('/api/planner').catch(() => ({}));
      if (el.isConnected) el.innerHTML = `<div class="card vazio"><h2>Este recurso não está no seu plano</h2><p class="sub">${esc(e.message)} Seu conteúdo continua como está.</p>${p.porta ? `<div class="linha" style="justify-content:center;margin-top:14px"><a class="btn" href="http://${location.hostname}:${p.porta}/pricing" target="_blank" rel="noopener">Ver planos</a></div>` : ''}</div>`;
      return;
    }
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
    <div class="linha"><a class="btn ghost" href="${completo}" target="_blank" rel="noopener" title="Estúdio de IA, plano e o que não está nesta tela">Painel completo</a><a class="btn" href="#/pecas">${ico('mais')}Agendar peça</a></div></div>
    <div class="chips" style="margin-bottom:16px">${ABAS.map(([k, n]) => `<a class="chip ${k === aba ? 'on' : ''}" href="#/planner?aba=${k}">${n}</a>`).join('')}</div><div id="pl"><div class="sub">Carregando…</div></div>`;
  const el = $('#pl');
  comLogin(el, () => ({ painel: () => painel(el), calendario: () => calendario(el, q.get('mes')), fila: () => fila(el, q.get('filtro') || ''), rascunhos: () => rascunhos(el), campanhas: () => grupos(el, 'campanhas'), rotulos: () => grupos(el, 'rotulos'), legendas: () => legendas(el), arquivos: () => arquivos(el), planilha: () => planilha(el), rss: () => programacoes(el, 'rss'), ia: () => programacoes(el, 'ia'), marca: () => marca(el), canais: () => canais(el, p), uso: () => uso(el, p), suporte: () => suporte(el) })[aba]()); // not awaited: the header shows at once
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

// ---------- programações: feed RSS e IA ----------
const DIAS = { mon: 'Seg', tue: 'Ter', wed: 'Qua', thu: 'Qui', fri: 'Sex', sat: 'Sáb', sun: 'Dom' };
const ENTREGA = { draft: 'Só criar rascunhos', automatic: 'Publicar sozinho' };
const PROG = {
  rss: { novo: 'Novo feed', sub: 'Transforma cada artigo novo de um site em post. Quem roda é o Planner: o computador pode ficar desligado.', vazio: 'Nenhum feed. Use o endereço RSS de um blog ou site de notícias.',
    nota: 'O Planner tem um defeito aqui: os rascunhos que o RSS cria não aparecem em Rascunhos e não abrem para editar. O que foi criado aparece em <b>Atividade</b>.' },
  ia: { novo: 'Nova programação', sub: 'A IA do Planner escreve posts a partir das suas instruções, nos dias e horários escolhidos. Gasta créditos de IA do plano.', vazio: 'Nenhuma programação de IA.',
    nota: 'Precisa de uma chave de IA cadastrada por quem administra o Planner. Sem ela, a IA do Planner costuma devolver textos genéricos. Faça um teste antes de confiar: os rascunhos podem não aparecer em Rascunhos. Para criar posts com a IA da Fábrica, use <a href="#/criar">Criar com IA</a>.' },
};
async function programacoes(el, tipo) {
  const g = PROG[tipo], itens = await api(`/api/planner/programacoes/${tipo}`), refazer = () => comLogin(el, () => programacoes(el, tipo));
  if (!desenhar(el, `<div class="linha" style="justify-content:space-between;margin-bottom:12px"><p class="sub" style="flex:1">${g.sub}</p><button class="btn" id="plNovo">${ico('mais')}${g.novo}</button></div>
    <div class="nota info" style="margin-bottom:12px">${g.nota}</div>
    ${itens.length ? `<div class="lista">${itens.map(x => `<div class="card pl-prog"><div class="linha" style="justify-content:space-between"><b>${esc(x.nome)}</b><span class="tag ${x.ativo ? 'ok' : ''}">${esc(x.status)}</span></div>
      <div class="sub">${esc([x.fonte, x.entrega, x.dias.map(d => DIAS[d]).join(', '), x.horas.join(', ')].filter(Boolean).join(' · '))}</div>
      ${x.amostra ? '<div class="sub">Exemplo do Planner. Não publica nada.</div>' : `<div class="sub">${x.ativo ? `Próxima: ${esc(x.proxima)} · ` : ''}${x.numeros.rascunhos} rascunhos, ${x.numeros.publicados} publicados, ${x.numeros.fila} na fila, ${x.numeros.falhas} falhas</div>${x.ativo && x.aviso ? `<div class="sub">${esc(x.aviso)}</div>` : ''}`}
      <div class="linha"><button class="btn ghost peq" data-id="${esc(x.id)}">${ico('editar')}Editar</button>${x.amostra ? '' : `<button class="btn ghost peq" data-ativ="${esc(x.id)}">Atividade</button><button class="btn ghost peq" data-acao="${x.ativo ? 'desligar' : 'ligar'}" data-de="${esc(x.id)}">${x.ativo ? 'Pausar' : 'Ligar'}</button>${x.ativo ? `<button class="btn ghost peq" data-acao="rodar" data-de="${esc(x.id)}">Rodar agora</button>` : ''}`}</div></div>`).join('')}</div>` : `<div class="card vazio">${g.vazio}</div>`}`)) return;
  pintarIcones(el);
  $('#plNovo', el).onclick = () => editarProgramacao(tipo, null, refazer);
  $$('[data-id]', el).forEach(b => (b.onclick = () => editarProgramacao(tipo, b.dataset.id, refazer)));
  $$('[data-ativ]', el).forEach(b => (b.onclick = async () => { const l = await carregar(`/api/planner/programacoes/${tipo}/${b.dataset.ativ}/atividade`); if (l) modal(`<h2>Atividade</h2><div class="lista" style="margin:14px 0">${l.map(t => `<div class="sub">${esc(t)}</div>`).join('') || '<div class="sub">Nada ainda.</div>'}</div><div class="linha" style="justify-content:flex-end"><button class="btn ghost" data-fechar>Fechar</button></div>`); }));
  $$('[data-acao]', el).forEach(b => (b.onclick = async () => {
    const x = itens.find(i => i.id === b.dataset.de), a = b.dataset.acao;
    if (a !== 'desligar' && !confirm(`${a === 'ligar' ? 'Ligar' : 'Rodar agora'} "${x.nome}"? Modo: ${x.entrega}.${tipo === 'ia' ? ' Gasta créditos de IA.' : ''}`)) return;
    $$('button', el).forEach(i => (i.disabled = true));
    try { await api(`/api/planner/programacoes/${tipo}/${x.id}/${a}`, { method: 'POST' }); aviso({ ligar: 'Ligada', desligar: 'Pausada', rodar: 'Pedido enviado. Veja em Atividade.' }[a]); } catch (e) { falhou(e); }
    refazer();
  }));
}
const marcar = (id, nome, v) => `<label class="chip"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> ${nome}</label>`;
async function editarProgramacao(tipo, id, refazer) {
  const rss = tipo === 'rss', url = `/api/planner/programacoes/${tipo}`, d = await carregar(`${url}/${id || 'nova'}`); if (!d) return;
  let contas, gs; try { [contas, gs] = await Promise.all([api('/api/planner/contas'), listaGrupos()]); } catch (e) { $('#modal').hidden = true; return falhou(e); }
  if ($('#modal').hidden) return; // closed while loading
  if (!id) Object.assign(d, { ativo: false }, rss ? {} : { idioma: 'pt' });
  const hora = h => `<input class="inp" type="time" value="${esc(h)}" aria-label="Horário" style="width:120px">`;
  const lib = l => l.map(i => `<div class="item"><label class="grow linha"><input type="checkbox" value="${esc(i.id)}" ${d.instrucoes.includes(i.id) ? 'checked' : ''}><span class="grow">${esc(i.texto)}</span></label><button class="btn ghost peq perigo" data-del="${esc(i.id)}" aria-label="Excluir instrução">${ico('lixo')}</button></div>`).join('') || '<div class="sub">Escreva a primeira instrução acima.</div>';
  modal(`<h2>${id ? esc(d.nome || 'Programação') : PROG[tipo].novo}</h2><div class="form" style="margin-top:14px">
    ${rss ? `<label class="campo">Endereço do feed (RSS)<div class="linha"><input class="inp" id="pUrl" type="url" style="flex:1" value="${esc(d.url || '')}" placeholder="https://site.com/feed"><button class="btn ghost" id="pVer">Ver artigos</button></div></label><div id="pPrevia"></div>` : ''}
    <label class="campo">Nome<input class="inp" id="pNome" value="${esc(d.nome || '')}" maxlength="120"></label>
    ${rss ? '' : `<div class="campo"><b>Instruções para a IA</b><div class="linha" style="margin:6px 0"><textarea class="inp" id="pNova" rows="2" style="flex:1" placeholder="Ex.: dica curta de cuidados com a pele no inverno" aria-label="Nova instrução"></textarea><button class="btn ghost" id="pAdd">Adicionar</button></div><div class="lista pl-contas" id="pLib">${lib(d.biblioteca)}</div></div>`}
    <div class="campo"><b>Onde publicar</b>${camposContas(contas, d.contas)}</div>
    <div class="campo"><b>Dias</b><div class="chips" id="pDias" style="margin-top:6px">${Object.entries(DIAS).map(([k, n]) => `<label class="chip"><input type="checkbox" value="${k}" ${d.dias.includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</div></div>
    <div class="campo"><b>Horários</b><div class="linha" id="pHoras" style="margin-top:6px;flex-wrap:wrap">${(d.horas.length ? d.horas : ['09:00']).map(hora).join('')}<button class="btn ghost peq" id="pHora">${ico('mais')}Horário</button></div></div>
    <div class="linha"><label class="campo" style="flex:1">Começa em<input class="inp" type="date" id="pIni" value="${esc(d.inicio || '')}"></label><label class="campo" style="flex:1">Termina em<input class="inp" type="date" id="pFim" value="${esc(d.fim || '')}"></label></div>
    ${rss ? `<div class="linha"><label class="campo" style="flex:1">Só artigos com estas palavras<input class="inp" id="pInc" value="${esc(d.incluir || '')}" placeholder="separe por vírgula"></label><label class="campo" style="flex:1">Pular artigos com estas palavras<input class="inp" id="pIgn" value="${esc(d.ignorar || '')}" placeholder="separe por vírgula"></label></div>
      <div class="chips">${marcar('pResumo', 'Incluir o resumo', d.resumo)}${marcar('pSemLink', 'Sem o link do artigo', d.semLink)}</div>`
    : `<div class="linha"><label class="campo" style="flex:1">Tom${sel('pTom', d.tons, d.tom)}</label><label class="campo" style="flex:1">Idioma${sel('pIdioma', d.idiomas, d.idioma)}</label><label class="campo" style="flex:1">Mídia${sel('pImg', { disable: 'Só texto', ai_image: 'Imagem feita pela IA' }, d.imagem)}</label></div>
      <div class="chips">${marcar('pHash', 'Hashtags', d.hashtags)}${marcar('pCta', 'Chamada para ação', d.cta)}${marcar('pEmoji', 'Emojis', d.emoji)}</div>
      <div class="linha"><label class="campo" style="flex:1">Máximo de créditos por vez<input class="inp" type="number" min="1" id="pVez" value="${esc(d.porVez)}"></label><label class="campo" style="flex:1">Máximo de créditos por mês<input class="inp" type="number" min="1" id="pMes" value="${esc(d.porMes)}"></label></div>`}
    <div class="linha" style="align-items:flex-start">${camposGrupos(gs, d.campanha, d.rotulos)}</div>
    <label class="campo">O que fazer com cada post<select class="inp" id="pEnt">${Object.entries(ENTREGA).map(([k, n]) => `<option value="${k}" ${k === d.entrega ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <div class="chips">${marcar('pAtivo', 'Programação ligada', d.ativo)}</div>
    ${rodape(id)}</div>`, (c, fechar) => {
    const agir = acao(c, fechar, refazer), v = k => $(k, c).value.trim(), on = k => $(k, c).checked;
    ligarContas(c);
    $('#pHora', c).onclick = e => e.currentTarget.insertAdjacentHTML('beforebegin', hora(''));
    if (rss) $('#pVer', c).onclick = async e => {
      e.preventDefault(); const p = $('#pPrevia', c); p.innerHTML = '<div class="sub">Lendo o feed…</div>';
      try { const r = await api('/api/planner/rss-previa', { body: { url: v('#pUrl'), incluir: v('#pInc'), ignorar: v('#pIgn') } }); p.innerHTML = `<div class="nota info"><b>${esc(r.titulo)}</b>${r.itens.map(i => `<div>${i.entra ? '✓' : '✕ (filtro)'} ${esc(i.titulo)}</div>`).join('') || '<div>Sem artigos.</div>'}</div>`; } catch (x) { p.innerHTML = ''; falhou(x); }
    };
    else {
      const ligarLib = () => $$('[data-del]', c).forEach(b => (b.onclick = async () => {
        if (!confirm('Excluir esta instrução da biblioteca do Planner?')) return;
        try { await api(`/api/planner/instrucoes/${b.dataset.del}`, { method: 'DELETE' }); b.closest('.item').remove(); } catch (x) { falhou(x); }
      }));
      ligarLib();
      $('#pAdd', c).onclick = async e => {
        const texto = v('#pNova'), b = e.currentTarget; if (!texto) return aviso('Escreva a instrução', true);
        b.disabled = true;
        try {
          const antes = $$('#pLib .item input', c).map(i => i.value); d.instrucoes = $$('#pLib input:checked', c).map(i => i.value);
          const l = await api('/api/planner/instrucoes', { body: { texto } }); d.instrucoes.push(...l.map(i => i.id).filter(i => !antes.includes(i)));
          $('#pLib', c).innerHTML = lib(l); pintarIcones(c); ligarLib(); $('#pNova', c).value = '';
        } catch (x) { falhou(x); }
        b.disabled = false;
      };
    }
    $('[data-salvar]', c).onclick = () => {
      const b = { nome: v('#pNome'), contas: lerContas(c), dias: $$('#pDias input:checked', c).map(i => i.value), horas: [...new Set($$('#pHoras input', c).map(i => i.value).filter(Boolean))].sort(), inicio: v('#pIni'), fim: v('#pFim'), entrega: v('#pEnt'), ativo: on('#pAtivo'), ...lerGrupos(c),
        ...(rss ? { url: v('#pUrl'), incluir: v('#pInc'), ignorar: v('#pIgn'), resumo: on('#pResumo'), semLink: on('#pSemLink') } : { instrucoes: $$('#pLib input:checked', c).map(i => i.value), tom: v('#pTom'), idioma: v('#pIdioma'), imagem: v('#pImg'), hashtags: on('#pHash'), cta: on('#pCta'), emoji: on('#pEmoji'), porVez: +v('#pVez'), porMes: +v('#pMes') }) };
      const falta = !b.nome ? 'Dê um nome' : rss && !b.url ? 'Informe o endereço do feed' : !rss && !b.instrucoes.length ? 'Escolha ao menos uma instrução' : !b.contas.length ? 'Escolha ao menos uma conta' : !b.dias.length ? 'Escolha ao menos um dia' : !b.horas.length ? 'Informe um horário' : '';
      if (falta) return aviso(falta, true);
      if (b.ativo && !confirm(`Ligar agora em ${nomes(contas.filter(x => b.contas.includes(x.id)))}? ${b.entrega === 'automatic' ? 'Os posts saem sozinhos, sem você revisar.' : 'Os posts viram rascunho.'}${rss ? '' : ' Gasta créditos de IA.'}`)) return;
      agir(() => api(id ? `${url}/${id}` : url, { method: id ? 'PUT' : 'POST', body: b }), 'Salvo no Planner');
    };
    if (id) $('[data-excluir]', c).onclick = () => confirm(`Excluir "${d.nome}" do Planner? Os posts já criados continuam. Não dá para desfazer.`) && agir(() => api(`${url}/${id}/excluir`, { method: 'POST' }), 'Excluída');
  });
}

// ---------- importar planilha ----------
const MODELO = '\uFEFFlegenda;data;hora;arquivo;link\r\n"Dica do dia: beba água, sua pele agradece";30/12/2030;09:00;dica.png;\r\n"Sem data, este vira rascunho";;;"capa.png | pagina2.png";https://seusite.com\r\n';
async function planilha(el) {
  const [contas, gs] = await Promise.all([api('/api/planner/contas'), listaGrupos()]);
  let linhas = [];
  if (!desenhar(el, `<p class="sub" style="margin-bottom:12px">Crie muitos posts de uma vez. Linha com data é agendada; sem data, vira rascunho. Na coluna <b>arquivo</b>, use o nome de uma imagem ou vídeo da aba <a href="#/planner?aba=arquivos">Arquivos</a> (o Instagram exige).</p>
    <div class="form"><div class="linha"><a class="btn ghost" href="data:text/csv;charset=utf-8,${encodeURIComponent(MODELO)}" download="modelo-planner.csv">${ico('baixar')}Baixar modelo</a><label class="btn" tabindex="0">${ico('upload')}Escolher planilha (CSV)<input type="file" id="plCsv" accept=".csv,text/csv" hidden></label></div>
    <div id="plLinhas"></div>
    <div class="campo"><b>Onde publicar</b>${camposContas(contas, [])}</div>
    <div class="linha" style="align-items:flex-start">${camposGrupos(gs)}</div>
    <div class="chips">${marcar('plTudoRasc', 'Salvar tudo como rascunho', false)}</div>
    <div class="linha" style="justify-content:flex-end"><button class="btn grande" id="plImportar" disabled>${ico('calendario')}Importar</button></div></div>`)) return;
  pintarIcones(el); ligarContas(el);
  const boas = () => linhas.filter(l => !l.erro);
  $('#plCsv', el).onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    linhas = []; $('#plLinhas', el).innerHTML = '';
    try {
      const b = await f.arrayBuffer(); let texto; try { texto = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { texto = new TextDecoder('windows-1252').decode(b); } // Excel in Portuguese saves the second one
      linhas = await api('/api/planner/planilha/ler', { body: { texto } });
      $('#plLinhas', el).innerHTML = `<p style="margin-bottom:8px"><b>${esc(f.name)}</b>: ${boas().length} pronta(s)${linhas.length > boas().length ? `, ${linhas.length - boas().length} com problema (ficam de fora)` : ''}</p><div class="lista pl-contas">${linhas.map(l => `<div class="item"><span class="grow"><b>${esc(l.legenda || 'Sem legenda')}</b><div class="sub">Linha ${l.n} · ${esc([l.quando ? quando(l.quando) : l.erro ? '' : 'rascunho', l.arquivo].filter(Boolean).join(' · '))}</div>${l.erro ? `<div class="sub">${esc(l.erro)}</div>` : ''}</span><span class="tag ${l.erro ? 'erro' : 'ok'}">${l.erro ? 'Corrigir' : 'Pronta'}</span></div>`).join('') || '<div class="sub">A planilha está vazia.</div>'}</div>`;
    } catch (x) { falhou(x); }
    $('#plImportar', el).disabled = !boas().length;
  };
  $('#plImportar', el).onclick = async () => {
    const ids = lerContas(el), rasc = $('#plTudoRasc', el).checked, vao = boas().map(l => (rasc ? { ...l, quando: '' } : l)), com = vao.filter(l => l.quando).length;
    if (!ids.length) return aviso('Escolha ao menos uma conta', true);
    if (!confirm(`Criar ${vao.length} post(s) em ${nomes(contas.filter(c => ids.includes(c.id)))}? ${com} agendado(s) e ${vao.length - com} rascunho(s).`)) return;
    $('#plImportar', el).disabled = true; // the same sheet is not sent twice by accident
    try { const { job } = await api('/api/planner/planilha', { body: { linhas: vao, ids, ...lerGrupos(el) } }); acompanhar(job, { titulo: 'Importando a planilha' }); } catch (e) { falhou(e); $('#plImportar', el).disabled = false; }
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
// ---------- uso, atividade e suporte ----------
async function uso(el, p) {
  const r = await api('/api/planner/uso'), site = `http://${location.hostname}:${p.porta}/portal`;
  const lista = (l, f, vazio) => l.length ? `<div class="lista pl-contas">${l.map(f).join('')}</div>` : `<div class="card vazio">${vazio}</div>`;
  desenhar(el, `<div class="grade auto" style="margin-bottom:16px">${num(r.usados, 'Créditos de IA usados')}${num(esc(r.restante || '–'), 'Créditos restantes')}</div>
    <div class="linha" style="margin-bottom:16px"><a class="btn ghost" href="${site}/teams" target="_blank" rel="noopener">Equipe</a><a class="btn ghost" href="${site}/profile" target="_blank" rel="noopener">Perfil e senha</a><span class="sub">Abrem no Planner.</span></div>
    <h2 style="margin-bottom:10px">Onde os créditos foram usados</h2>${lista(r.creditos, x => `<div class="item"><span class="grow"><b>${esc(x.acao)}</b><div class="sub">${esc(quando(x.quando))}</div></span><span class="tag">${x.creditos}</span></div>`, 'Nenhum crédito usado.')}
    <h2 style="margin:16px 0 10px">Atividade da conta</h2><p class="sub" style="margin-bottom:8px">As ações mais recentes. O Planner registra as descrições em inglês.</p>${lista(r.atividades, x => `<div class="item"><span class="grow"><b>${esc(x.descricao || x.evento)}</b><div class="sub">${esc(quando(x.quando))}</div></span></div>`, 'Nada registrado.')}`);
}
async function suporte(el) {
  const r = await api('/api/planner/suporte'), refazer = () => comLogin(el, () => suporte(el));
  if (!desenhar(el, `<div class="linha" style="justify-content:space-between;margin-bottom:12px"><p class="sub" style="flex:1">Fale com a equipe do Planner e acompanhe as respostas.</p><button class="btn" id="plNovo">${ico('mais')}Novo chamado</button></div>
    ${r.itens.length ? `<div class="lista">${r.itens.map(x => `<button class="item" style="text-align:left;cursor:pointer;width:100%" data-id="${esc(x.id)}"><span class="grow"><b>${esc(x.titulo)}</b><div class="sub">${esc(x.resumo)}</div>${x.quando ? `<div class="sub">${esc(quando(x.quando))}</div>` : ''}</span>${x.novo ? '<span class="tag falta">Resposta nova</span>' : ''}<span class="tag ${x.aberto ? '' : 'ok'}">${esc(x.status)}</span></button>`).join('')}</div>` : '<div class="card vazio">Nenhum chamado.</div>'}`)) return;
  $('#plNovo', el).onclick = () => modal(`<h2>Novo chamado</h2><div class="form" style="margin-top:14px"><label class="campo">Categoria${sel('sCat', r.categorias)}</label><label class="campo">Assunto<input class="inp" id="sTit" maxlength="160"></label><label class="campo">Detalhes<textarea class="inp" id="sTxt" rows="6" placeholder="O que aconteceu e em qual tela"></textarea></label>${rodape(null, 'Enviar')}</div>`, (c, fechar) => {
    const agir = acao(c, fechar, refazer);
    $('[data-salvar]', c).onclick = () => { const b = { categoria: $('#sCat', c).value, assunto: $('#sTit', c).value.trim(), detalhes: $('#sTxt', c).value.trim() }; if (!b.categoria || !b.assunto || !b.detalhes) return aviso('Preencha todos os campos', true); agir(() => api('/api/planner/suporte', { body: b }), 'Chamado enviado'); };
  });
  $$('[data-id]', el).forEach(b => (b.onclick = async () => {
    const url = `/api/planner/suporte/${b.dataset.id}`, d = await carregar(url); if (!d) return;
    modal(`<h2>${esc(d.titulo)}</h2><div class="lista" style="margin:14px 0">${d.mensagens.map(m => `<div class="item"><span class="grow"><b>${esc(m.autor)}</b>${m.quando ? ` <span class="sub">${esc(quando(m.quando))}</span>` : ''}<div style="white-space:pre-wrap;margin-top:4px">${esc(m.texto)}</div></span></div>`).join('')}</div>
      ${d.aberto ? `<label class="campo">Resposta<textarea class="inp" id="sResp" rows="4"></textarea></label><div class="linha" style="justify-content:space-between;margin-top:12px"><button class="btn ghost" id="sResolver">Marcar como resolvido</button><div class="linha"><button class="btn ghost" data-fechar>Fechar</button><button class="btn" id="sEnviar">Responder</button></div></div>` : '<div class="linha" style="justify-content:flex-end"><button class="btn ghost" data-fechar>Fechar</button></div>'}`, (c, fechar) => {
      if (!d.aberto) return;
      const agir = acao(c, fechar, refazer);
      $('#sEnviar', c).onclick = () => { const texto = $('#sResp', c).value.trim(); if (!texto) return aviso('Escreva a resposta', true); agir(() => api(`${url}/responder`, { body: { texto } }), 'Resposta enviada'); };
      $('#sResolver', c).onclick = () => confirm('Marcar este chamado como resolvido?') && agir(() => api(`${url}/resolver`, { method: 'POST' }), 'Chamado resolvido');
    });
  }));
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
// Next date with this weekday and time, as the date field takes it.
function proximo({ dia, hora }) {
  const d = new Date(), [h, m] = hora.split(':'); d.setHours(h, m, 0, 0);
  while (d <= new Date() || Object.keys(DIAS)[(d.getDay() + 6) % 7] !== dia) d.setDate(d.getDate() + 1);
  return `${dataLocal(d)}T${hora}`;
}
// Account picker with search, inside `c`.
const camposContas = (contas, marcadas) => `<input class="inp" id="plBusca" style="margin:6px 0" placeholder="Buscar conta ou rede" aria-label="Buscar conta ou rede"><div class="lista pl-contas" id="plContas">${[...contas].sort((a, b) => marcadas.includes(b.id) - marcadas.includes(a.id)).map(c => `<label class="item"><input type="checkbox" value="${esc(c.id)}" ${marcadas.includes(c.id) ? 'checked' : ''}><span class="grow"><b>${esc(c.nome)}</b><div class="sub">${esc(nomeRede(c.rede))} · nº ${esc(c.id)}</div></span></label>`).join('') || '<div class="sub">Nenhuma conta conectada. Conecte em Planner → Canais.</div>'}</div>`;
const ligarContas = c => ($('#plBusca', c).oninput = e => buscar($$('#plContas .item', c), e.target.value));
const lerContas = c => $$('#plContas input:checked', c).map(i => i.value);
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
    if (!desenhar(el, `<div class="form">${u ? `<div class="nota info">Último envio em ${quando(u.em)}: ${esc(nomes(u.contas))}${u.quando ? `, para ${quando(u.quando)}` : u.modo === 'agora' ? ', publicado na hora' : ', como rascunho'}.</div>` : ''}
      <div class="campo"><b>Onde publicar</b>${camposContas(contas, ultimas)}</div>
      ${camposModo('agendar', `${dataLocal(amanha)}T12:00`)}
      <div id="plSug"><button class="btn ghost peq" id="plHoras" title="Usa 1 crédito de IA do Planner">${ico('calendario')}Sugerir horário</button></div>
      <div class="linha" style="align-items:flex-start">${camposGrupos(gs)}</div>
      <div class="linha" style="justify-content:space-between"><span class="sub">${video ? `Vai o vídeo que está na tela (${esc(atual)})` : `${pc.arquivos.filter(a => !ehVideo(a)).length} imagem(ns)`} e a legenda salva.</span><button class="btn grande" id="plEnviar">${ico('calendario')}Confirmar</button></div></div>`)) return;
    ligarModo(el);
    ligarContas(el);
    const sug = $('#plSug', el), mostrar = () => (sug.hidden = $('#plModo', el).value !== 'agendar');
    $('#plModo', el).addEventListener('change', mostrar); mostrar();
    $('#plHoras', el).onclick = async e => {
      const ids = lerContas(el), b = e.currentTarget; if (!ids.length) return aviso('Escolha ao menos uma conta', true);
      b.disabled = true;
      try {
        const h = await api(`/api/planner/horarios?contas=${ids}`); $('.chips', sug)?.remove();
        sug.insertAdjacentHTML('beforeend', `<div class="chips" style="margin-top:8px">${h.map(x => `<button class="chip" data-quando="${proximo(x)}" title="${esc(x.motivo)}">${DIAS[x.dia]} ${esc(x.hora)}</button>`).join('')}<p class="sub" style="width:100%">${esc(h[0]?.motivo || 'Sem sugestão para estas contas.')}</p></div>`);
        $$('[data-quando]', sug).forEach(c => (c.onclick = () => { $('#plQuando', el).value = c.dataset.quando; $$('.chip', sug).forEach(k => k.classList.toggle('on', k === c)); $('.sub', sug).textContent = c.title; }));
      } catch (x) { falhou(x); }
      b.disabled = false;
    };
    $('#plEnviar', el).onclick = async () => {
      const ids = lerContas(el), m = lerModo(el), cs = contas.filter(c => ids.includes(c.id));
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
