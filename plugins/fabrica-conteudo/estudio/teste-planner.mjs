// Teste da conexão com o Planner contra um Planner simulado (não usa internet nem chaves reais).
//   node estudio/teste-planner.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { criarPonte } from './ponte.mjs';
import { contas, enviar, agenda, fila, rascunhos, lerPost, salvarPost, excluirPost, painel, listarGrupos, legendas, programacoes, acaoProgramacao, lerPlanilha, enviarPlanilha, melhorHorario, lerMarca, uso, chamados, lerChamado, criarChamado, responderChamado } from '../motor/planner.mjs';

const ouvir = s => new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s.address().port)));
const ID = 'a'.repeat(32), excluidos = [];
let visto, modo = 'ok', salvos = [], ligada = true, acoes = [], semPlano;
const arr = v => [v, { s: 'arr' }], q = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const agora = () => { const d = new Date(Date.now() + 6e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
let composer = { account_ids: arr([]), caption: '', media_items: arr([]), schedule_slots: arr([agora()]) };
const foto = () => JSON.stringify({ data: { composer: [composer, { s: 'arr' }] }, memo: { name: 'modules.x.publishing-calendar', errors: [] } });
const falso = http.createServer((req, res) => {
  let s = ''; req.on('data', d => (s += d)); req.on('end', () => {
    visto = { ...req.headers, corpo: s };
    const A = `http://${req.headers.host}`;
    const json = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/portal/publishing') {
      if (!/sessao=logado/.test(req.headers.cookie || '')) { res.writeHead(302, { Location: `${A}/login` }); return res.end(); }
      const ops = JSON.stringify([{ key: '7', label: "D'Água", providerKey: 'instagram' }, { key: '8', label: 'Vídeo', providerKey: 'tiktok' }]).replace(/"/g, '\\u0022').replace(/'/g, '\\u0027');
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(`<head></head><div wire:snapshot="${q(foto())}"></div><div x-data="{ options: JSON.parse('${ops}') }"></div><script data-csrf="tk" data-update-uri="${A}/lw/update"></script>`);
    }
    if (/^\/portal\/publishing\/(queue|drafts)/.test(req.url)) {
      const n = +req.url.split('page=')[1], id = String(n).repeat(32);
      res.writeHead(200, { 'Content-Type': 'text/html' });
      if (n > 2) return res.end('<head></head>');
      return res.end(req.url.includes('queue')
        ? `<table><tr><th>x</th></tr><tr><td>c</td><td><i class="fa-brands fa-instagram"></i><p>Loja</p><p>@l</p></td><td><p>Post &amp; ${n}</p></td><td>30/12/2026 11:00</td><td class="z"><span class="t"> Falha </span><p>Token vencido</p></td><td><b wire:click="deleteQueueItem('${id}')"></b></td></tr></table>`
        : `<p>Topo</p><div><i class="fa-brands fa-tiktok"></i><p>Loja</p><p>@l</p><p>Atualizado</p><p>20/12/2026 14:51</p><p>Texto ${n}</p><img src="/portal/files/${ID}/preview"><b wire:click="deleteDraft(&#039;${id}&#039;)"></b></div>`);
    }
    // Samples cut from the real Planner pages (dashboard, campaigns, captions).
    if (req.url === '/portal/dashboard') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<script>x = "Postagens atrasadas 99"</script><p>Um início de dia focado.</p><p>Agency Lifetime</p> <p>Expira em: 2027-01-01</p> Créditos disponíveis <b>Ilimitado</b> Postagens atrasadas <b>1</b> Postagens com falha <b>10</b> Rascunhos para continuar <b>2</b> Publicado 0 Entregue Agendado 3 Aguardando Rascunhos 1 Ainda Falha 4 Exigir'); }
    if (req.url === '/portal/publishing/campaigns') {
      const linha = (id, nome, desc) => `<div><span style="background-color: #ff7a00;"></span><div><p>${nome}</p>${desc ? `<p>${desc}</p>` : ''}</div></div><div><p>Status</p><p>Active</p></div><div><p>Linha do tempo</p><p>Dec 21, 2026 to Dec 31, 2026</p></div><button style="background-color: transparent;" wire:click="edit(${id})"></button><button wire:click="duplicate(${id})"></button><button wire:click="delete(${id})"></button>`;
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(`<div wire:snapshot="${q(JSON.stringify({ data: {}, memo: { name: 'x.publishing-campaigns' } }))}"></div><script data-csrf="tk" data-update-uri="${A}/lw/update"></script><p>Criar campanha</p><span style="background-color: #2563eb;"></span>${linha(3, 'Natal &amp; Ano', 'Promo')}${linha(4, 'Sem descrição', '')}`);
    }
    if (req.url.startsWith('/portal/captions')) {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(req.url.endsWith('page=1') ? '<article wire:key="caption-card-53"> <div><span><i></i>Manual</span><span data-status="active">Ativo</span></div> <h2>Assinatura</h2><p>Linha 1\nLinha &amp; 2</p></article><article wire:key="caption-card-54"> <div><span><i></i>IA assistida</span><span data-status="draft">Rascunho</span></div> <h2>Outra</h2><p>Texto</p></article>' : '');
    }
    if (req.url.startsWith('/portal/rss-schedules')) {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      if (!/page=1$|schedules$/.test(req.url)) return res.end('');
      return res.end(`<div wire:snapshot="${q(JSON.stringify({ data: {}, memo: { name: 'x.rss-schedule-index' } }))}"></div><script data-csrf="tk" data-update-uri="${A}/lw/update"></script><div wire:key="rss-row-3" class="z"><span class="schedule-feed-icon"><i class="fa-light fa-rss"></i></span><h2><a href="${A}/portal/rss-schedules/${ID}/edit" wire:navigate>Blog &amp; cia</a></h2><p>site.com</p><span class="schedule-mode"><i></i>Criar rascunhos</span> <span class="schedule-feed-status" data-tone="success"><span></span>${ligada ? 'Ativado' : 'Pausado'}</span> </div> <div class="schedule-feed-body"><div class="schedule-weekdays"><span class="is-selected">Seg.</span><span class="">Terça</span><span class="is-selected">Quarta</span></div><div class="schedule-time-slots"><span><i></i>09:00</span></div><section class="schedule-next-run"><h3>Próxima</h3><strong>02 Feb 2027, 09:00</strong></section></div><div class="schedule-feed-notice" data-tone="x"><i></i><span>Aguardando.</span></div><div class="schedule-outcomes"> <span><strong>1</strong>R</span><span><strong>0</strong>P</span><span><strong>2</strong>F</span><span><strong>0</strong>X</span> </div><button wire:click="toggleSchedule('${ID}')"></button></div>`);
    }
    if (req.url === '/portal/watermark') { res.writeHead(semPlano, semPlano === 403 ? { 'X-Plan-Upgrade': 'watermark' } : {}); return res.end('x'); }
    if (/^\/portal\/(credits|activity|support)/.test(req.url)) {
      const tabela = l => `<table><thead><tr><th>x</th></tr></thead><tbody class="z">${l}</tbody></table>`, comp = n => `<div wire:snapshot="${q(JSON.stringify({ data: {}, memo: { name: n } }))}"></div><script data-csrf="tk" data-update-uri="${A}/lw/update"></script>`;
      res.writeHead(200, { 'Content-Type': 'text/html' });
      if (req.url === '/portal/credits') return res.end(`<p>Créditos usados</p><b>13</b> Total <p>Restante</p><b>Ilimitado</b>${tabela('<tr class="a"><td><p>Melhor momento</p><p>ai-studio.best-time</p></td><td><span>2</span></td><td>1</td><td>Ilimitado</td><td><p>ids: 3</p></td><td> 2026-12-21 18:54:47 </td></tr>')}`);
      if (req.url === '/portal/activity') return res.end(tabela('<tr><td><p>Portal X</p></td><td><p>Created &amp; saved.</p><details><p>a: 1</p></details></td><td>ADMIN</td><td>t</td><td>2026-12-21 18:51:21</td></tr><tr><td colspan="5">Nada</td></tr>'));
      if (req.url === '/portal/support') return res.end(comp('x.portal-support-index') + `<select wire:model.defer="cateId"><option value="">Selecione</option><option value="1">Ajuda</option></select>${tabela([['Novo', true], ['Velho', false]].map(([n, ab]) => `<tr><td><div><p>${n}</p> <!--[if BLOCK]><![endif]-->${ab ? '<span class="r"> Não lido </span>' : ''}</div><span class="font-mono">#1</span><p>Resumo</p></td><td><span class="i"><i></i> Ajuda </span><span> ${ab ? 'Abrir' : 'Resolvido'} </span></td><td><p>2026-11-03 04:30</p></td><td><a href="${A}/portal/support/${ID}">Ver</a>${ab ? '<form wire:submit="resolveTicket(1)"></form>' : ''}</td></tr>`).join(''))}`);
      return res.end(`${comp('x.portal-support-show')}<h1 class="t">Título</h1><div class="relative flex gap-4"><span>PH</span><p>Ana</p><p class="mt-3 whitespace-pre-line x">Linha 1\nLinha 2</p></div><div class="relative flex gap-4"><span>PH</span><p>Suporte</p><p>2026-11-03 01:30</p><div class="html-editor-surface [&>*:last-child]:mb-0" style="color: red;"><p>Oi &lt;b&gt;</p><p>Tchau</p></div></div><form wire:submit="sendReply"><p>Responder</p></form><aside>Lixo</aside>`);
    }
    if (req.url === '/portal/ai-studio/timing') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(`<div wire:snapshot="${q(JSON.stringify({ data: {}, memo: { name: 'x.best-time-index' } }))}"></div><script data-csrf="tk" data-update-uri="${A}/lw/update"></script>`); }
    if (req.url.startsWith('/portal/files/picker/media?')) return json(200, { data: [{ id: 5, idSecure: ID, name: 'Capa_1.png' }] });
    if (req.url === '/portal/files/picker/media/upload') return json(200, { data: [{ id: 1, name: s.match(/filename="([^"]+)"/)[1] }] });
    if (req.url === '/lw/update') {
      const { _token, components: [c] } = JSON.parse(s); assert.equal(_token, 'tk');
      for (const [k, v] of Object.entries(c.updates)) if (!k.includes('network')) composer[k.slice(9)] = Array.isArray(v) ? arr(v) : v;
      if (c.calls[0].method === 'suggest') return json(200, { components: [{ snapshot: JSON.stringify({ data: { result: arr([[{ weekday: 'wed', hour: 9, label: 'WED 09:00', reasons: arr(['Com base em 2 postagens.']) }, { s: 'arr' }], [{ weekday: 'x', hour: 1 }, { s: 'arr' }]]) }, memo: { errors: [] } }), effects: {} }] });
      if (['createTicket', 'sendReply'].includes(c.calls[0].method)) { acoes.push(c.updates); return json(200, { components: [{ snapshot: JSON.stringify({ data: {}, memo: { errors: c.updates.title === '' ? { title: ['O campo assunto é obrigatório.'] } : [] } }), effects: {} }] }); }
      let dispatches = [], tela = '';
      const [metodo, [id]] = [c.calls[0].method, c.calls[0].params.length ? c.calls[0].params : ['']];
      if (c.updates.focusDate) tela = `<div data-drag-payload='${q(JSON.stringify({ post_id: ID, title: 'A & "B"', time: '11:00', date: '2099-01-02', can_edit: true }))}'><i class="fa-brands fa-x-twitter"></i><span title="X | Loja | @l | 11:00">L</span><span> Pending </span><img src="${A}/portal/files/${ID}/preview"></div>`;
      if (metodo === 'editPost') composer = { ...composer, editing_post_id: id, caption: 'velha', account_ids: arr(['7']), media_items: arr([{ idSecure: ID, name: 'a.png', isImage: true }]) };
      if (metodo === 'deletePost') excluidos.push(id);
      if (metodo === 'openComposer') composer = { ...composer, editing_post_id: '', caption: '', media_items: arr([]) };
      if (metodo === 'toggleSchedule') { ligada = !ligada; acoes.push(id); }
      if (c.calls[0].method === 'saveComposer') {
        if (modo === 'cai') return req.socket.destroy();
        salvos.push({ ...c.updates, modo: c.calls[0].params[0] });
        dispatches = [{ name: 'app-toast', params: [modo === 'limite' ? { type: 'error', message: 'Limite do plano atingido.' } : { type: 'success', message: 'ok' }] }];
      }
      return json(200, { components: [{ snapshot: foto(), effects: { dispatches, html: tela } }] });
    }
    if (req.url === '/sai') { res.writeHead(302, { Location: '/portal' }); return res.end(); }
    if (req.url === '/rede') { res.writeHead(302, { Location: 'https://facebook.com/x' }); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': ['sessao=abc; path=/; secure; httponly; samesite=lax', 'XSRF-TOKEN=t; path=/; secure'] });
    res.end(`<html><head></head><a href="${A}/portal">x</a><video class="a" src="${A}/v"></video><img src="${A}/i"><code>${A}/api</code><i wire:snapshot="{&quot;u&quot;:&quot;${A}/z&quot;}"></i></html>`);
  });
});
const alvo = `http://127.0.0.1:${await ouvir(falso)}`;
const ponte = criarPonte(alvo, 3838);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planner-'));
try {
  const porta = await ouvir(ponte), local = `http://localhost:${porta}`;
  const pedir = (rota, headers = {}, method = 'GET') => new Promise((ok, erro) => { const q = http.request({ host: '127.0.0.1', port: porta, path: rota, method, headers: { host: `localhost:${porta}`, ...headers } }, r => { let s = ''; r.on('data', d => (s += d)); r.on('end', () => ok({ status: r.statusCode, h: r.headers, s })); }); q.on('error', erro); q.end(); });
  const r = await pedir('/portal', { cookie: 'planner_sessao=abc; XSRF-TOKEN=t; outro=segredo', origin: local, referer: `${local}/a` });
  assert.equal(visto.cookie, 'sessao=abc; XSRF-TOKEN=t'); assert.equal(visto.origin, alvo); assert.equal(visto.referer, `${alvo}/a`);
  assert.deepEqual(r.h['set-cookie'], ['planner_sessao=abc; path=/; httponly; samesite=lax', 'XSRF-TOKEN=t; path=/']);
  assert(r.s.includes(`href="${local}/portal"`) && r.s.includes(`<code>${alvo}/api`) && r.s.includes(`&quot;${alvo}/z&quot;`));
  assert(r.s.includes(`src="${alvo}/v"`) && r.s.includes(`src="${local}/i"`)); // videos go through memory
  new Function(r.s.match(/<script>([\s\S]*?)<\/script>/)[1]); // the injected code is valid on its own
  assert(r.s.includes("+':3838')"));
  assert.match(r.h['content-security-policy'], /frame-ancestors http:\/\/localhost:3838/);
  assert.equal((await pedir('/sai')).h.location, `${local}/portal`);
  assert.match((await pedir('/rede', { 'sec-fetch-dest': 'iframe' })).s, /abre fora da Fábrica/);
  assert.equal((await pedir('/portal', { origin: 'https://mal.com' }, 'POST')).status, 403);
  assert.equal((await pedir('/portal', { host: 'mal.com' })).status, 403);

  // ---- comando motor/planner.mjs, com a sessão guardada na ponte ----
  const peca = (tipo, arquivos) => fs.writeFileSync(path.join(dir, 'peca.json'), JSON.stringify({ tipo, legenda: 'Oi "você"', arquivos }));
  for (const a of ['1.png', '2.png', 'v.mp4']) fs.writeFileSync(path.join(dir, a), 'x');
  peca('carrossel', ['1.png', '2.png']);
  const mandar = o => enviar(local, dir, { quando: '2099-01-02T10:00', ids: ['7'], ...o }, () => {});
  await assert.rejects(mandar(), /pediu login/);
  const c = await pedir('/portal', { cookie: 'planner_sessao=logado', 'sec-fetch-dest': 'iframe' });
  await pedir('/img', { cookie: 'planner_sessao=velha', 'sec-fetch-dest': 'image' }); // must not replace the login in memory
  assert(!c.s.includes('logado'));
  assert.deepEqual(await contas(local), [{ id: '7', nome: "D'Água", rede: 'instagram' }, { id: '8', nome: 'Vídeo', rede: 'tiktok' }]);
  assert.equal((await mandar()).formato, 'feed');
  assert.deepEqual(composer.media_items[0].map(m => m.name), ['1.png', '2.png']);
  assert.deepEqual(composer.schedule_slots[0], ['2099-01-02T10:00']);
  composer.schedule_slots = arr([agora()]);
  peca('reel', ['v.mp4', '1.png']); await mandar({ quando: '' });
  assert.deepEqual(salvos, [{ 'composer.network_options.instagram.post_to': 'feed', modo: 'scheduled' }, { 'composer.network_options.instagram.post_to': 'reels', modo: 'draft' }]);
  modo = 'limite'; await assert.rejects(mandar(), /Limite do plano atingido/); composer.schedule_slots = arr([agora()]);
  modo = 'cai'; await assert.rejects(mandar(), /NÃO repita/); composer.schedule_slots = arr([agora()]);
  modo = 'ok'; await mandar({ modo: 'agora', quando: '' }); assert.equal(salvos.at(-1).modo, 'scheduled'); assert.equal(composer.schedule_mode, 'immediately');

  // ---- telas do Estúdio ----
  assert.deepEqual(await painel(local), { atrasados: 1, falhas: 10, rascunhos: 2, mes: { publicados: 0, agendados: 3, rascunhos: 1, falhas: 4 }, plano: { nome: 'Agency Lifetime', expira: '2027-01-01' }, creditos: 'Ilimitado' });
  assert.deepEqual(await listarGrupos(local, 'campanhas'), [
    { id: '3', cor: '#ff7a00', nome: 'Natal & Ano', descricao: 'Promo', status: 'active', periodo: '21/12/2026 a 31/12/2026' },
    { id: '4', cor: '#ff7a00', nome: 'Sem descrição', descricao: '', status: 'active', periodo: '21/12/2026 a 31/12/2026' }]);
  await assert.rejects(listarGrupos(local, 'x'), /inválido/);
  assert.deepEqual(await legendas(local), [{ id: '53', nome: 'Assinatura', texto: 'Linha 1 Linha & 2', status: 'active', ia: false }, { id: '54', nome: 'Outra', texto: 'Texto', status: 'draft', ia: true }]);
  assert.deepEqual(await agenda(local, '2099-01'), [{ id: ID, titulo: 'A & "B"', data: '2099-01-02', hora: '11:00', editavel: true, conta: 'Loja', rede: 'x', status: 'Pending', midia: ID }]);
  const f = await fila(local); assert.equal(f.length, 2);
  assert.deepEqual(f[0], { id: '1'.repeat(32), conta: 'Loja', rede: 'instagram', titulo: 'Post & 1', quando: '30/12/2026 11:00', status: 'Falha', motivo: 'Token vencido' });
  assert.deepEqual((await rascunhos(local))[1], { id: '2'.repeat(32), conta: 'Loja', rede: 'tiktok', titulo: 'Texto 2', quando: '20/12/2026 14:51', midia: ID });
  assert.equal((await lerPost(local, ID)).legenda, 'velha');
  await salvarPost(local, ID, { legenda: 'nova', quando: '2099-01-03T09:00', modo: 'agendar' });
  assert.equal(composer.caption, 'nova'); assert.deepEqual(composer.schedule_slots[0], ['2099-01-03T09:00']);
  await assert.rejects(salvarPost(local, ID, { legenda: '', modo: 'xx' }), /Escolha/);
  await excluirPost(local, ID); assert.deepEqual(excluidos, [ID]);
  await assert.rejects(excluirPost(local, '../x'), /inválido/);
  // ---- programações e planilha ----
  assert.deepEqual(await programacoes(local, 'rss'), [{ id: ID, nome: 'Blog & cia', fonte: 'site.com', entrega: 'Criar rascunhos', status: 'Ativado', amostra: false, ativo: true, dias: ['mon', 'wed'], horas: ['09:00'], proxima: '02 fev 2027, 09:00', aviso: 'Aguardando.', numeros: { rascunhos: 1, publicados: 0, fila: 2, falhas: 0 } }]);
  await acaoProgramacao(local, 'rss', ID, 'ligar'); assert.deepEqual(acoes, []); // already on: the switch is not touched
  await acaoProgramacao(local, 'rss', ID, 'desligar'); assert.deepEqual(acoes, [ID]); assert.equal(ligada, false);
  await assert.rejects(acaoProgramacao(local, 'rss', ID, 'constructor'), /inválida/);
  assert.deepEqual(await melhorHorario(local, ['7']), [{ dia: 'wed', hora: '09:00', motivo: 'Com base em 2 postagens.' }]);
  for (semPlano of [403, 404]) await assert.rejects(lerMarca(local, ''), e => e.status === 403 && /^Seu plano do Planner não inclui/.test(e.message));
  semPlano = 500; await assert.rejects(lerMarca(local, ''), /não respondeu/);
  assert.deepEqual(await uso(local), { usados: 13, restante: 'Ilimitado', creditos: [{ acao: 'Melhor momento', creditos: 2, quando: '2026-12-21T18:54' }], atividades: [{ evento: 'Portal X', descricao: 'Created & saved.', quando: '2026-12-21T18:51' }] });
  const ch = { id: ID, titulo: 'Novo', resumo: 'Resumo', status: 'Abrir', aberto: true, novo: true, quando: '2026-11-03T04:30' };
  assert.deepEqual(await chamados(local), { categorias: { 1: 'Ajuda' }, itens: [ch, { ...ch, titulo: 'Velho', status: 'Resolvido', aberto: false, novo: false }] });
  assert.deepEqual(await lerChamado(local, ID), { id: ID, titulo: 'Título', aberto: true, mensagens: [{ autor: 'Ana', quando: '', texto: 'Linha 1\nLinha 2' }, { autor: 'Suporte', quando: '2026-11-03T01:30', texto: 'Oi <b>\nTchau' }] });
  await criarChamado(local, { categoria: 1, assunto: 'A', detalhes: 'B' }); assert.deepEqual(acoes.at(-1), { cateId: '1', title: 'A', content: 'B' });
  await assert.rejects(criarChamado(local, {}), /assunto é obrigatório/);
  await responderChamado(local, ID, 'a <script>\nb'); assert.deepEqual(acoes.at(-1), { comment: '<p>a &lt;script&gt;</p><p>b</p>' });
  await assert.rejects(responderChamado(local, ID, ' '), /Escreva/); await assert.rejects(lerChamado(local, '../x'), /inválido/);
  const pl = lerPlanilha('\uFEFFLegenda;data;hora;arquivo;link\r\n"Oi; ""a""\nb";30/12/2099;9:00;capa 1.png;https://x.com\r\nSem data;;;;\r\nRuim;31/02/2099 10:00;;;\r\nVelha;2020-01-01 10:00;;;\r\n;30/12/2099;09:00;;\r\n;;;;\r\n');
  assert.deepEqual(pl.map(l => [l.n, l.legenda, l.quando, l.arquivo, l.erro.slice(0, 8)]), [[2, 'Oi; "a"\nb\n\nhttps://x.com', '2099-12-30T09:00', 'capa 1.png', ''], [3, 'Sem data', '', '', ''], [4, 'Ruim', '', '', 'Data inv'], [5, 'Velha', '2020-01-01T10:00', '', 'Essa dat'], [6, '', '2099-12-30T09:00', '', 'Falta a ']]);
  assert.equal(lerPlanilha('caption,schedule_time\n"a, b",2099-12-30T09:00')[0].quando, '2099-12-30T09:00');
  assert.throws(() => lerPlanilha('nome;x\na;b'), /coluna "legenda"/); assert.throws(() => lerPlanilha('legenda\n"aberta'), /aspas/);
  const importar = linhas => { composer.schedule_slots = arr([agora()]); return enviarPlanilha(local, { linhas, ids: ['7'] }, () => {}); };
  salvos = []; assert.deepEqual(await importar([pl[1], { ...pl[1], n: 9, arquivo: 'nada.png' }, pl[0]]), { feitos: [3, 2], recusados: [9] });
  assert.deepEqual(salvos.map(x => x.modo), ['draft', 'scheduled']); assert.equal(composer.media_items[0][0].name, 'Capa_1.png'); assert.equal(composer.caption, pl[0].legenda);
  modo = 'limite'; await assert.rejects(importar([2, 3, 4, 5].map(n => ({ n, legenda: 'x', quando: '' }))), /Parei na linha 4.*Limite/); // three refusals in a row
  modo = 'cai'; await assert.rejects(importar([{ n: 2, legenda: 'x', quando: '' }, { n: 3, legenda: 'y', quando: '' }]), /Parei na linha 2.*NÃO repita/);
  modo = 'ok'; composer.media_items = arr([]);
  composer.schedule_slots = arr([agora()]);
  const n = salvos.length;
  await assert.rejects(mandar({ quando: '2020-01-01T10:00' }), /data futura/);
  await assert.rejects(mandar({ ids: ['9'] }), /Conta não encontrada/);
  await assert.rejects(mandar({ arquivo: '../x' }), /não é da peça/);
  peca('story', ['1.png']); await assert.rejects(mandar({ ids: ['8'] }), /Story só sai/);
  composer.schedule_slots = arr(['2030-01-01T00:00']); await assert.rejects(mandar(), /relógio/);
  assert.equal(salvos.length, n);
  assert.equal((await pedir('/portal/publishing', { 'x-fabrica': '1', origin: 'https://mal.com' })).status, 403);
  console.log('✓ conexão com o Planner');
} finally { ponte.close(); ponte.closeAllConnections(); falso.close(); falso.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); }
process.exit(0);
