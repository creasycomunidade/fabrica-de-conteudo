// Ponte local com o Planner. As telas do Estúdio são próprias; daqui saem só a página de login, o painel completo e os pedidos
// de motor/planner.mjs. O navegador não mantém o login de um site aberto dentro de outro, então esta porta (só neste computador)
// repassa o tráfego e o Planner aparece como parte de localhost.
// Login, permissões e limites do plano continuam sendo do Planner. A sessão fica só na memória, para o comando motor/planner.mjs.
import http from 'node:http';
import https from 'node:https';

const PRE = 'planner_';
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pagina = (t, p, link) => `<!doctype html><meta charset="utf-8"><body style="font:16px/1.5 system-ui;display:grid;place-items:center;height:90vh;margin:0;background:#141414;color:#f5f5f5;text-align:center"><div style="max-width:420px;padding:20px"><h2>${t}</h2><p>${p}</p><a href="${link}" target="_blank" rel="noopener" style="color:#ff7a00">Abrir o Planner no navegador</a></div>`;

const planner = cookie => (cookie || '').split(/;\s*/).filter(c => c.startsWith(PRE) || c.startsWith('XSRF-TOKEN=')).map(c => c.startsWith(PRE) ? c.slice(PRE.length) : c);
const par = c => [c.slice(0, c.indexOf('=')), c];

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
const V={};addEventListener('error',e=>{const t=e.target,n=m(t.src||'');if(!n)return;e.stopImmediatePropagation();if(t.tagName==='VIDEO')(V[n]??=f(n).then(r=>r.blob()).then(URL.createObjectURL)).then(b=>t.src=b,()=>delete V[n]);else t.src=n},true)})();
if(parent!==self)document.addEventListener('livewire:navigated',()=>parent.postMessage({tipo:'planner-pagina',caminho:location.pathname},'http://'+location.hostname+':${+portaEstudio}'))</script>`;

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
    const ck = planner(h.cookie);
    // Only motor/planner.mjs sends X-Fabrica (other websites cannot: it would need a CORS permission this server never gives).
    const comando = !!h['x-fabrica']; delete h['x-fabrica'];
    // Pages only: the other requests may carry cookies older than the ones already renewed here.
    if (!comando && ck.length && ['document', 'iframe'].includes(h['sec-fetch-dest'])) { sessao.clear(); for (const c of ck) sessao.set(...par(c)); }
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
  // Cookies are shared by localhost ports: after a restart the login comes back with the first page the Estúdio asks for.
  srv.lembrar = cookie => { if (!sessao.size) for (const c of planner(cookie)) sessao.set(...par(c)); };
  return srv;
}
