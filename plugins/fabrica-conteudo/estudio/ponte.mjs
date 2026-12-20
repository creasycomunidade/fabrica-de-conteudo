// Ponte local: mostra o Planner dentro do Estúdio. O navegador não mantém o login de um site aberto dentro de outro,
// então esta porta (só neste computador) repassa o tráfego e o Planner aparece como parte de localhost.
// Login, permissões e limites do plano continuam sendo do Planner. A sessão fica só na memória, para o comando motor/planner.mjs.
import http from 'node:http';
import https from 'node:https';

const PRE = 'planner_';
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pagina = (t, p, link) => `<!doctype html><meta charset="utf-8"><body style="font:16px/1.5 system-ui;display:grid;place-items:center;height:90vh;margin:0;background:#141414;color:#f5f5f5;text-align:center"><div style="max-width:420px;padding:20px"><h2>${t}</h2><p>${p}</p><a href="${link}" target="_blank" rel="noopener" style="color:#ff7a00">Abrir o Planner no navegador</a></div>`;

// Runs inside the Planner page (injected as text, so it cannot use anything from this file). Fills the post composer with a
// piece sent by the Estúdio, through the composer's own upload and login. It never saves, schedules or publishes.
function receberPeca(portaEstudio) {
  if (parent === self) return;
  const E = `http://${location.hostname}:${portaEstudio}`;
  const diz = (tipo, texto) => parent.postMessage({ tipo, texto }, E);
  const ate = async f => { for (let i = 0; i < 150; i++) { const r = f(); if (r) return r; await new Promise(ok => setTimeout(ok, 100)); } throw new Error('A tela de criar posts do Planner mudou ou não abriu.'); };
  const preencher = async ({ arquivos, legenda }) => {
    const cal = await ate(() => window.Livewire?.all().find(c => c.name.endsWith('publishing-calendar')));
    await cal.$wire.openComposer();
    const m = Alpine.$data(await ate(() => document.querySelector('[x-data*="uploadSelectedFiles"]')));
    if (!m.uploadEndpoint || !m.syncValue) throw new Error('A tela de criar posts do Planner mudou.');
    const itens = [];
    // One at a time: keeps the carousel order and stays under the server's size limit per request.
    for (const a of arquivos) {
      diz('fabrica-andamento', `Enviando ${itens.length + 1} de ${arquivos.length}…`);
      const f = new FormData(); f.append('files[]', a); f.append('type', m.type);
      const r = await fetch(m.uploadEndpoint, { method: 'POST', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-TOKEN': m.csrf }, body: f });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.data?.length) throw new Error(j.message || `O Planner não aceitou ${a.name} (${r.status}).`);
      itens.push(...j.data);
    }
    m.files = [...itens, ...m.files]; m.selected = itens; m.syncValue();
    await cal.$wire.set('composer.caption', legenda);
    if (cal.canonical.composer.media_items.length !== itens.length) throw new Error('As mídias subiram para Arquivos, mas não entraram no post. Escolha-as na biblioteca.');
  };
  addEventListener('message', e => {
    if (e.origin !== E || e.source !== parent || e.data?.tipo !== 'fabrica-peca') return;
    preencher(e.data).then(() => diz('fabrica-ok'), x => diz('fabrica-erro', x.message));
  });
  document.addEventListener('livewire:navigated', () => diz('fabrica-pagina', location.pathname));
}

export function criarPonte(alvo, portaEstudio) {
  const A = new URL(alvo);
  const cliente = A.protocol === 'https:' ? https : http;
  const agent = new cliente.Agent({ keepAlive: true });
  // Only places the browser follows are rewritten. Visible text (API address, referral link) and Livewire's signed data stay intact.
  const seguido = new RegExp(`((?:href|action|poster|data-update-uri)=\\\\*["']|src=\\\\*["'](?<!<video[^>]*)|"redirect[A-Za-z]*":\\\\*"|location(?:\\.href)?\\s*=\\s*\\\\*["'])${A.protocol}((?:\\\\*/){2})${esc(A.host)}(?![\\w.:-])`, 'g');
  // Private thumbnails point to the real site, where there is no login here: reload them through the bridge, only on screen,
  // because these addresses are also saved in the posts. Videos are read whole: a paused stream holds its connection, and with
  // the browser's limit of 6 per address the Planner would freeze.
  // shortcut: each previewed video stays in memory until the page changes, stream by parts if the Planner ever accepts Range there.
  const script = local => `<script>(()=>{const A=${JSON.stringify(A.origin)},L=${JSON.stringify(local)},m=u=>{const s=String(u&&u.url||u);return s===A||s.startsWith(A+'/')?L+s.slice(A.length):null};
const f=window.fetch;window.fetch=(u,o)=>{const n=m(u);return f(n?(u instanceof Request?new Request(n,u):n):u,o)};
const x=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(a,u,...r){return x.call(this,a,m(u)||u,...r)};
const w=window.open;window.open=(u,...r)=>w.call(window,u&&m(u)||u,...r);
const V={};addEventListener('error',e=>{const t=e.target,n=m(t.src||'');if(!n)return;e.stopImmediatePropagation();if(t.tagName==='VIDEO')(V[n]??=f(n).then(r=>r.blob()).then(URL.createObjectURL)).then(b=>t.src=b,()=>delete V[n]);else t.src=n},true)})();(${receberPeca})(${+portaEstudio})</script>`;

  const sessao = new Map(); // Planner cookies of the last page the user opened; never written to disk nor returned
  const srv = http.createServer((req, res) => {
    const porta = srv.address().port;
    const host = req.headers.host;
    const local = `http://${host}`;
    // Same protection as the Estúdio: no DNS rebinding and no actions fired by other websites.
    if (![`localhost:${porta}`, `127.0.0.1:${porta}`].includes(host) || (req.headers.origin && req.headers.origin !== local)) { res.writeHead(403); return res.end('origem não permitida'); }
    const h = { ...req.headers, host: A.host, 'accept-encoding': 'identity' };
    if (h.origin) h.origin = A.origin;
    if (h.referer) h.referer = h.referer.startsWith(local + '/') ? A.origin + h.referer.slice(local.length) : A.origin + '/';
    // Cookies on localhost are shared by every local program: forward only the Planner's own.
    const ck = (h.cookie || '').split(/;\s*/).filter(c => c.startsWith(PRE) || c.startsWith('XSRF-TOKEN=')).map(c => c.startsWith(PRE) ? c.slice(PRE.length) : c);
    // Only motor/planner.mjs sends X-Fabrica (other websites cannot: it would need a CORS permission this server never gives).
    const comando = !!h['x-fabrica']; delete h['x-fabrica'];
    const par = c => [c.slice(0, c.indexOf('=')), c];
    if (!comando && ck.length) { sessao.clear(); for (const c of ck) sessao.set(...par(c)); }
    const enviar = comando ? [...sessao.values()] : ck;
    if (enviar.length) h.cookie = enviar.join('; '); else delete h.cookie;
    delete h.connection;

    const erro = () => { if (res.headersSent) return res.destroy(); res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(pagina('O Planner não respondeu', 'Confira a internet e recarregue esta tela.', A.origin)); };
    const up = cliente.request({ protocol: A.protocol, hostname: A.hostname, port: A.port, path: req.url, method: req.method, headers: h, agent }, r => {
      const o = { ...r.headers };
      for (const k of ['connection', 'transfer-encoding', 'strict-transport-security', 'alt-svc']) delete o[k];
      if (comando) { for (const c of o['set-cookie'] || []) /max-age=0/i.test(c) ? sessao.delete(par(c)[0]) : sessao.set(...par(c.split(';')[0])); delete o['set-cookie']; }
      if (o['set-cookie']) o['set-cookie'] = o['set-cookie'].map(c => (c.startsWith('XSRF-TOKEN=') ? c : PRE + c).replace(/;\s*(secure|domain=[^;]*)(?=;|$)/gi, ''));
      o['content-security-policy'] = [o['content-security-policy'], `frame-ancestors http://localhost:${portaEstudio} http://127.0.0.1:${portaEstudio}`].filter(Boolean);
      if (o.location) {
        const d = new URL(o.location, A.origin + req.url);
        if (d.origin === A.origin) o.location = local + d.pathname + d.search + d.hash;
        else if (req.headers['sec-fetch-dest'] === 'iframe') { // Facebook, Google etc. refuse to open inside another page
          r.resume(); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          return res.end(pagina('Esta etapa abre fora da Fábrica', 'Conectar redes e pagar o plano exigem o site da rede ou do banco. Faça isso no Planner aberto no navegador e depois volte aqui.', A.origin + '/portal/channels'));
        }
      }
      const tipo = o['content-type'] || '';
      if (!/text\/html|application\/json/.test(tipo) || o['content-encoding'] || req.method === 'HEAD') { res.writeHead(r.statusCode, o); r.on('error', erro); return r.pipe(res); }
      const partes = [];
      r.on('data', d => partes.push(d)); r.on('error', erro);
      r.on('end', () => {
        let t = Buffer.concat(partes).toString('utf8').replace(seguido, (_, a, b) => `${a}http:${b}${host}`);
        if (tipo.includes('html')) t = t.replace(/<head[^>]*>/i, x => x + script(local));
        const b = Buffer.from(t);
        res.writeHead(r.statusCode, { ...o, 'content-length': b.length }); res.end(b);
      });
    });
    up.setTimeout(120000, () => up.destroy(new Error('tempo esgotado')));
    up.on('error', erro);
    res.on('close', () => { if (!res.writableFinished) up.destroy(); });
    req.pipe(up);
  });
  return srv;
}
