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

const TELA = 'A tela de criar posts do Planner mudou. Use o painel completo do Planner e avise quem cuida da Fábrica.';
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

// Opens one Livewire component of a Planner page. `chamar` runs a method of it, after setting fields (updates).
async function componente(base, rota, nome) {
  const t = await pagina(base, rota);
  let snapshot = [...t.matchAll(/wire:snapshot="([^"]*)"/g)].map(m => html(m[1])).find(s => JSON.parse(s).memo?.name?.endsWith(nome));
  const token = t.match(/data-csrf="([^"]+)"/)?.[1], uri = t.match(/data-update-uri="([^"]+)"/)?.[1];
  if (!snapshot || !token || !uri) throw new Error(TELA);
  const url = new URL(new URL(uri, base).pathname, base);
  const chamar = async (method, params = [], updates = {}) => {
    const x = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Livewire': '1', 'X-Fabrica': '1' }, body: JSON.stringify({ _token: token, components: [{ snapshot, updates, calls: method ? [{ method, params, metadata: {} }] : [] }] }), signal: AbortSignal.timeout(90000) });
    const j = await x.json().catch(() => null);
    if (!x.ok || !j?.components?.[0]) throw Object.assign(new Error(x.status === 419 ? `A sessão do Planner venceu. ${LOGIN}` : `O Planner recusou o pedido (${x.status}).`), { definitivo: x.status < 500 });
    snapshot = j.components[0].snapshot;
    const s = JSON.parse(snapshot);
    return { html: j.components[0].effects?.html || '', foi: !!j.components[0].effects?.redirect, data: cru(s.data), erros: Object.values(s.memo?.errors || {}).flat(), avisos: (j.components[0].effects?.dispatches || []).filter(d => d.name === 'app-toast').map(d => d.params?.[0] || d.params) };
  };
  return { t, token, chamar };
}
// Throws the Planner's own refusal message; otherwise returns its confirmation.
const conferir = r => {
  const falha = r.erros[0] || r.avisos.find(a => a.type !== 'success')?.message;
  if (falha) throw Object.assign(new Error(`O Planner recusou: ${falha}`), { status: 400 });
  return { mensagem: r.avisos[0]?.message || 'Pronto.' };
};

async function abrir(base) {
  const c = await componente(base, '/portal/publishing', 'publishing-calendar');
  const ops = c.t.match(/options: JSON\.parse\((?:'|&#0?39;)(\[.*?\])(?:'|&#0?39;)\)/s)?.[1];
  if (!ops) throw new Error(TELA);
  const contas = JSON.parse(JSON.parse(`"${html(ops).replace(/\\'/g, "'").replace(/"/g, '\\"')}"`)).map(c => ({ id: String(c.key), nome: c.label, rede: c.providerKey }));
  const chamar = async (...a) => { const r = await c.chamar(...a); return { ...r, composer: r.data.composer }; };
  return { contas, chamar, subir: arq => subirArquivo(base, path.basename(arq), fs.readFileSync(arq), c.token) };
}

async function subirArquivo(base, nome, bytes, token) {
  token ||= (await pagina(base, '/portal/files')).match(/data-csrf="([^"]+)"/)?.[1];
  const f = new FormData();
  f.append('files[]', new Blob([bytes], { type: mime(nome) }), nome); f.append('type', 'all');
  const x = await fetch(`${base}/portal/files/picker/media/upload`, { method: 'POST', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-TOKEN': token, 'X-Fabrica': '1' }, body: f });
  const j = await x.json().catch(() => ({}));
  if (!x.ok || !j.data?.length) throw Object.assign(new Error(j.message || `O Planner não aceitou ${nome} (${x.status}).`), { status: 400 });
  return itemMidia(j.data[0]);
}
// A library file in the form the composer takes.
const itemMidia = ({ id, idSecure, name, url, previewUrl, embedUrl, size, category, mimeType, extension }) => ({ id, idSecure, name, url, previewUrl, embedUrl, size, category, mimeType, extension, isImage: mime(name).startsWith('image/') });

export const contas = async base => (await abrir(base)).contas;

// Saves the open composer and only returns when the Planner confirms.
async function gravar(pl, modo, updates) {
  let r;
  try { r = await pl.chamar('saveComposer', [modo === 'rascunho' ? 'draft' : 'scheduled'], updates); }
  catch (e) { throw e.definitivo ? e : new Error('O Planner não confirmou o envio. NÃO repita antes de conferir a Fila e os Rascunhos, para não duplicar o post.'); }
  conferir(r);
  if (!r.avisos.length) throw new Error('O Planner não confirmou o envio. Confira a Fila e os Rascunhos antes de repetir.');
  return r.avisos[0].message;
}
const conferirData = (modo, quando) => { if (modo === 'agendar' && !(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(quando || '') && new Date(quando) > new Date())) throw new Error('Use uma data futura no formato AAAA-MM-DDTHH:MM.'); };
// Campaign and labels of a post; left as they are when not given.
const grupos = (campanha, rotulos) => ({ ...(campanha === undefined ? {} : { 'composer.campaign_id': campanha ? +campanha : null }), ...(Array.isArray(rotulos) ? { 'composer.label_ids': rotulos.map(Number) } : {}) });
const horario = (modo, quando) => modo === 'agendar' ? { 'composer.schedule_mode': 'specific_days_times', 'composer.schedule_slots': [quando] } : { 'composer.schedule_mode': 'immediately' };

// The Planner suggests "now" in the account's time zone: if it is far from this computer's clock, the post would go out at the wrong time.
const conferirRelogio = sugerido => { if (sugerido && Math.abs(new Date(sugerido) - Date.now()) > 50 * 60000) throw new Error(`O relógio do Planner (${sugerido}) não bate com o deste computador. Ajuste o fuso no perfil do Planner.`); };
// Fills the open composer and checks that the Planner kept everything.
async function compor(pl, { ids, midias, legenda, modo, quando, campanha, rotulos }, extra = {}) {
  const c = (await pl.chamar('$refresh', [], { 'composer.account_ids': ids, 'composer.media_items': midias, 'composer.caption': legenda, ...horario(modo, quando), ...grupos(campanha, rotulos), ...extra })).composer;
  if (c.media_items?.length !== midias.length || c.caption !== legenda || String(c.account_ids) !== String(ids) || (modo === 'agendar' && String(c.schedule_slots) !== quando)) throw new Error(TELA);
}
const formatoRede = (contas, formato) => Object.fromEntries(contas.filter(c => COM_FORMATO.includes(c.rede)).map(c => [`composer.network_options.${c.rede}.post_to`, formato]));
const acharContas = (pl, ids) => ids.map(id => pl.contas.find(c => c.id === id) || (() => { throw new Error(`Conta não encontrada: ${id}. Veja os números com: node motor/planner.mjs contas`); })());

// ---------- leitura das telas do Planner ----------
const texto = s => html(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const ps = s => [...s.matchAll(/<p\b[^>]*>(.*?)<\/p>/gs)].map(m => texto(m[1]));
const REDES = { 'square-facebook': 'facebook', facebook: 'facebook', 'x-twitter': 'x', instagram: 'instagram', linkedin: 'linkedin', tiktok: 'tiktok' };
const rede = s => { const c = s.match(/fa-brands fa-([a-z-]+)/)?.[1]; return REDES[c] || c || ''; };
const midia = s => s.match(/\/portal\/files\/([A-Za-z0-9]{32})\/preview/)?.[1] || null;
// The Planner refuses a page the plan does not include with the X-Plan-Upgrade header; older versions only answer 404.
// A 404 on one item (32-character id) is a real "not found".
const semPlano = (r, rota) => { if (r.headers.has('X-Plan-Upgrade') || r.status === 404 && !/\/\w{32}(\/|$)/.test(rota)) throw erro('Seu plano do Planner não inclui este recurso. Para usar, mude para um plano que tenha ele.', 403); };
async function pagina(base, rota) {
  const r = await fetch(base + rota, { headers: { 'X-Fabrica': '1' }, signal: AbortSignal.timeout(60000) });
  if (new URL(r.url).pathname === '/login') throw Object.assign(new Error(`O Planner pediu login. ${LOGIN}`), { status: 401 });
  semPlano(r, rota);
  if (!r.ok) throw new Error(`O Planner não respondeu (${r.status}). Tente de novo.`);
  return r.text();
}
// Reads every page of a list; `ler` returns the items of one page.
async function paginas(base, rota, ler) {
  const tudo = new Map();
  for (let n = 1; n <= 50; n++) {
    const antes = tudo.size;
    for (const i of ler(await pagina(base, `${rota}?page=${n}`))) tudo.set(i.id, i);
    if (tudo.size === antes) break;
  }
  return [...tudo.values()];
}

export async function agenda(base, mes) {
  if (!/^\d{4}-\d{2}$/.test(mes || '')) throw new Error('Mês inválido.');
  const { html: t } = await (await abrir(base)).chamar('$refresh', [], { calendarView: 'month', focusDate: `${mes}-01` });
  if (!t) throw new Error(TELA);
  return t.split(/(?=data-drag-payload=["'])/).slice(1).map(s => {
    const d = JSON.parse(html(s.match(/^data-drag-payload=(["'])(.*?)\1/s)[2]));
    const [, conta = ''] = html(s.match(/title="([^"]*\|[^"]*)"/)?.[1] || '').split(' | ');
    const status = ['Published', 'Processing', 'Failed', 'Pending'].find(x => new RegExp(`>\\s*${x}\\s*<`).test(s)) || '';
    return { id: d.post_id, titulo: d.title, data: d.date, hora: d.time, editavel: d.can_edit, conta, rede: rede(s), status, midia: midia(s) };
  });
}

export const fila = base => paginas(base, '/portal/publishing/queue', t => t.split(/<tr\b/).filter(l => l.includes('deleteQueueItem(')).map(l => {
  const [, , canal, post, data, st] = l.split(/<td\b/);
  const [conta] = ps(canal), [titulo] = ps(post), tag = texto(`<${st.match(/<span\b.*?<\/span>/s)?.[0].slice(1) || ''}`);
  return { id: l.match(/deleteQueueItem\((?:'|&#0?39;)(\w+)/)[1], conta, rede: rede(canal), titulo, quando: texto(`<${data}`).match(/\d\d\/\d\d\/\d{4} \d\d:\d\d/)?.[0] || '', status: tag, motivo: ps(st).join(' ') };
}));

export const rascunhos = base => paginas(base, '/portal/publishing/drafts', t => {
  const partes = t.split(/deleteDraft\((?:'|&#0?39;)(\w+)(?:'|&#0?39;)\)/), r = [];
  for (let i = 0; i + 1 < partes.length; i += 2) {
    const c = partes[i].slice(partes[i].lastIndexOf('fa-brands')), [conta, , , quando, titulo] = ps(c);
    r.push({ id: partes[i + 1], conta, rede: rede(c), titulo, quando, midia: midia(c) });
  }
  return r;
});

const idPost = id => { if (!/^\w{32}$/.test(id || '')) throw new Error('Post inválido.'); return id; };
async function abrirPost(base, id) {
  const pl = await abrir(base), { composer: c } = await pl.chamar('editPost', [idPost(id)]);
  if (c.editing_post_id !== id) throw new Error('Este post não pode mais ser editado.');
  return { pl, c };
}
export async function lerPost(base, id) {
  const { pl, c } = await abrirPost(base, id);
  return { id, legenda: c.caption || '', quando: c.schedule_slots?.[0] || '', campanha: c.campaign_id ? String(c.campaign_id) : '', rotulos: (c.label_ids || []).map(String), contas: pl.contas.filter(x => c.account_ids.includes(x.id)), midias: (c.media_items || []).map(m => ({ id: m.idSecure, nome: m.name, imagem: !!m.isImage })) };
}
export async function salvarPost(base, id, { legenda, quando, modo, campanha, rotulos }) {
  if (!['rascunho', 'agendar', 'agora'].includes(modo)) throw new Error('Escolha o que fazer com o post.');
  conferirData(modo, quando);
  const { pl } = await abrirPost(base, id);
  return { mensagem: await gravar(pl, modo, { 'composer.caption': String(legenda ?? ''), ...horario(modo, quando), ...grupos(campanha, rotulos) }) };
}
export const excluirPost = async (base, id) => conferir(await (await abrir(base)).chamar('deletePost', [idPost(id)]));
// ---------- painel ----------
export async function painel(base) {
  const t = texto((await pagina(base, '/portal/dashboard')).replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ''));
  const n = re => { const m = t.match(re); return m ? +m[1] : null; };
  const mes = t.match(/Publicado (\d+) .*?Agendado (\d+) .*?Rascunhos (\d+) .*?Falha (\d+)/);
  const plano = t.match(/([A-Z][\w ]{0,40}?) Expira em: ([\d-]+)/);
  return {
    atrasados: n(/Postagens atrasadas (\d+)/), falhas: n(/Postagens com falha (\d+)/), rascunhos: n(/Rascunhos para continuar (\d+)/),
    mes: mes && { publicados: +mes[1], agendados: +mes[2], rascunhos: +mes[3], falhas: +mes[4] },
    plano: plano && { nome: plano[1], expira: plano[2] }, creditos: t.match(/Créditos disponíveis (\S+)/)?.[1] || null,
  };
}

// ---------- campanhas e rótulos ----------
// "Dec 21, 2026 to Dec 31, 2026" -> "21/12/2026 a 31/12/2026"
const dataPt = s => s.replace(/[A-Z][a-z]{2} \d{1,2}, \d{4}/g, d => new Date(`${d} 12:00`).toLocaleDateString('pt-BR')).replace(' to ', ' a ');
const GRUPOS = { campanhas: ['/portal/publishing/campaigns', 'publishing-campaigns'], rotulos: ['/portal/publishing/labels', 'publishing-labels'] };
const STATUS = { Active: 'active', Draft: 'draft', Completed: 'completed', Archived: 'archived' };
const grupo = async (base, tipo) => { if (!GRUPOS[tipo]) throw Object.assign(new Error('Tipo inválido.'), { status: 404 }); return componente(base, ...GRUPOS[tipo]); };
// shortcut: reads only the first page of the list, upgrade when someone has more campaigns than the Planner shows at once
export async function listarGrupos(base, tipo) {
  const { t } = await grupo(base, tipo), r = [];
  let de = 0;
  for (const m of t.matchAll(/wire:click="edit\((\d+)\)"/g)) {
    const linha = t.slice(de, m.index); de = m.index + m[0].length;
    if (r.some(x => x.id === m[1])) continue;
    const row = linha.slice(linha.lastIndexOf('background-color: #')), p = ps(row), k = p.indexOf('Status');
    r.push({ id: m[1], cor: row.match(/#[0-9a-fA-F]{6}/)?.[0] || '', nome: p[0], descricao: k > 1 && !/^Ainda não há/.test(p[1]) ? p[1] : '', status: STATUS[p[k + 1]] || p[k + 1] || '', periodo: dataPt(p[k + 3] || '') });
  }
  return r;
}
const CAMPOS_GRUPO = ['name', 'status', 'color', 'description', 'notes', 'starts_on', 'ends_on'];
async function editarGrupo(c, id) { const r = await c.chamar('edit', [+id]); if (String(r.data.editingId) !== String(id)) throw Object.assign(new Error('Não encontrei este item no Planner.'), { status: 404 }); return r.data.form; }
export const lerGrupo = async (base, tipo, id) => ({ id, ...(await editarGrupo(await grupo(base, tipo), id)) });
export async function salvarGrupo(base, tipo, id, campos) {
  const c = await grupo(base, tipo);
  const form = id ? await editarGrupo(c, id) : (await c.chamar('createNew')).data.form;
  const updates = Object.fromEntries(CAMPOS_GRUPO.filter(k => k in form && k in campos).map(k => [`form.${k}`, String(campos[k] ?? '')]));
  return conferir(await c.chamar('save', [], updates));
}
export const excluirGrupo = async (base, tipo, id) => { const c = await grupo(base, tipo); await editarGrupo(c, id); return conferir(await c.chamar('delete', [+id])); };

// ---------- legendas salvas ----------
export const legendas = base => paginas(base, '/portal/captions', t => t.split(/wire:key="caption-card-(?=\d)/).slice(1).map(a => ({
  id: a.match(/^\d+/)[0], nome: texto(a.match(/<h2\b[^>]*>(.*?)<\/h2>/s)?.[1] || ''), texto: ps(a)[0] || '',
  status: a.match(/data-status="(\w+)"/)?.[1] || '', ia: !/>\s*(<i\b[^>]*><\/i>)?\s*Manual\s*</.test(a.slice(0, 600)),
})));
const legenda = base => componente(base, '/portal/captions', 'caption-workspace');
async function editarLegenda(c, id) { const r = await c.chamar('editCaption', [+id]); if (String(r.data.editingId) !== String(id)) throw Object.assign(new Error('Não encontrei esta legenda no Planner.'), { status: 404 }); return r.data; }
export async function lerLegenda(base, id) { const d = await editarLegenda(await legenda(base), id); return { id, nome: d.name, texto: d.content, tags: d.tags, notas: d.notes, status: d.captionStatus }; }
export async function salvarLegenda(base, id, { nome, texto: t, tags, notas, status }) {
  const c = await legenda(base);
  if (id) await editarLegenda(c, id); else await c.chamar('openCreateEditor');
  return conferir(await c.chamar('save', [], { name: String(nome ?? ''), content: String(t ?? ''), tags: String(tags ?? ''), notes: String(notas ?? ''), captionStatus: status || 'active' }));
}
export const excluirLegenda = async (base, id) => { const c = await legenda(base); await editarLegenda(c, id); return conferir(await c.chamar('deleteCaption', [+id])); };

// ---------- arquivos ----------
async function biblioteca(base, pagina, busca) {
  const q = new URLSearchParams({ page: String(+pagina || 1), ...(busca ? { q: busca } : {}) });
  const r = await fetch(`${base}/portal/files/picker/media?${q}`, { headers: { 'X-Fabrica': '1', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } });
  const j = await r.json().catch(() => null);
  if (r.status === 401 || new URL(r.url).pathname === '/login') throw Object.assign(new Error(`O Planner pediu login. ${LOGIN}`), { status: 401 });
  semPlano(r, '/portal/files');
  if (!r.ok || !Array.isArray(j?.data)) throw new Error(TELA);
  return j;
}
export async function arquivos(base, pagina = 1, busca = '') {
  const j = await biblioteca(base, pagina, busca);
  return { itens: j.data.map(a => ({ id: a.idSecure, nome: a.name, tamanho: a.size, tipo: a.category, data: a.updatedLabel, imagem: !!a.isImage })), mais: !!j.has_more };
}
export const enviarArquivo = async (base, nome, bytes) => { const a = await subirArquivo(base, nome, bytes); return { id: a.idSecure, nome: a.name }; };
export async function excluirArquivo(base, id) {
  if (!/^\w{32}$/.test(id || '')) throw Object.assign(new Error('Arquivo inválido.'), { status: 400 });
  return conferir(await (await componente(base, '/portal/files', 'portal-index')).chamar('deleteItemsByIds', [[id]]));
}

// ---------- marca d'água (uma por conta, ou "todas as contas" com conta vazia) ----------
const CAMPOS_MARCA = { tipo: 'type', texto: 'text', cor: 'textColor', posicao: 'position', opacidade: 'opacityPercent', tamanho: 'scalePercent', imagem: 'fileId' };
async function marcaDe(base, conta) {
  if (!/^\d*$/.test(conta ?? '')) throw Object.assign(new Error('Conta inválida.'), { status: 400 });
  const c = await componente(base, '/portal/watermark', 'watermark-workspace');
  return { c, d: (await c.chamar('selectAccount', [String(conta ?? '')])).data };
}
export async function lerMarca(base, conta) {
  const { d } = await marcaDe(base, conta);
  return { existe: d.editingId != null, ...Object.fromEntries(Object.entries(CAMPOS_MARCA).map(([k, v]) => [k, d[v]])), previa: d.filePreviewUrl ? midia(d.filePreviewUrl) : null };
}
export async function salvarMarca(base, conta, campos) {
  const { c } = await marcaDe(base, conta);
  return conferir(await c.chamar('save', [], Object.fromEntries(Object.entries(CAMPOS_MARCA).filter(([k]) => k in campos).map(([k, v]) => [v, ['opacidade', 'tamanho'].includes(k) ? +campos[k] : String(campos[k] ?? '')]))));
}
export async function excluirMarca(base, conta) {
  const { c, d } = await marcaDe(base, conta);
  if (d.editingId == null) return { mensagem: 'Não havia marca d\'água.' };
  return conferir(await c.chamar('deleteWatermark')); // not on the Planner's screen, but its component accepts it
}

// ---------- programações que o servidor do Planner roda sozinho: feed RSS e IA ----------
const COMUNS = { contas: 'account_ids', rotulos: 'label_ids', campanha: 'campaign_id', dias: 'weekdays', entrega: 'delivery_mode' };
const PROG = {
  rss: { rota: '/portal/rss-schedules', nome: 'rss-schedule', chave: /^\w{32}$/, excluir: 'deleteSchedule', ligar: 'toggleSchedule', desligar: 'toggleSchedule', rodar: 'runSchedule',
    campos: { ...COMUNS, nome: 'name', url: 'feed_url', horas: 'time_posts', inicio: 'start_date', fim: 'end_date', ativo: 'status', resumo: 'accept_caption', semLink: 'deny_link', incluir: 'include_keywords', ignorar: 'ignore_keywords' } },
  ia: { rota: '/portal/ai-publishing', nome: 'ai-publishing', chave: /^\d+$/, excluir: 'deleteRun', ligar: 'startRun', desligar: 'stopRun', rodar: 'runNow',
    campos: { ...COMUNS, nome: 'runName', horas: 'time_slots', inicio: 'start_at', fim: 'end_at', ativo: 'enabled', instrucoes: 'selectedPromptIds', imagem: 'include_media', tom: 'tone', idioma: 'language', hashtags: 'include_hashtags', cta: 'include_cta', emoji: 'allow_emoji', porVez: 'run_budget', porMes: 'monthly_budget' } },
};
const erro = (m, status = 400) => Object.assign(new Error(m), { status });
const prog = tipo => PROG[tipo] || (() => { throw erro('Tipo inválido.', 404); })();
const chave = (p, id) => { if (!p.chave.test(id || '')) throw erro('Programação inválida.'); return p === PROG.ia ? +id : id; };
const DIAS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], MESES = { Feb: 'fev', Apr: 'abr', May: 'mai', Aug: 'ago', Sep: 'set', Oct: 'out', Dec: 'dez' };
const mesPt = s => s.replace(/\b(Feb|Apr|May|Aug|Sep|Oct|Dec)\b/g, m => MESES[m]);
const lerProgramacoes = t => t.split(/wire:key="(?:rss-row|ai-run)-\d+"/).slice(1).map(a => {
  const trecho = (de, ate) => { const i = a.indexOf(de); return i < 0 ? '' : a.slice(a.indexOf('>', i) + 1, a.indexOf(ate, i)); };
  const status = texto(trecho('schedule-feed-status', 'schedule-feed-body') + '>').replace(/>$/, '').trim(), [rascunhos, publicados, fila, falhas] = [...trecho('schedule-outcomes', '</div>').matchAll(/<strong>(\d+)/g)].map(m => +m[1]);
  return {
    id: a.match(/\/(\w+)\/edit"/)[1], nome: texto(a.match(/<h2\b[^>]*>(.*?)<\/h2>/s)[1]), fonte: ps(a)[0] || '', entrega: texto(trecho('schedule-mode', '</span>')), status, amostra: a.includes('fa-flask'),
    ativo: a.includes('stopRun(') || (a.includes('toggleSchedule(') && !/paus|expir/i.test(status)),
    dias: [...trecho('schedule-weekdays', '</div>').matchAll(/<span class="([^"]*)"/g)].flatMap((m, i) => m[1].includes('is-selected') ? DIAS[i] : []), horas: trecho('schedule-time-slots', '</div>').match(/\d\d:\d\d/g) || [],
    proxima: mesPt(texto(a.slice(a.indexOf('schedule-next-run')).match(/<strong>(.*?)<\/strong>/s)?.[1] || '')), aviso: texto(trecho('schedule-feed-notice', '</div>')), numeros: { rascunhos, publicados, fila, falhas },
  };
});
export const programacoes = async (base, tipo) => paginas(base, prog(tipo).rota, lerProgramacoes);
const formProg = (base, p, id) => componente(base, `${p.rota}/${id ? `${chave(p, id)}/edit` : 'create'}`, `${p.nome}-form`);
const lerInstrucoes = t => [...t.matchAll(/wire:key="prompt-(\d+)".*?<span>(.*?)<\/span>/gs)].map(m => ({ id: m[1], texto: texto(m[2]) }));
const opcoesDe = (t, campo) => Object.fromEntries([...(t.match(new RegExp(`<select\\b[^>]*wire:model[^=]*="${campo}"[^>]*>(.*?)</select>`, 's'))?.[1] || '').matchAll(/value="([^"]+)"[^>]*>([^<]*)/g)].map(m => [m[1], texto(m[2])]));
export async function lerProgramacao(base, tipo, id) {
  const p = prog(tipo), c = await formProg(base, p, id), d = (await c.chamar('$refresh')).data;
  const r = { id: id || null, ...Object.fromEntries(Object.entries(p.campos).map(([k, v]) => [k, d[v]])) };
  for (const k of ['contas', 'rotulos', 'instrucoes']) if (r[k]) r[k] = r[k].map(String);
  return { ...r, campanha: String(r.campanha || ''), dias: r.dias.map(x => x.toLowerCase()), ...(tipo === 'ia' ? { biblioteca: lerInstrucoes(c.t), tons: opcoesDe(c.t, 'tone'), idiomas: opcoesDe(c.t, 'language') } : {}) };
}
export async function salvarProgramacao(base, tipo, id, campos) {
  const p = prog(tipo), c = await formProg(base, p, id);
  const u = Object.fromEntries(Object.entries(p.campos).filter(([k]) => k in campos).map(([k, v]) => [v, campos[k]]));
  if (tipo === 'rss' && u.weekdays) u.weekdays = u.weekdays.map(x => x[0].toUpperCase() + x.slice(1));
  const r = await c.chamar('save', [], u); conferir(r);
  if (!r.foi) throw new Error('O Planner não confirmou. Confira a lista antes de repetir.');
  return { mensagem: 'Pronto.' };
}
export async function acaoProgramacao(base, tipo, id, acao) {
  const p = prog(tipo); if (!['excluir', 'ligar', 'desligar', 'rodar'].includes(acao)) throw erro('Ação inválida.');
  const x = (await programacoes(base, tipo)).find(i => i.id === id); if (!x) throw erro('Não encontrei esta programação no Planner.', 404);
  if ((acao === 'ligar' && x.ativo) || (acao === 'desligar' && !x.ativo)) return { mensagem: 'Pronto.' }; // RSS has a single on/off switch: never flip it the wrong way
  const c = await componente(base, p.rota, `${p.nome}-index`);
  return conferir(await c.chamar(p[acao], [chave(p, id)]));
}
export async function atividade(base, tipo, id) {
  const p = prog(tipo), r = await (await componente(base, p.rota, `${p.nome}-index`)).chamar('showActivity', [chave(p, id)]);
  const i = r.html.indexOf('role="dialog"'); if (i < 0) throw erro('Não encontrei esta programação no Planner.', 404);
  return r.html.slice(r.html.indexOf('</header>', i)).replace(/<(a|button|script|style)\b.*?<\/\1>/gs, '').split(/<\/(?:p|strong|div|summary)>/).map(l => mesPt(texto(l))).filter(Boolean);
}
export async function previaRss(base, { url, incluir = '', ignorar = '' }) {
  const r = await (await formProg(base, PROG.rss)).chamar('previewFeed', [], { feed_url: String(url || ''), include_keywords: String(incluir), ignore_keywords: String(ignorar) }); conferir(r);
  return { titulo: r.data.feedPreview?.title || '', itens: (r.data.feedPreview?.items || []).slice(0, 10).map(i => ({ titulo: i.title, entra: !!i.matches })) };
}
export async function criarInstrucao(base, t) { const r = await (await formProg(base, PROG.ia)).chamar('addPrompt', [], { newPrompt: String(t || '') }); conferir(r); return lerInstrucoes(r.html); }
export const excluirInstrucao = async (base, id) => conferir(await (await formProg(base, PROG.ia)).chamar('deletePrompt', [chave(PROG.ia, id)]));

// Best times, from the posting history of the accounts. It works without an AI key in the Planner; most of its other AI tools then answer with ready-made text.
export async function melhorHorario(base, ids) {
  const r = await (await componente(base, '/portal/ai-studio/timing', 'best-time-index')).chamar('suggest', [], { selectedAccountIds: ids }); conferir(r);
  return (r.data.result || []).filter(x => DIAS.includes(x.weekday)).map(x => ({ dia: x.weekday, hora: `${String(x.hour).padStart(2, '0')}:00`, motivo: x.reasons?.[0] || '' }));
}

// ---------- importar planilha ----------
// Uses the composer, not the Planner's own bulk import: posts created there do not open, list or delete in the Planner (checked on 10.0.6).
const COLUNAS = { legenda: 'legenda', caption: 'legenda', texto: 'legenda', arquivo: 'arquivo', midia: 'arquivo', 'mídia': 'arquivo', data: 'data', schedule_time: 'data', quando: 'data', hora: 'hora', link: 'link' }, MAX_LINHAS = 500;
function celulas(t) {
  t = t.replace(/^\uFEFF/, ''); const cab = t.split(/\r?\n/)[0], sep = [';', '\t', ','].reduce((a, b) => cab.split(b).length > cab.split(a).length ? b : a);
  const linhas = [[]]; let v = '', aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) { if (c !== '"') v += c; else if (t[i + 1] === '"') { v += '"'; i++; } else aspas = false; }
    else if (c === '"' && !v) aspas = true;
    else if (c === sep) { linhas.at(-1).push(v); v = ''; }
    else if (c === '\n') { linhas.at(-1).push(v); v = ''; linhas.push([]); }
    else if (c !== '\r') v += c;
  }
  if (aspas) throw erro('A planilha tem aspas abertas e não fechadas.');
  linhas.at(-1).push(v);
  return linhas;
}
// "30/12/2026 9:00" or "2026-12-30 09:00" -> "2026-12-30T09:00"; null when it is not a real date
function dataHora(s) {
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,T]+(\d{1,2}):(\d{2})(?::\d{2})?$/), n = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T]+(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m && !n) return null;
  const [a, me, d, h, mi] = (m ? [m[3], m[2], m[1], m[4], m[5]] : n.slice(1)).map(Number), z = x => String(x).padStart(2, '0');
  const x = new Date(a, me - 1, d, h, mi);
  return x.getMonth() === me - 1 && x.getDate() === d && x.getHours() === h && x.getMinutes() === mi ? `${a}-${z(me)}-${z(d)}T${z(h)}:${z(mi)}` : null;
}
export function lerPlanilha(t) {
  const [cab, ...linhas] = celulas(String(t || '')), cols = cab.map(c => COLUNAS[c.trim().toLowerCase()]);
  if (!cols.includes('legenda')) throw erro('Não achei a coluna "legenda" na primeira linha. Baixe o modelo e preencha.');
  const r = linhas.map((l, i) => ({ n: i + 2, ...Object.fromEntries(cols.flatMap((c, k) => c ? [[c, (l[k] || '').trim()]] : [])) })).filter(l => l.legenda || l.data || l.link || l.arquivo);
  if (r.length > MAX_LINHAS) throw erro(`A planilha tem ${r.length} posts. Envie até ${MAX_LINHAS} por vez.`);
  return r.map(({ n, legenda, data = '', hora = '', link = '', arquivo = '' }) => {
    const cheia = `${data} ${hora}`.trim(), quando = cheia ? dataHora(cheia) : '';
    return { n, legenda: [legenda, link].filter(Boolean).join('\n\n'), quando: quando || '', arquivo, erro: !legenda ? 'Falta a legenda.' : quando === null ? 'Data inválida. Use 30/12/2026 09:00.' : quando && new Date(quando) <= new Date() ? 'Essa data já passou.' : '' };
  });
}
// The upload swaps spaces and accents in names for "_", so both forms count as the same file.
const nomeSimples = s => s.replace(/[^\w.\-]+/g, '_').toLowerCase();
async function acharArquivo(base, nome) {
  for (const q of new Set([nomeSimples(nome), nome])) { const a = (await biblioteca(base, 1, q)).data.find(x => nomeSimples(x.name) === nomeSimples(nome)); if (a) return itemMidia(a); }
  throw erro(`Não achei o arquivo "${nome}" na aba Arquivos.`);
}
// A row with a date is scheduled; without one it becomes a draft. "a.png | b.png" makes a carousel.
export async function enviarPlanilha(base, { linhas, ids, campanha, rotulos }, log = console.log) {
  const pl = await abrir(base), feitos = [], recusados = [];
  const escolhidas = acharContas(pl, ids);
  for (const l of linhas) {
    const modo = l.quando ? 'agendar' : 'rascunho';
    try {
      conferirData(modo, l.quando);
      const midias = [];
      for (const a of (l.arquivo || '').split('|').map(x => x.trim()).filter(Boolean)) midias.push(await acharArquivo(base, a));
      const { composer: c } = await pl.chamar('openComposer');
      if (c.editing_post_id || c.caption) throw Object.assign(new Error(TELA), { status: 500 });
      if (l.quando) conferirRelogio(c.schedule_slots?.[0]);
      await compor(pl, { ids, midias, legenda: l.legenda, modo, quando: l.quando, campanha, rotulos }, midias.length ? {} : { 'composer.media_type': 'text' });
      await gravar(pl, modo, formatoRede(escolhidas, midias[0] && !midias[0].isImage ? 'reels' : 'feed'));
      feitos.push(l.n); log(`linha ${l.n}: ${l.quando ? `agendada para ${l.quando.replace('T', ' ')}` : 'rascunho salvo'}`);
    } catch (e) {
      recusados.push(l.n); log(`linha ${l.n}: ${e.message}`);
      // Only a clear refusal lets the next row go; three in a row usually mean the plan's limit.
      if (e.status !== 400 || recusados.length >= 3 && !feitos.some(n => n > recusados.at(-3))) throw new Error(`Parei na linha ${l.n}: ${e.message} Já foram criados ${feitos.length} de ${linhas.length}${feitos.length ? ` (linhas ${feitos.join(', ')}). Tire essas linhas antes de repetir` : ''}.`);
    }
  }
  return { feitos, recusados };
}

// ---------- uso, atividade e suporte ----------
const linhasTabela = t => (t.match(/<tbody\b[^>]*>(.*?)<\/tbody>/s)?.[1] || '').split(/<tr\b/).slice(1).map(l => l.split(/<td\b/).slice(1).map(c => `<${c}`));
const DATA_HORA = /\d{4}-\d\d-\d\d \d\d:\d\d/;
const quandoDe = c => texto(c).match(DATA_HORA)?.[0].replace(' ', 'T') || '';
// shortcut: only the first page of each list (the most recent), upgrade if someone needs older entries here
export async function uso(base) {
  const [c, a] = await Promise.all([pagina(base, '/portal/credits'), pagina(base, '/portal/activity')]);
  const t = texto(c.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ''));
  return {
    usados: +(t.match(/Créditos usados (\d+)/)?.[1] ?? NaN) || 0, restante: t.match(/Restante (\S+)/)?.[1] || '',
    creditos: linhasTabela(c).filter(l => l.length > 5 && quandoDe(l[5])).map(l => ({ acao: ps(l[0])[0], creditos: +texto(l[1]) || 0, quando: quandoDe(l[5]) })),
    atividades: linhasTabela(a).filter(l => l.length > 4 && quandoDe(l[4])).map(l => ({ evento: ps(l[0])[0], descricao: ps(l[1])[0] || '', quando: quandoDe(l[4]) })),
  };
}
const suporte = base => componente(base, '/portal/support', 'portal-support-index');
const chamado = (base, id) => { if (!/^\w{32}$/.test(id || '')) throw erro('Chamado inválido.'); return componente(base, `/portal/support/${id}`, 'portal-support-show'); };
export async function chamados(base) {
  const { t } = await suporte(base);
  return {
    categorias: opcoesDe(t, 'cateId'),
    itens: linhasTabela(t).filter(l => l.length > 3 && /\/portal\/support\/\w{32}/.test(l[3])).map(l => {
      const [titulo, resumo = ''] = ps(l[0]), selos = [...l[1].matchAll(/<span\b[^>]*>(.*?)<\/span>/gs)].map(m => texto(m[1]));
      return { id: l[3].match(/\/portal\/support\/(\w{32})/)[1], titulo, resumo, status: selos.at(-1) || '', aberto: l[3].includes('resolveTicket('), novo: /<\/p>\s*(?:<!--.*?-->\s*)*<span/s.test(l[0].slice(0, l[0].indexOf('font-mono'))), quando: quandoDe(l[2]) };
    }),
  };
}
const paragrafos = s => html(s.replace(/\s*<br\b[^>]*>\s*|<\/(p|div|li)>/g, '\n').replace(/<[^>]*>/g, '')).split('\n').map(l => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
export async function lerChamado(base, id) {
  const { t } = await chamado(base, id);
  return {
    id, titulo: texto(t.match(/<h1\b[^>]*>(.*?)<\/h1>/s)?.[1] || ''), aberto: t.includes('wire:submit="sendReply"'),
    mensagens: t.split('relative flex gap-4').slice(1).map(m => m.split(/<form\b|<aside\b/)[0]).map(m => {
      const p = ps(m), corpo = m.match(/(?:whitespace-pre-line|html-editor-surface)[^"]*"(?:\s+[\w:-]+="[^"]*")*\s*>(.*)/s)?.[1].replace(/<[^>]*$/, '') || ''; // classes there contain ">", and the piece ends inside a tag
      return { autor: p[0] || '', quando: quandoDe(p[1] || ''), texto: paragrafos(corpo) };
    }),
  };
}
export const criarChamado = async (base, { categoria, assunto, detalhes }) => conferir(await (await suporte(base)).chamar('createTicket', [], { cateId: String(categoria || ''), title: String(assunto || ''), content: String(detalhes || '') }));
// The reply field takes HTML: the text goes in escaped.
export const responderChamado = async (base, id, t) => { if (!String(t || '').trim()) throw erro('Escreva a resposta.'); return conferir(await (await chamado(base, id)).chamar('sendReply', [], { comment: String(t).trim().split(/\r?\n/).map(l => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') || '<br>'}</p>`).join('') })); };
export const resolverChamado = async (base, id) => conferir(await (await chamado(base, id)).chamar('resolveTicket'));

export async function sair(base) {
  const t = await pagina(base, '/portal/publishing/drafts');
  await fetch(`${base}/logout`, { method: 'POST', headers: { 'X-Fabrica': '1', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ _token: t.match(/data-csrf="([^"]+)"/)?.[1] || '' }) });
  return { ok: true };
}

export async function enviar(base, dir, { quando, ids, arquivo, modo = quando ? 'agendar' : 'rascunho', campanha, rotulos }, log = console.log) {
  const peca = lerJson(path.join(dir, 'peca.json'));
  const videos = peca.arquivos.filter(a => /\.mp4$/i.test(a));
  if (arquivo && !peca.arquivos.includes(arquivo)) throw new Error(`Arquivo não é da peça: ${arquivo}. Opções: ${peca.arquivos.join(', ')}`);
  const arquivos = arquivo ? [arquivo] : videos.length ? videos.slice(0, 1) : peca.arquivos;
  if (!arquivos.length) throw new Error('A peça não tem arquivos.');
  conferirData(modo, quando);
  const legenda = peca.legenda || '';

  const pl = await abrir(base);
  const escolhidas = acharContas(pl, ids);
  if (!escolhidas.length) throw new Error('Diga em qual conta enviar.');
  const formato = peca.tipo.startsWith('story') ? 'stories' : /\.mp4$/i.test(arquivos[0]) ? 'reels' : 'feed';
  const sem = escolhidas.filter(c => formato === 'stories' && !COM_FORMATO.includes(c.rede));
  if (sem.length) throw new Error(`Story só sai no Instagram e no Facebook. Tire: ${sem.map(c => `${c.nome} (${c.rede})`).join(', ')}`);

  const { composer } = await pl.chamar('openComposer');
  if (modo === 'agendar') conferirRelogio(composer.schedule_slots?.[0]);

  const midias = [];
  for (const a of arquivos) { midias.push(await pl.subir(path.join(dir, a))); log(`mídia enviada: ${a}`); }
  await compor(pl, { ids, midias, legenda, modo, quando, campanha, rotulos });
  const mensagem = await gravar(pl, modo, formatoRede(escolhidas, formato));
  salvarJson(path.join(dir, 'planner.json'), { em: new Date().toISOString(), modo, quando: modo === 'agendar' ? quando : null, contas: escolhidas, arquivos, formato });
  return { contas: escolhidas, formato, arquivos, mensagem };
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
