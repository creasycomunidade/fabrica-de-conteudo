// Envia peças ao Planner CREASY usando o login feito na tela Planner do Estúdio (sem chave de API).
// O Estúdio precisa estar aberto e com o Planner logado. Depois de agendado, quem publica é o Planner: o computador pode ser desligado.
//
//   node motor/planner.mjs contas [filtro]                                     lista as contas (número, nome, rede)
//   node motor/planner.mjs agendar <pasta-da-peca> <AAAA-MM-DDTHH:MM> <contas> agenda no horário local
//   node motor/planner.mjs rascunho <pasta-da-peca> <contas>                   salva como rascunho no Planner
//        contas: números separados por vírgula, tirados de "contas"
//        --arquivo <nome>  quando a peça tem várias versões de vídeo (sem isso, vai a primeira)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { p, lerJson, salvarJson, mime } from './lib.mjs';

const TELA = 'A tela de criar posts do Planner mudou. Envie pelo botão "Enviar ao Planner" da peça no Estúdio.';
const LOGIN = 'Entre no Planner pela tela Planner do Estúdio e repita o comando.';
const COM_FORMATO = ['instagram', 'instagram_unofficial', 'facebook'];

// Address of the Estúdio's bridge. It adds the login it keeps in memory, so this script never sees it.
async function ponte() {
  const cfg = p('estudio', 'config.json');
  const porta = (fs.existsSync(cfg) && lerJson(cfg).porta) || 3838;
  const r = await fetch(`http://localhost:${porta}/api/planner`).then(x => x.json()).catch(() => null);
  if (!r?.porta) throw new Error(`O Estúdio não está aberto. Abra o Estúdio. ${LOGIN}`);
  return `http://localhost:${r.porta}`;
}

const html = s => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// Livewire stores arrays as [value, {s: "arr"}].
const cru = v => Array.isArray(v) ? (v.length === 2 && v[1]?.s ? cru(v[0]) : v.map(cru)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cru(x)])) : v;

async function abrir(base) {
  const r = await fetch(`${base}/portal/publishing`, { headers: { 'X-Fabrica': '1' }, signal: AbortSignal.timeout(60000) });
  if (new URL(r.url).pathname === '/login') throw new Error(`O Planner pediu login. ${LOGIN}`);
  if (!r.ok) throw new Error(`O Planner não respondeu (${r.status}). Tente de novo.`);
  const t = await r.text();
  let snapshot = [...t.matchAll(/wire:snapshot="([^"]*)"/g)].map(m => html(m[1])).find(s => /publishing-calendar$/.test(JSON.parse(s).memo?.name));
  const token = t.match(/data-csrf="([^"]+)"/)?.[1], rota = t.match(/data-update-uri="([^"]+)"/)?.[1];
  const ops = t.match(/options: JSON\.parse\((?:'|&#0?39;)(\[.*?\])(?:'|&#0?39;)\)/s)?.[1];
  if (!snapshot || !token || !rota || !ops) throw new Error(TELA);
  const contas = JSON.parse(JSON.parse(`"${html(ops).replace(/\\'/g, "'").replace(/"/g, '\\"')}"`)).map(c => ({ id: String(c.key), nome: c.label, rede: c.providerKey }));
  const url = new URL(new URL(rota, base).pathname, base);
  const chamar = async (method, params = [], updates = {}) => {
    const x = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Livewire': '1', 'X-Fabrica': '1' }, body: JSON.stringify({ _token: token, components: [{ snapshot, updates, calls: [{ method, params, metadata: {} }] }] }), signal: AbortSignal.timeout(90000) });
    const j = await x.json().catch(() => null);
    if (!x.ok || !j?.components?.[0]) throw Object.assign(new Error(x.status === 419 ? `A sessão do Planner venceu. ${LOGIN}` : `O Planner recusou o pedido (${x.status}).`), { definitivo: x.status < 500 });
    snapshot = j.components[0].snapshot;
    const s = JSON.parse(snapshot);
    return { composer: cru(s.data.composer), erros: Object.values(s.memo?.errors || {}).flat(), avisos: (j.components[0].effects?.dispatches || []).filter(d => d.name === 'app-toast').map(d => d.params?.[0] || d.params) };
  };
  const subir = async arq => {
    const f = new FormData();
    f.append('files[]', new Blob([fs.readFileSync(arq)], { type: mime(arq) }), path.basename(arq)); f.append('type', 'all');
    const x = await fetch(`${base}/portal/files/picker/media/upload`, { method: 'POST', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-TOKEN': token, 'X-Fabrica': '1' }, body: f });
    const j = await x.json().catch(() => ({}));
    if (!x.ok || !j.data?.length) throw new Error(j.message || `O Planner não aceitou ${path.basename(arq)} (${x.status}).`);
    const { id, idSecure, name, url: u, previewUrl, embedUrl, size, category, mimeType, extension } = j.data[0];
    return { id, idSecure, name, url: u, previewUrl, embedUrl, size, category, mimeType, extension, isImage: mime(arq).startsWith('image/') };
  };
  return { contas, chamar, subir };
}

export const contas = async base => (await abrir(base)).contas;

// `quando` empty = draft.
export async function enviar(base, dir, { quando, ids, arquivo }, log = console.log) {
  const peca = lerJson(path.join(dir, 'peca.json'));
  const videos = peca.arquivos.filter(a => /\.mp4$/i.test(a));
  if (arquivo && !peca.arquivos.includes(arquivo)) throw new Error(`Arquivo não é da peça: ${arquivo}. Opções: ${peca.arquivos.join(', ')}`);
  const arquivos = arquivo ? [arquivo] : videos.length ? videos.slice(0, 1) : peca.arquivos;
  if (!arquivos.length) throw new Error('A peça não tem arquivos.');
  if (quando && !(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(quando) && new Date(quando) > new Date())) throw new Error('Use uma data futura no formato AAAA-MM-DDTHH:MM.');
  const legenda = peca.legenda || '';

  const pl = await abrir(base);
  const escolhidas = ids.map(id => pl.contas.find(c => c.id === id) || (() => { throw new Error(`Conta não encontrada: ${id}. Veja os números com: node motor/planner.mjs contas`); })());
  if (!escolhidas.length) throw new Error('Diga em qual conta enviar.');
  const formato = peca.tipo.startsWith('story') ? 'stories' : /\.mp4$/i.test(arquivos[0]) ? 'reels' : 'feed';
  const sem = escolhidas.filter(c => formato === 'stories' && !COM_FORMATO.includes(c.rede));
  if (sem.length) throw new Error(`Story só sai no Instagram e no Facebook. Tire: ${sem.map(c => `${c.nome} (${c.rede})`).join(', ')}`);

  // The Planner suggests "now" in the account's time zone: if it is far from this computer's clock, the post would go out at the wrong time.
  const sugerido = (await pl.chamar('openComposer')).composer.schedule_slots?.[0];
  if (quando && sugerido && Math.abs(new Date(sugerido) - Date.now()) > 50 * 60000) throw new Error(`O relógio do Planner (${sugerido}) não bate com o deste computador. Ajuste o fuso no perfil do Planner.`);

  const midias = [];
  for (const a of arquivos) { midias.push(await pl.subir(path.join(dir, a))); log(`mídia enviada: ${a}`); }
  const c = (await pl.chamar('$refresh', [], { 'composer.account_ids': ids, 'composer.media_items': midias, 'composer.caption': legenda, ...(quando ? { 'composer.schedule_mode': 'specific_days_times', 'composer.schedule_slots': [quando] } : {}) })).composer;
  if (c.media_items?.length !== midias.length || c.caption !== legenda || String(c.account_ids) !== String(ids) || (quando && String(c.schedule_slots) !== quando)) throw new Error(TELA);
  const redes = [...new Set(escolhidas.map(x => x.rede))].filter(r => COM_FORMATO.includes(r));
  let r;
  try { r = await pl.chamar('saveComposer', [quando ? 'scheduled' : 'draft'], Object.fromEntries(redes.map(x => [`composer.network_options.${x}.post_to`, formato]))); }
  catch (e) { throw e.definitivo ? e : new Error('O Planner não confirmou o envio. NÃO repita antes de conferir a Fila e os Rascunhos, para não duplicar o post.'); }
  const falha = r.erros[0] || r.avisos.find(a => a.type !== 'success')?.message;
  if (falha) throw new Error(`O Planner recusou: ${falha}`);
  if (!r.avisos.length) throw new Error('O Planner não confirmou o envio. Confira a Fila e os Rascunhos antes de repetir.');
  salvarJson(path.join(dir, 'planner.json'), { em: new Date().toISOString(), quando: quando || null, contas: escolhidas, arquivos, formato });
  return { contas: escolhidas, formato, arquivos, mensagem: r.avisos[0].message };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) try {
  const a = process.argv.slice(2), i = a.indexOf('--arquivo');
  const arquivo = i > 0 ? a.splice(i, 2)[1] : undefined;
  const [cmd, ...r] = a;
  if (cmd === 'contas') {
    const f = (r[0] || '').toLowerCase();
    for (const c of await contas(await ponte())) if (`${c.nome} ${c.rede}`.toLowerCase().includes(f)) console.log(`${c.id}\t${c.nome}\t${c.rede}`);
  } else if ((cmd === 'agendar' && r.length === 3) || (cmd === 'rascunho' && r.length === 2)) {
    const quando = cmd === 'agendar' ? r[1] : '';
    const x = await enviar(await ponte(), path.resolve(r[0]), { quando, ids: r.at(-1).split(','), arquivo });
    console.log(`${quando ? `Agendado no Planner para ${quando}` : 'Rascunho salvo no Planner'} (${x.formato}) · ${x.contas.map(c => `${c.nome} (${c.rede})`).join(', ')} · ${x.arquivos.join(', ')}`);
  } else { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(0, 8).join('\n')); process.exitCode = cmd ? 1 : 0; }
} catch (e) { console.error('ERRO:', e.message); process.exitCode = 1; }
