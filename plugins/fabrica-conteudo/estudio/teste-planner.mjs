// Teste da conexão com o Planner contra um Planner simulado (não usa internet nem chaves reais).
//   node estudio/teste-planner.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { criarPonte } from './ponte.mjs';
import { contas, enviar } from '../motor/planner.mjs';

const ouvir = s => new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s.address().port)));
let visto, modo = 'ok', salvos = [];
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
    if (req.url === '/portal/files/picker/media/upload') return json(200, { data: [{ id: 1, name: s.match(/filename="([^"]+)"/)[1] }] });
    if (req.url === '/lw/update') {
      const { _token, components: [c] } = JSON.parse(s); assert.equal(_token, 'tk');
      for (const [k, v] of Object.entries(c.updates)) if (!k.includes('network')) composer[k.slice(9)] = Array.isArray(v) ? arr(v) : v;
      let dispatches = [];
      if (c.calls[0].method === 'saveComposer') {
        if (modo === 'cai') return req.socket.destroy();
        salvos.push({ ...c.updates, modo: c.calls[0].params[0] });
        dispatches = [{ name: 'app-toast', params: [modo === 'limite' ? { type: 'error', message: 'Limite do plano atingido.' } : { type: 'success', message: 'ok' }] }];
      }
      return json(200, { components: [{ snapshot: foto(), effects: { dispatches } }] });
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
  assert(r.s.includes('receberPeca') && r.s.includes(')(3838)</script>'));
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
  const c = await pedir('/portal', { cookie: 'planner_sessao=logado' }); assert(!c.s.includes('logado'));
  assert.deepEqual(await contas(local), [{ id: '7', nome: "D'Água", rede: 'instagram' }, { id: '8', nome: 'Vídeo', rede: 'tiktok' }]);
  assert.equal((await mandar()).formato, 'feed');
  assert.deepEqual(composer.media_items[0].map(m => m.name), ['1.png', '2.png']);
  assert.deepEqual(composer.schedule_slots[0], ['2099-01-02T10:00']);
  composer.schedule_slots = arr([agora()]);
  peca('reel', ['v.mp4', '1.png']); await mandar({ quando: '' });
  assert.deepEqual(salvos, [{ 'composer.network_options.instagram.post_to': 'feed', modo: 'scheduled' }, { 'composer.network_options.instagram.post_to': 'reels', modo: 'draft' }]);
  modo = 'limite'; await assert.rejects(mandar(), /Limite do plano atingido/); composer.schedule_slots = arr([agora()]);
  modo = 'cai'; await assert.rejects(mandar(), /NÃO repita/); composer.schedule_slots = arr([agora()]);
  const n = salvos.length; modo = 'ok';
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
