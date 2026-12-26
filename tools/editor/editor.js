// The writing desk at /admin. Built into /admin/editor.js with: cd tools/editor && npm install && npm run build
import { Editor, Extension } from '@tiptap/core';
import { EditorState, Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { parseBody, writeBody, inlineDoc, writeInlineDoc } from './format.js';
import { kit, kitProps } from './kit.js';
import { place, find, unpack, unseal } from './track.js';

const API = 'https://api.github.com/repos/lucaswsluiter-coder/lwsluiter-site', PRIVATE = 'https://api.github.com/repos/lucaswsluiter-coder/lwsluiter-drafts';
// published essays are kept with the site; drafts in a private repository, once it's set up
const PLACE = { pub: { root: API, file: 'data/essays.json' }, pri: { root: PRIVATE, file: 'drafts.json' } };
const isCase = e => !!e && e.kind === 'case', dirOf = e => isCase(e) ? '/cases/' : '/writing/', SITE = 'lwsluiter.au', noun = e => isCase(e) ? 'case' : 'essay';
// a new case page starts with the usual parts, ready to be filled in
const PARTS = '## What happened\n\n## What the court had to work out\n\n## What the court decided\n\n## If you get asked about it in class\n\n## How to use it in an exam\n\n## What people get wrong\n\n## Is it still used?\n\n## Read it with';
const FIELDS = ['title', 'slug', 'date', 'catchwords', 'brief', 'body', 'note'];
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- storage on this device ---------- */
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem(k); } catch {} } };
const json = s => { try { return JSON.parse(s); } catch { return null; } };
let memToken = '';
// the old editor's sign-in works here too
const token = () => memToken || store.get('lws-editor.token') || (json(store.get('sveltia-cms.user')) || {}).token || '';
// work = { id: { e: the essay as it stands here, base: the saved version it started from (or null), at } }
let work = json(store.get('lws-editor.work')) || {};
const keepWork = () => store.set('lws-editor.work', JSON.stringify(work));

/* ---------- essays ---------- */
const plain = s => String(s || '').replace(/\[((?:[^\[\]]|\[[^\[\]]*\])+)\]\([^)]*\)/g, '$1').replace(/\*/g, '');
const slugOf = t => plain(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
const suggest = t => { const p = plain(t), head = p.split(/:\s/)[0]; return slugOf(head.length > 8 ? head : p).split('-').slice(0, 9).join('-'); };
const idOf = e => slugOf(e.slug || e.title || 'essay');
const same = (a, b) => !!a && !!b && FIELDS.every(k => (a[k] || '') === (b[k] || '')) && isCase(a) === isCase(b) && !!a.draft === !!b.draft;
const words = s => (String(s || '').match(/\S+/g) || []).filter(w => /[^#>*-]/.test(w)).length;
const minutes = n => Math.max(1, Math.round(n / 220)) + ' minute read';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const toIso = s => { const m = /^(\d{1,2}) (\w+) (\d{4})$/.exec(String(s).trim()), n = m ? MONTHS.indexOf(m[2]) : -1; return n < 0 ? '' : m[3] + '-' + String(n + 1).padStart(2, '0') + '-' + m[1].padStart(2, '0'); };
const fromIso = s => { const [y, m, d] = s.split('-'); return +d + ' ' + MONTHS[m - 1] + ' ' + y; };
const today = () => { const d = new Date(); return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); };
const ital = s => esc(s).replace(/\*\*/g, '').replace(/\*(.+?)\*/g, '<em>$1</em>');

/* ---------- GitHub ---------- */
class Problem extends Error { constructor(m, code) { super(m); this.code = code; } }
async function api(path, opt = {}, root = API) {
  let r;
  try { r = await fetch(root + path, { cache: 'no-store', ...opt, headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token(), ...(opt.headers || {}) } }); }
  catch { throw new Problem('Couldn’t reach GitHub. Check your connection and try again. Your work is safe on this device.', 0); }
  if (r.ok) return r.json();
  if (r.status === 401) throw new Problem('Your sign-in has expired. Sign in again to carry on. Your work is safe on this device.', 401);
  if (r.status === 403 || r.status === 404) throw new Problem('GitHub refused. This sign-in may not have permission to change your essays.', r.status);
  throw new Problem('GitHub returned an error (' + r.status + '). Your work is safe on this device. Try again in a minute.', r.status);
}
const b64 = s => { const u = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < u.length; i += 8192) o += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(o); };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
let essays = [], lists = { pub: [], pri: [] }, priv = false;
function gather() { const live = lists.pub.filter(e => !e.draft).map(idOf); essays = [...lists.pri.filter(e => !live.includes(idOf(e))), ...lists.pub]; }
const placeOf = e => lists.pri.some(x => idOf(x) === idOf(e)) && !lists.pub.some(x => idOf(x) === idOf(e) && !x.draft) ? 'pri' : 'pub';
async function pullOne(where) {
  let f = null;
  try { f = await api('/contents/' + PLACE[where].file, {}, PLACE[where].root); } catch (x) { if (where !== 'pri' || x.code !== 404) throw x; }
  const data = f ? JSON.parse(unb64(f.content)) : {}; data.essays = data.essays || [];
  lists[where] = data.essays; gather(); return { data, sha: f ? f.sha : undefined };
}
// drafts only go there if GitHub says the repository really is private
async function findPrivate() { try { priv = (await api('', {}, PRIVATE)).private === true; } catch (x) { if (x.code !== 403 && x.code !== 404) throw x; priv = false; } return priv; }
async function pull() {
  await findPrivate(); await Promise.all([pullOne('pub'), priv ? pullOne('pri') : null]);
  if (priv && lists.pub.some(e => e.draft)) await tuck();
}
// moves drafts still sitting in the site's public file across to the private one
async function tuck() {
  const old = lists.pub.filter(e => e.draft);
  await push('pri', 'Move drafts here', l => [...old.filter(e => !l.some(x => idOf(x) === idOf(e))), ...l]);
  const moved = old.filter(e => lists.pri.some(x => same(x, e))).map(idOf);
  await push('pub', 'Move drafts out of the site', l => l.filter(e => !(e.draft && moved.includes(idOf(e)))));
}
// change(list) edits the freshest list, so other essays are never overwritten
async function push(where, message, change) {
  for (let go = 0; ; go++) {
    const { data, sha } = await pullOne(where), next = change(data.essays.slice());
    try {
      await api('/contents/' + PLACE[where].file, { method: 'PUT', body: JSON.stringify({ message, sha, content: b64(JSON.stringify({ ...data, essays: next }, null, 2) + '\n') }) }, PLACE[where].root);
      lists[where] = next; gather(); return;
    } catch (x) { if ((x.code === 409 || x.code === 422) && go < 2) continue; throw x; }
  }
}

/* ---------- drafts shared by link ----------
   The copy at /shared/<id>.json is encrypted. The key is only in the link and in the private drafts file,
   so the public repository shows nothing readable. <id> is worked out from the key (see /draft/index.html). */
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const bin2 = u => { let o = ''; for (let i = 0; i < u.length; i += 8192) o += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(o); };
const newKey = () => bin2(crypto.getRandomValues(new Uint8Array(16))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const linkFor = k => 'https://lwsluiter.au/draft/?' + k;
const sharedPath = async k => 'shared/' + (await sha256('id:' + k)).slice(0, 24) + '.json';
const stampOf = async e => (await sha256(JSON.stringify([...FIELDS.filter(k => k !== 'slug').map(k => e[k] || ''), ...(isCase(e) ? ['case'] : [])]))).slice(0, 16);
async function putShared(k, what) {
  const path = await sharedPath(k), raw = Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  let body = null;
  if (what) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(what))));
    body = JSON.stringify({ iv: hex(iv), data: bin2(ct) });
  }
  for (let go = 0; ; go++) {
    let sha; try { sha = (await api('/contents/' + path)).sha; } catch (x) { if (x.code !== 404) throw x; }
    if (!body && !sha) return;
    try { await api('/contents/' + path, { method: body ? 'PUT' : 'DELETE', body: JSON.stringify({ message: body ? 'Update a shared draft' : 'Remove a shared draft', sha, ...(body ? { content: b64(body) } : {}) }) }); return body; }
    catch (x) { if ((x.code === 409 || x.code === 422) && go < 2) continue; throw x; }
  }
}

/* ---------- small interface pieces ---------- */
let toastT;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 4200); }
function ask({ title, html, buttons }) {
  return new Promise(res => {
    const d = $('ask'); $('askTitle').textContent = title; $('askBody').innerHTML = html;
    $('askBtns').replaceChildren(...buttons.map(([label, value, cls]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + (cls || 'quiet'); b.textContent = label; b.onclick = () => { d.returnValue = value; d.close(value); }; return b; }));
    d.returnValue = ''; d.onclose = () => res(d.returnValue); d.showModal();
  });
}
const fail = x => { if (x.code === 401) { flush(); show('gate'); $('gateMsg').textContent = x.message; } else ask({ title: 'That didn’t go through', html: '<p>' + esc(x.message) + '</p>', buttons: [['OK', 'ok', 'main']] }); };
function show(v) { ['gate', 'home', 'desk'].forEach(k => { $(k).hidden = k !== v; }); document.body.dataset.view = v; }

/* ---------- library ---------- */
function library() {
  const rows = essays.map((e, n) => ({ id: idOf(e), e: work[idOf(e)] ? work[idOf(e)].e : e, saved: e, n, dirty: !!work[idOf(e)] }));
  const fresh = Object.keys(work).filter(id => !rows.some(r => r.id === id)).map(id => ({ id, e: work[id].e, saved: null, dirty: true }));
  const row = r => {
    const w = words(r.e.body), bits = [isCase(r.e) ? 'Case' : 'Essay', isCase(r.e) ? '' : r.e.date, w ? w.toLocaleString() + ' words' : 'Nothing written yet'].filter(Boolean);
    return '<li><a href="#/' + r.id + '"><span class="t">' + (ital(r.e.title) || 'Untitled') + '</span><span class="m">' + bits.map(esc).join(' · ') + (r.dirty ? ' · <b>' + (r.saved ? 'Unsaved changes on this device' : 'Only on this device') + '</b>' : '') + (r.saved && r.saved.share ? ' · Shared by link' : '') + (reviews.some(x => x.id === r.id) ? ' · <b>Suggestions to go through</b>' : '') + '</span></a>' +
      (r.live ? '<span class="mv"><button type="button" data-mv="-1" data-id="' + r.id + '" aria-label="Move up" title="Move up"' + (r.first ? ' disabled' : '') + '>↑</button><button type="button" data-mv="1" data-id="' + r.id + '" aria-label="Move down" title="Move down"' + (r.last ? ' disabled' : '') + '>↓</button></span>' : '') + '</li>';
  };
  const live = rows.filter(r => !r.saved.draft); live.forEach((r, i) => { r.live = true; r.first = !i; r.last = i === live.length - 1; });
  const drafts = [...fresh, ...rows.filter(r => r.saved.draft)];
  $('lists').innerHTML =
    '<section><h2>Drafts</h2>' + (drafts.length ? '<ul>' + drafts.map(row).join('') + '</ul>' : '<p class="none">No drafts. Start one with New essay or New case.</p>') +
    (priv ? '' : '<div class="tuck"><p>Drafts you save are kept in a file that’s public on GitHub. Set up private drafts to fix that, and to share a draft by link.</p><button type="button" class="btn quiet" data-setup>Set up private drafts</button></div>') + '</section>' +
    '<section><h2>On the site</h2>' + (live.length ? '<ul>' + live.map(row).join('') + '</ul>' : '<p class="none">Nothing published yet.</p>') + '</section>';
}
async function move(id, by) {
  try {
    await push('pub', 'Reorder essays', list => {
      const i = list.findIndex(e => idOf(e) === id); let j = i + by;
      while (list[j] && list[j].draft) j += by;
      if (i > -1 && list[j]) [list[i], list[j]] = [list[j], list[i]];
      return list;
    });
    library(); const b = document.querySelector('[data-id="' + id + '"][data-mv="' + by + '"]'); if (b) b.focus();
  } catch (x) { library(); fail(x); }
}

/* ---------- the desk ---------- */
let cur = null, title, brief, body, active, loading = false, busy = false, first = {};
function make(el, label, hint, oneLine, go) {
  const ed = new Editor({
    element: el,
    extensions: [...kit(oneLine, hint, go), Suggested(el.id)], editorProps: kitProps(label, oneLine),
    onFocus: () => { active = ed; tools(); }, onSelectionUpdate: tools, onTransaction: tools, onUpdate: () => changed()
  });
  return ed;
}
function put(ed, doc) { ed.commands.setContent(doc, { emitUpdate: false }); ed.view.updateState(EditorState.create({ doc: ed.state.doc, plugins: ed.state.plugins })); /* undo starts afresh with each essay */ }

// moves the cursor at once (Tiptap's own focus waits a frame, long enough to lose a fast keystroke)
function focus(ed, at) { ed.commands.setTextSelection(at === 'start' ? 0 : ed.state.doc.content.size); ed.view.focus(); }
let area = '', points = [];
function drawPoints() {
  $('points').replaceChildren(...points.map((p, i) => { const s = document.createElement('span'); s.className = 'chip'; s.append(p); const b = document.createElement('button'); b.type = 'button'; b.textContent = '×'; b.setAttribute('aria-label', 'Remove ' + p); b.onclick = () => { points.splice(i, 1); drawPoints(); changed(); $('point').focus(); }; s.append(b); return s; }));
}
function addPoint() { const v = $('point').value.split(/\s+[–—-]\s+|;/).map(x => x.trim()).filter(Boolean); if (!v.length) return false; points.push(...v); $('point').value = ''; drawPoints(); changed(); return true; }
const catchText = () => [area.trim(), ...points].filter(Boolean).join(' – ');

function open(id) {
  const saved = essays.find(e => idOf(e) === id) || null, w = work[id];
  if (!saved && !w) { location.hash = ''; return; }
  const e = { ...(w ? w.e : saved) };
  cur = { id, e, base: w ? w.base : { ...saved } };
  loading = true; show('desk'); mode('write');
  put(title, inlineDoc(e.title)); put(brief, inlineDoc(e.brief)); put(body, parseBody(e.body));
  const parts = String(e.catchwords || '').split(/\s+[–—-]\s+/).map(x => x.trim()).filter(Boolean);
  area = parts[0] || ''; points = parts.slice(1); $('area').value = area; $('point').value = ''; drawPoints();
  // opening an essay never counts as changing it, whatever its spacing
  first = { title: writeInlineDoc(title.getJSON()), brief: writeInlineDoc(brief.getJSON()), body: writeBody(body.getJSON()), catchwords: catchText(), was: { ...e } };
  $('date').value = toIso(e.date); $('dateSay').textContent = e.date && !toIso(e.date) ? 'Shown as “' + e.date + '”' : '';
  $('slug').value = e.slug || ''; $('note').value = e.note || ''; grow($('note'));
  kindly(); loading = false; active = body; status(); outline(); tools(); $('otherBar').hidden = !(w && saved && !same(saved, w.base) && !same(saved, w.e));
  window.scrollTo(0, 0);
  if (!w && !saved.title || !e.title) focus(title);
  at = ''; redraw();
}
// an essay and a case page have the same parts under slightly different names
function kindly() {
  const c = isCase(cur.e), w = (sel, t) => document.querySelectorAll(sel).forEach(n => { n.textContent = t; });
  document.querySelectorAll('#kinds button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === (c ? 'case' : ''))));
  w('#pBrief > h2, #rail a[data-to=pBrief]', c ? 'The short version' : 'The argument in brief'); w('#pBody > h2, #rail a[data-to=pBody]', c ? 'Case page' : 'Essay');
  $('addrDir').textContent = SITE + dirOf(cur.e); $('mDel').textContent = 'Delete ' + noun(cur.e);
  $('dateRow').hidden = c; $('caseDate').hidden = !c; // a case page has no date of its own, only 'Last updated', which keeps itself right
}
function changed() {
  if (loading || !cur) return;
  const now = { title: writeInlineDoc(title.getJSON()), brief: writeInlineDoc(brief.getJSON()), body: writeBody(body.getJSON()), catchwords: catchText() };
  for (const k in now) cur.e[k] = now[k] === first[k] ? first.was[k] || '' : now[k];
  cur.e.note = $('note').value.trim(); cur.e.slug = slugOf($('slug').value);
  later(); status(); outline(); card();
}
let t; const later = () => { clearTimeout(t); t = setTimeout(flush, 350); };
function flush() {
  clearTimeout(t); if (!cur) return;
  const blank = !cur.base && !FIELDS.some(k => k !== 'date' && cur.e[k] && !(k === 'body' && cur.e[k] === PARTS));
  if ((cur.base && same(cur.e, cur.base)) || blank) delete work[cur.id]; else work[cur.id] = { e: cur.e, base: cur.base, at: Date.now() };
  if (!keepWork()) $('state').textContent = 'This browser won’t keep a copy. Save before you leave.';
}
const dirty = () => cur && !(cur.base && same(cur.e, cur.base));
function status() {
  const live = cur.base && !cur.base.draft, d = dirty();
  $('state').textContent = busy ? 'Saving…' : live ? (d ? 'Changes not on the site yet' : 'On the site') : d ? 'Kept on this device' : 'Draft saved';
  $('state').dataset.s = d ? 'open' : 'done';
  $('save').hidden = !!live; $('save').disabled = busy || !d; $('pub').textContent = live ? 'Update site' : 'Publish'; $('pub').disabled = busy || (live && !d);
  $('share').hidden = !!live; $('share').disabled = busy; $('share').textContent = cur.base && cur.base.share ? 'Shared' : 'Share'; $('mHide').hidden = !live; $('mUndo').hidden = !(d && cur.base); $('mView').hidden = !live;
  if (live) $('mView').href = dirOf(cur.base) + idOf(cur.base) + '/';
  const n = words(cur.e.body); $('count').textContent = n.toLocaleString() + ' words · ' + minutes(n);
  $('slug').placeholder = suggest(cur.e.title) || 'set-from-the-title';
  const moved = live && (isCase(cur.e) !== isCase(cur.base) || $('slug').value && slugOf($('slug').value) !== idOf(cur.base));
  $('slugSay').textContent = moved ? 'This ' + noun(cur.base) + ' is already published. Changing its address breaks any link you’ve shared.' : clash() ? 'Another essay already uses this address.' : '';
}
const slugNow = () => slugOf(cur.e.slug) || (cur.base && !cur.base.draft ? idOf(cur.base) : suggest(cur.e.title));
const clash = () => { const s = slugNow(); return !!s && essays.some(e => idOf(e) === s && !(cur.base && idOf(e) === idOf(cur.base))); };

/* parts list beside the page */
function outline() {
  const done = { pTitle: cur.e.title, pCatch: cur.e.catchwords, pBrief: cur.e.brief, pBody: cur.e.body, pNote: cur.e.note, pDetails: cur.e.date };
  document.querySelectorAll('#rail a[data-to]').forEach(a => a.classList.toggle('done', !!done[a.dataset.to]));
  const hs = []; body.state.doc.forEach((n, pos) => { if (n.type.name === 'heading' && n.textContent.trim()) hs.push([n.textContent, pos]); });
  const html = hs.map(h => '<li><button type="button" data-pos="' + h[1] + '">' + esc(h[0]) + '</button></li>').join('');
  if ($('heads').innerHTML !== html) $('heads').innerHTML = html;
}

/* ---------- formatting tools ---------- */
const CMDS = {
  undo: { run: c => c.undo(), can: e => e.can().undo() }, redo: { run: c => c.redo(), can: e => e.can().redo() },
  bold: { run: c => c.toggleBold(), on: e => e.isActive('bold') }, italic: { run: c => c.toggleItalic(), on: e => e.isActive('italic') },
  heading: { run: c => c.toggleHeading({ level: 2 }), on: e => e.isActive('heading'), big: 1 }, quote: { run: c => c.toggleBlockquote(), on: e => e.isActive('blockquote'), big: 1 },
  bullets: { run: c => c.toggleBulletList(), on: e => e.isActive('bulletList'), big: 1 }, numbers: { run: c => c.toggleOrderedList(), on: e => e.isActive('orderedList'), big: 1 },
  clear: { run: c => c.unsetAllMarks().clearNodes() }
};
function tools() {
  if (!active || !body) return;
  const oneLine = active !== body;
  document.querySelectorAll('#tools [data-c]').forEach(b => {
    const k = b.dataset.c, c = CMDS[k], link = k === 'link';
    b.disabled = (active === title && (link || k === 'bold')) || (oneLine && (k === 'clear' || !!(c && c.big))) || (c && c.can ? !c.can(active) : false) || (k === 'bold' && active.isActive('heading'));
    if (link || (c && c.on)) b.setAttribute('aria-pressed', String(link ? active.isActive('link') : !!c.on(active)));
  });
}
function doLink() {
  if (active === title) return;
  const d = $('linkBox'); $('linkUrl').value = active.getAttributes('link').href || ''; $('linkOff').hidden = !active.isActive('link');
  $('linkMsg').textContent = active.state.selection.empty && !active.isActive('link') ? 'Nothing is selected, so the address itself will be added.' : '';
  d.showModal(); $('linkUrl').select();
}
function setLink(v) {
  $('linkBox').close(); const c = active.chain().focus().extendMarkRange('link');
  if (!v) { c.unsetLink().run(); return; }
  if (!/^(https?:\/\/|mailto:)/i.test(v)) v = v.includes('@') && !v.includes('/') ? 'mailto:' + v : 'https://' + v;
  if (active.state.selection.empty && !active.isActive('link')) active.chain().focus().insertContent({ type: 'text', text: v.replace(/^mailto:/, ''), marks: [{ type: 'link', attrs: { href: v } }] }).run();
  else c.setLink({ href: v }).run();
}

/* ---------- preview: the site's own page, drawn with the site's own code ---------- */
function mode(m) {
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
  $('sheet').hidden = $('tools').hidden = m !== 'write'; $('look').hidden = m === 'write'; card();
  if (m === 'write') return;
  window.PREVIEW = { ...cur.e, date: cur.e.date || today() };
  $('look').src = '/admin/preview.html?' + Date.now();
}

/* ---------- saving ---------- */
// returns true once saved
async function save(draft) {
  if (busy) return; if ($('point').value.trim()) addPoint(); flush();
  const going = !draft, live = cur.base && !cur.base.draft;
  if (!cur.e.title) { toast('Give the essay a title first.'); focus(title); return; }
  if (clash()) { toast('Another essay already uses this web address. Change it first.'); $('slug').focus(); return; }
  if (going) {
    const gaps = [!cur.e.body && 'the ' + noun(cur.e) + ' itself', !cur.e.brief && (isCase(cur.e) ? 'the short version' : 'the argument in brief'), !cur.e.catchwords && 'catchwords'].filter(Boolean);
    if (!cur.e.body) { toast('There’s nothing in the essay yet.'); focus(body); return; }
    const a = await ask({ title: (live ? 'Update this ' : 'Publish this ') + noun(cur.e) + (live ? ' on the site?' : '?'), html: '<p class="big">' + ital(cur.e.title) + '</p><p>' + (live ? 'The new version replaces the one at ' : 'Anyone will be able to read it at ') + '<b>' + esc(SITE + dirOf(cur.e) + slugNow()) + '</b>, ' + (isCase(cur.e) ? 'marked “Last updated ' + esc(today().replace(/^\d+\s+/, '')) + '”' : 'dated ' + esc(cur.e.date || today())) + '.</p>' + (gaps.length ? '<p class="warn">Still empty: ' + gaps.join(' and ') + '.</p>' : ''), buttons: [['Keep editing', ''], ...(!live && !isCase(cur.e) && cur.e.date && cur.e.date !== today() ? [['Publish, dated today', 'today']] : []), [live ? 'Update site' : 'Publish', 'yes', 'main']] });
    if (a === 'today') { cur.e.date = today(); $('date').value = toIso(cur.e.date); } else if (a !== 'yes') return;
  }
  if (draft && !priv) {
    const a = await ask({ title: 'Save this draft publicly?', html: '<p>Private drafts aren’t set up for this sign-in, so the draft would go in a file that’s public on GitHub. It’s already kept on this device.</p>', buttons: [['Cancel', ''], ['Save anyway', 'yes'], ['Set up private drafts', 'setup', 'main']] });
    if (a === 'setup' ? !(await setup()) : a !== 'yes') return;
  }
  const me = cur, out = { ...me.e, draft: !!draft, slug: slugNow(), date: going && isCase(me.e) ? today() : me.e.date || (going ? today() : '') }, base = me.base;
  const clean = { title: out.title, slug: out.slug, date: out.date, catchwords: out.catchwords, brief: out.brief, body: out.body, note: out.note, draft: out.draft, ...(isCase(out) ? { kind: 'case' } : {}) };
  for (const k in base || {}) if (!(k in clean) && k !== 'kind') clean[k] = base[k];
  if (!draft) delete clean.share;
  const to = draft && priv ? 'pri' : 'pub', from = base ? placeOf(base) : to, key = base && base.share && base.share.k;
  const checked = (list, force) => { const i = base ? list.findIndex(e => idOf(e) === idOf(base)) : -1; if (i > -1 && !force && !same(list[i], base)) throw new Problem('changed', 'moved'); return i; };
  const send = async force => {
    if (from !== to) checked((await pullOne(from)).data.essays, force);
    await push(to, (draft ? 'Save draft: ' : live ? 'Update essay: ' : 'Publish essay: ') + plain(clean.title), list => {
      const i = from === to ? checked(list, force) : list.findIndex(e => idOf(e) === idOf(base));
      if (list.some((e, n) => n !== i && idOf(e) === clean.slug)) throw new Problem('Another essay already uses this web address. Change it and save again.', 1);
      if (i > -1) list[i] = clean; else list.unshift(clean);
      return list;
    });
    // a link already sent out leads on to the published essay
    if (!draft && key) await putShared(key, { to: clean.slug, ...(isCase(clean) ? { kind: 'case' } : {}) });
    if (from !== to) await push(from, (live ? 'Take off the site: ' : 'Published: ') + plain(clean.title), list => list.filter(e => idOf(e) !== idOf(base)));
  };
  busy = true; status();
  try {
    try { await send(false); }
    catch (x) {
      if (x.code !== 'moved') throw x;
      const a = await ask({ title: 'This essay was changed somewhere else', html: '<p>The saved version has changed since you started on this one. Which do you want to keep?</p>', buttons: [['Cancel', ''], ['Use the other version', 'theirs'], ['Keep mine', 'mine', 'main']] });
      if (a === 'theirs') { busy = false; drop(); return; }
      if (a !== 'mine') return;
      await send(true);
    }
    const typed = cur === me ? { ...me.e } : null, before = { ...out, slug: typed && typed.slug, date: typed && typed.date, draft: typed && typed.draft };
    delete work[me.id]; keepWork();
    if (cur === me) {
      const still = same(typed, before);
      for (const r of reviews) if (r.id === me.id) r.id = clean.slug; keepReviews();
      me.id = clean.slug; me.base = { ...clean }; me.e = still ? { ...clean } : { ...typed, slug: typed.slug || clean.slug, date: typed.date || clean.date, draft: clean.draft };
      $('slug').value = me.e.slug; $('date').value = toIso(me.e.date); $('otherBar').hidden = true;
      history.replaceState(null, '', '#/' + me.id); flush();
    }
    toast(draft ? (live ? 'Taken off the site. It’s back in your drafts.' : 'Draft saved') : (live ? 'Updated' : 'Published') + '. It’ll be on the site in a minute or two.');
    return true;
  } catch (x) { fail(x); }
  finally { busy = false; if (cur) status(); }
}

/* ---------- private drafts, and sharing one ---------- */
async function setup() {
  let a = await ask({ title: 'Set up private drafts', html: '<p>This makes a private repository on your GitHub account called <b>lwsluiter-drafts</b> and moves your saved drafts into it. Published essays stay where they are.</p>', buttons: [['Not now', ''], ['Set up', 'yes', 'main']] });
  if (a !== 'yes') return false;
  try {
    if (!(await findPrivate())) {
      try { await api('/user/repos', { method: 'POST', body: JSON.stringify({ name: 'lwsluiter-drafts', private: true, description: 'Unpublished essays for lwsluiter.au. Keep private.' }) }, 'https://api.github.com'); }
      catch (x) { if (![403, 404, 422].includes(x.code)) throw x; }
    }
    while (!(await findPrivate())) {
      a = await ask({ title: 'Two steps on GitHub', html: '<p>Your sign-in can’t do this part by itself.</p><ol><li><a href="https://github.com/new?name=lwsluiter-drafts&amp;visibility=private" target="_blank" rel="noopener">Create the repository</a>. Keep the name, and choose <b>Private</b>. Skip this if you’ve already made it.</li><li><a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">Open your key</a>, press Edit, and add <b>lwsluiter-drafts</b> under Repository access.</li></ol>', buttons: [['Later', ''], ['Check again', 'yes', 'main']] });
      if (a !== 'yes') return false;
    }
    await pull(); if (!cur) library(); toast('Your drafts are private now'); return true;
  } catch (x) { fail(x); return false; }
}
let watching = 0;
async function watch(k, body) {
  const me = ++watching, path = '/' + await sharedPath(k);
  for (let i = 0; i < 60 && me === watching; i++) {
    try { const r = await fetch(path + '?' + Date.now(), { cache: 'no-store' }); if (body ? r.ok && (await r.text()) === body : r.status === 404) { if (me === watching) $('shareSay').textContent = 'Ready to send.'; return; } } catch {}
    await new Promise(z => setTimeout(z, 4000));
  }
}
async function drawShare() {
  const sh = cur.base && cur.base.share, now = sh ? await stampOf(cur.e) : '';
  $('shareNew').hidden = !!sh; $('shareOld').hidden = !sh; $('shareGo').hidden = !!sh; $('shareStop').hidden = !sh; $('shareAgain').hidden = !sh || sh.h === now; $('shareCopy').hidden = !sh;
  $('shareGo').disabled = $('shareStop').disabled = $('shareAgain').disabled = busy;
  if (sh) { $('shareUrl').value = linkFor(sh.k); $('shareWhen').textContent = sh.h === now ? 'Readers see the essay as it is now.' : 'You’ve changed the essay since you shared it on ' + sh.at + '. Readers still see that version until you update it.'; }
}
async function openShare() {
  if (busy) return;
  if (!cur.e.title || !cur.e.body) { toast('The essay needs a title and some text before you share it.'); return; }
  if (!priv && !(await setup())) return;
  watching++; $('shareSay').textContent = ''; await drawShare(); $('shareBox').showModal();
}
async function share(on) {
  if (busy) return;
  if (on && (dirty() || !cur.base || placeOf(cur.base) !== 'pri')) { $('shareSay').textContent = 'Saving the draft…'; if (!(await save(true))) { $('shareSay').textContent = ''; return; } }
  const me = cur, old = me.base.share, k = old ? old.k : newKey(); let body;
  busy = true; status(); drawShare(); $('shareSay').textContent = on ? 'Making the shared copy…' : 'Stopping…';
  try {
    const e = me.base, copy = on ? { ...Object.fromEntries(FIELDS.filter(f => f !== 'slug').map(f => [f, e[f] || ''])), ...(isCase(e) ? { kind: 'case' } : {}) } : null;
    body = await putShared(k, copy);
    const share = on ? { k, at: today(), h: await stampOf(e) } : null;
    await push('pri', (on ? 'Share draft: ' : 'Stop sharing: ') + plain(e.title), l => l.map(x => { if (idOf(x) !== idOf(e)) return x; const y = { ...x }; if (share) y.share = share; else delete y.share; return y; }));
    if (share) me.base.share = share; else delete me.base.share; delete me.e.share;
    $('shareSay').textContent = on ? (old ? 'Updating the link. This takes about a minute.' : 'Getting the link ready. This takes about a minute.') : 'The link stops working in a minute or two.';
    if (on) watch(k, body); else watching++;
  } catch (x) { $('shareBox').close(); fail(x); }
  finally { busy = false; if (cur) { status(); drawShare(); } }
}
function drop() { const id = cur.id; delete work[id]; keepWork(); cur = null; open(id); }

/* ---------- suggestions sent back by a reader ----------
   A reply link carries the reader's changes inside it. They're kept on this device and worked out afresh against the essay
   as it stands, so undo brings a suggestion back and nothing changes until Accept is pressed. See track.js. */
let reviews = json(store.get('lws-editor.reviews')) || [], at = '';
const keepReviews = () => store.set('lws-editor.reviews', JSON.stringify(reviews)), REV = new PluginKey('suggested');
const mine = () => cur ? reviews.filter(r => r.id === cur.id) : [], ed = f => ({ title, brief, body })[f];
function items(only, doc) {
  const out = [];
  for (const r of mine()) for (const f of only ? [only] : ['title', 'brief', 'body']) {
    const d = doc || ed(f).state.doc;
    for (const x of place(f, r.p.ops, d)) if (!r.no.includes(x.key) && !(x.lost && r.yes.includes(x.key))) out.push({ ...x, id: r.p.r + '/' + x.key, r });
    r.p.c.forEach((c, i) => { if (c.f === f && !r.no.includes('c' + i)) { const h = find(d, c.q, c.p); out.push({ id: r.p.r + '/c' + i, key: 'c' + i, r, f, note: c, ...(h ? { from: h[0], to: h[1] } : { lost: true }) }); } });
  }
  const o = { title: 0, brief: 1, body: 2 }; return out.sort((a, b) => o[a.f] - o[b.f] || (a.from ?? a.near ?? 1e9) - (b.from ?? b.near ?? 1e9));
}
function drawn(f, doc) {
  if (!cur || !mine().length) return DecorationSet.empty; const d = [];
  for (const x of items(f, doc)) {
    if (x.lost) continue; const on = x.id === at ? ' tc-on' : '', a = { 'data-sug': x.id };
    if (x.note) { d.push(Decoration.inline(x.from, x.to, { ...a, class: 'tc-note' + on })); continue; }
    if (x.to > x.from) d.push(x.block ? Decoration.node(x.from, x.to, { ...a, class: 'tc-gone' + on }) : Decoration.inline(x.from, x.to, { ...a, class: 'tc-del' + on }));
    if (x.ins) d.push(Decoration.widget(x.to, () => { const n = document.createElement(x.block ? 'div' : 'ins'); n.className = 'tc-ins' + (x.block ? ' tc-block' : '') + on; n.dataset.sug = x.id; n.textContent = x.ins; return n; }, { side: 1, key: x.id + on + x.ins, ignoreSelection: true }));
  }
  return DecorationSet.create(doc, d);
}
function Suggested(f) { return Extension.create({ name: 'suggested', addProseMirrorPlugins: () => [new Plugin({ key: REV, state: { init: (_, s) => drawn(f, s.doc), apply: (tr, v) => tr.docChanged || tr.getMeta(REV) ? drawn(f, tr.doc) : v }, props: { decorations: s => REV.getState(s), handleClick(v, p, ev) { const n = ev.target.closest('[data-sug]'); if (n) { at = n.dataset.sug; redraw(); } return false; } } })] }); }
function redraw(go) { for (const f of ['title', 'brief', 'body']) ed(f).view.dispatch(ed(f).state.tr.setMeta(REV, true)); card(); if (go) { const n = document.querySelector('.tc-on'); if (n) n.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } }
const who = r => r.p.n || 'Your reader';
function card() {
  const box = $('rev'), rs = mine(); box.hidden = !rs.length || $('sheet').hidden; if (box.hidden) return;
  const l = items(), n = Math.max(0, l.findIndex(x => x.id === at)), x = l[n], cut = s => esc(s.length > 260 ? s.slice(0, 250) + '…' : s);
  $('revMsg').hidden = !rs.some(r => r.p.m); $('revMsg').textContent = rs.filter(r => r.p.m).map(r => who(r) + ': ' + r.p.m).join('\n\n');
  $('revNav').hidden = l.length < 2; $('revAll').hidden = l.filter(y => !y.note && !y.lost).length < 2;
  $('revYes').hidden = !x || x.note || x.lost; $('revNo').hidden = !x; $('revEnd').hidden = !!x;
  if (!x) { $('revWho').textContent = 'All done'; $('revText').innerHTML = '<p>You’ve been through everything from ' + esc([...new Set(rs.map(who))].join(' and ')) + '.</p>'; return; }
  $('revWho').textContent = who(x.r) + ' · ' + (n + 1) + ' of ' + l.length; $('revNo').textContent = x.note ? 'Done' : x.lost ? 'Dismiss' : 'Reject';
  const where = x.f === 'title' ? 'Title. ' : x.f === 'brief' ? 'Argument in brief. ' : '';
  $('revText').innerHTML = x.note ? '<p class="q">' + cut(x.note.q) + '</p><p>' + esc(x.note.t) + '</p>' :
    '<p>' + (where ? '<span class="aside">' + where + '</span>' : '') + (x.del === x.ins ? 'Change the formatting of “' + cut(x.del.trim()) + '”' : (x.del.trim() ? '<del>' + cut(x.del) + '</del> ' : '') + (x.ins.trim() ? '<ins>' + cut(x.ins) + '</ins>' : '') || 'A change of spacing') + '</p>' + (x.lost ? '<p class="aside">You’ve since changed this part, so it can’t be put in for you.</p>' : '');
}
function step(by) { const l = items(); if (!l.length) return; const n = l.findIndex(x => x.id === at); at = l[(Math.max(n, 0) + by + l.length) % l.length].id; redraw(true); }
function apply(tr, x) { if (x.nodes) tr.replaceWith(x.from, x.to, x.nodes); else tr.delete(x.from, x.to); }
function decide(yes) {
  const l = items(), n = Math.max(0, l.findIndex(x => x.id === at)), x = l[n]; if (!x) return; const next = l[n + 1] || l[n - 1];
  (yes ? x.r.yes : x.r.no).push(x.key); keepReviews(); at = next ? next.id : '';
  if (yes) { const v = ed(x.f).view, tr = v.state.tr; apply(tr, x); v.dispatch(tr); } redraw(true);
}
function decideAll() {
  for (const f of ['title', 'brief', 'body']) { const l = items(f).filter(x => !x.note && !x.lost); if (!l.length) continue; const v = ed(f).view, tr = v.state.tr; for (const x of l.reverse()) { x.r.yes.push(x.key); apply(tr, x); } v.dispatch(tr); }
  keepReviews(); at = ''; redraw();
}
async function receive(text) {
  let p; try { p = await unpack(await unseal(text, async id => { for (const x of essays) if (x.share && (await sharedPath(x.share.k)).slice(7, 31) === id) return x.share.k; })); } catch (x) { await ask({ title: 'That reply didn’t open', html: '<p>' + (x.message === 'none' ? 'There’s no reply link in that.' : x.message === 'key' ? 'It’s for a draft you’ve published, deleted or stopped sharing, so it can’t be unlocked. Ask them to open their link again and use Copy instead.' : 'Part of the link is missing, which can happen when a message shortens it. Copy the whole message and use Open a reply, or ask for it to be sent again.') + '</p>', buttons: [['OK', 'ok', 'main']] }); return false; }
  let e = null; for (const x of essays) if (x.share && (await sharedPath(x.share.k)).slice(7, 31) === p.d) e = x;
  e = e || essays.find(x => plain(x.title) === p.t);
  if (!e) { await ask({ title: 'Which essay is this?', html: '<p>' + esc(p.n || 'Your reader') + ' sent suggestions on “' + esc(p.t) + '”, which isn’t in your essays any more.</p>', buttons: [['OK', 'ok', 'main']] }); return false; }
  const id = idOf(e), old = reviews.find(r => r.p.r === p.r && r.id === id);
  // the same link opened twice carries on where it was; a newer one from the same person replaces it
  if (!old || JSON.stringify(old.p) !== JSON.stringify(p)) reviews = [...reviews.filter(r => r !== old), { id, p, no: [], yes: [] }];
  keepReviews(); if (cur) { flush(); cur = null; } history.replaceState(null, '', '#/' + id); route(); redraw(true); return true;
}
$('revYes').onclick = () => decide(true); $('revNo').onclick = () => decide(false); $('revPrev').onclick = () => step(-1); $('revNext').onclick = () => step(1);
$('revAll').onclick = async () => { const n = items().filter(x => !x.note && !x.lost).length; if (await ask({ title: 'Accept all ' + n + ' changes?', html: '<p>Comments stay until you’ve read them. Undo takes the changes back out.</p>', buttons: [['Cancel', ''], ['Accept all', 'yes', 'main']] }) === 'yes') decideAll(); };
$('revEnd').onclick = () => { reviews = reviews.filter(r => r.id !== cur.id); keepReviews(); redraw(); };
$('reply').onclick = () => { $('replyText').value = ''; $('replyBox').showModal(); }; $('replyNo').onclick = () => $('replyBox').close();
$('replyForm').onsubmit = ev => { ev.preventDefault(); $('replyBox').close(); receive($('replyText').value); };

/* ---------- wiring ---------- */
let loaded = false;
function route() {
  if (!loaded) return; // start() comes back here once the essays are in
  if (/^#[re]=/.test(location.hash)) { const h = location.hash; history.replaceState(null, '', '#'); receive(h).then(ok => { if (!ok) route(); }); return; }
  const id = decodeURIComponent((location.hash.match(/^#\/(.+)/) || [])[1] || '');
  if (cur && cur.id !== id) { flush(); cur = null; }
  if (!id) { show('home'); library(); window.scrollTo(0, 0); } else if (!cur) open(id);
}
function create(kind) { const id = 'new-' + Date.now().toString(36); work[id] = { e: { title: '', slug: '', date: today(), catchwords: '', brief: '', body: kind === 'case' ? PARTS : '', note: '', draft: true, ...(kind === 'case' ? { kind } : {}) }, base: null, at: Date.now() }; location.hash = '#/' + id; }
const grow = a => { a.style.height = 'auto'; a.style.height = a.scrollHeight + 2 + 'px'; };
async function start() {
  if (!token()) { show('gate'); return; }
  try { await pull(); } catch (x) { show('gate'); $('gateMsg').textContent = x.message; return; }
  loaded = true;
  // anything kept here that matches what's saved is finished with
  for (const id in work) { const s = essays.find(e => idOf(e) === id); if (s && same(s, work[id].e)) delete work[id]; } keepWork();
  route();
}
title = make($('title'), 'Title', 'Title', true, () => $('area').focus());
brief = make($('brief'), 'The argument in brief', 'Two or three sentences setting out what the essay argues.', true, () => focus(body, 'start'));
body = make($('body'), 'Essay', 'Start writing, or paste from Word or Google Docs.', false);

$('gateForm').onsubmit = async ev => { ev.preventDefault(); const v = $('tok').value.trim(); if (!v) return; memToken = v; $('gateMsg').textContent = ''; $('gateGo').disabled = true;
  try { await pull(); store.set('lws-editor.token', v); $('tok').value = ''; loaded = true; route(); } catch (x) { memToken = ''; $('gateMsg').textContent = x.code === 401 ? 'GitHub didn’t recognise that key. Copy it again and retry.' : x.message; } finally { $('gateGo').disabled = false; } };
$('new').onclick = () => create(); $('newCase').onclick = () => create('case');
$('out').onclick = async () => { const a = await ask({ title: 'Sign out?', html: '<p>Anything not saved stays on this device for when you sign back in.</p>', buttons: [['Stay', ''], ['Sign out', 'yes', 'main']] }); if (a === 'yes') { memToken = ''; store.del('lws-editor.token'); store.del('sveltia-cms.user'); show('gate'); } };
$('lists').onclick = ev => { if (ev.target.closest('[data-setup]')) { setup(); return; } const b = ev.target.closest('[data-mv]'); if (!b) return; document.querySelectorAll('[data-mv]').forEach(x => { x.disabled = true; }); move(b.dataset.id, +b.dataset.mv); };
$('tools').onmousedown = ev => { if (ev.target.closest('button')) ev.preventDefault(); };
$('tools').onclick = ev => { const b = ev.target.closest('[data-c]'); if (!b || b.disabled) return; if (b.dataset.c === 'link') doLink(); else CMDS[b.dataset.c].run(active.chain().focus()).run(); };
$('linkForm').onsubmit = ev => { ev.preventDefault(); setLink($('linkUrl').value.trim()); };
$('linkOff').onclick = () => setLink(''); $('linkNo').onclick = () => $('linkBox').close();
$('kinds').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.k) cur.e.kind = 'case'; else delete cur.e.kind; kindly(); changed(); };
$('modes').onclick = ev => { const b = ev.target.closest('button'); if (b) mode(b.dataset.m); };
$('area').oninput = ev => { area = ev.target.value.toUpperCase().replace(/\s[–—-]\s/g, ' '); changed(); };
$('area').onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('point').focus(); } };
$('point').onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); if (!addPoint()) focus(brief); } else if (ev.key === 'Backspace' && !ev.target.value && points.length) { points.pop(); drawPoints(); changed(); } };
$('point').onblur = addPoint;
$('note').oninput = ev => { grow(ev.target); changed(); };
$('date').onchange = ev => { if (!ev.target.value) return; cur.e.date = fromIso(ev.target.value); $('dateSay').textContent = ''; changed(); };
$('todayBtn').onclick = () => { cur.e.date = today(); $('date').value = toIso(cur.e.date); $('dateSay').textContent = ''; changed(); };
$('slug').oninput = changed; $('slug').onblur = ev => { ev.target.value = slugOf(ev.target.value); };
$('save').onclick = () => save(true); $('pub').onclick = () => save(false);
$('menuBtn').onclick = ev => { ev.stopPropagation(); const o = $('menu').hidden; $('menu').hidden = !o; $('menuBtn').setAttribute('aria-expanded', String(o)); };
const shut = () => { $('menu').hidden = true; $('menuBtn').setAttribute('aria-expanded', 'false'); };
document.addEventListener('click', shut);
$('mHide').onclick = async () => { const a = await ask({ title: 'Take this ' + noun(cur.e) + ' off the site?', html: '<p>It goes back to your drafts, and links to it stop working until you publish it again.</p>', buttons: [['Keep it up', ''], ['Take it off', 'yes', 'main']] }); if (a === 'yes') save(true); };
$('mUndo').onclick = async () => { const a = await ask({ title: 'Discard your changes?', html: '<p>The essay goes back to the last saved version.</p>', buttons: [['Keep them', ''], ['Discard', 'yes', 'main']] }); if (a === 'yes') drop(); };
$('mDel').onclick = async () => {
  const live = cur.base && !cur.base.draft, me = cur;
  const a = await ask({ title: 'Delete this ' + noun(me.e) + '?', html: '<p class="big">' + (ital(me.e.title) || 'Untitled') + '</p><p>' + (live ? 'It’ll come off the site as well.' : me.base ? 'It’ll be removed from your drafts.' : 'It’s only on this device, so it can’t be recovered.') + '</p>', buttons: [['Keep it', ''], ['Delete', 'yes', 'main']] });
  if (a !== 'yes') return;
  try { if (me.base && me.base.share) await putShared(me.base.share.k, null); if (me.base) await push(placeOf(me.base), 'Delete essay: ' + plain(me.base.title), l => l.filter(e => idOf(e) !== idOf(me.base))); delete work[me.id]; keepWork(); reviews = reviews.filter(r => r.id !== me.id); keepReviews(); cur = null; location.hash = ''; toast('Deleted'); } catch (x) { fail(x); }
};
$('useOther').onclick = drop;
$('share').onclick = openShare; $('shareGo').onclick = $('shareAgain').onclick = () => share(true); $('shareStop').onclick = () => share(false); $('shareDone').onclick = () => $('shareBox').close();
$('shareCopy').onclick = async () => { const u = $('shareUrl'); u.select(); try { await navigator.clipboard.writeText(u.value); $('shareCopy').textContent = 'Copied'; setTimeout(() => { $('shareCopy').textContent = 'Copy link'; }, 1800); } catch { $('shareSay').textContent = 'Press Ctrl or ⌘ C to copy it.'; } };
$('rail').onclick = ev => {
  const h = ev.target.closest('[data-pos]'), a = ev.target.closest('[data-to]'); if (!h && !a) return; ev.preventDefault(); mode('write');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  if (h) { const n = body.view.nodeDOM(+h.dataset.pos); if (n) n.scrollIntoView({ behavior: calm, block: 'start' }); return; }
  $(a.dataset.to).scrollIntoView({ behavior: calm, block: 'start' });
  const f = { pTitle: title, pBrief: brief, pBody: body }[a.dataset.to]; if (f) focus(f); else $({ pCatch: 'area', pNote: 'note', pDetails: 'date' }[a.dataset.to]).focus({ preventScroll: true });
};
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') shut();
  if (!cur || !(ev.metaKey || ev.ctrlKey) || document.querySelector('dialog[open]')) return;
  if (ev.key === 's') { ev.preventDefault(); if (!$('save').hidden) { if (dirty()) save(true); } else if (dirty()) save(false); }
  if (ev.key === 'k') { ev.preventDefault(); doLink(); }
});
window.addEventListener('hashchange', route);
window.addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
start();
