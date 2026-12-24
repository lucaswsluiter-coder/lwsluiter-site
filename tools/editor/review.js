// Suggesting changes to a shared draft. Loaded by /draft/index.html when a reader asks to; built into /draft/review.js.
// Nothing leaves the reader's device until they send the reply link themselves.
import { Editor, Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { parseBody, writeBody, inlineDoc, writeInlineDoc } from './format.js';
import { kit, kitProps } from './kit.js';
import { split, against, collect, pack, seal } from './track.js';

// Web3Forms key: a public stand-in for the address replies are emailed to. Emptied, readers send the link themselves.
const MAIL = '044b8b9c-c588-432c-b305-33ca955cead0';

const F = ['title', 'brief', 'body'], LABEL = { title: 'Title', brief: 'The argument in brief', body: 'Essay' };
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const KEY = new PluginKey('review');

window.LWSReview = function ({ e, id, key, plain }) {
  const slot = 'lws-review.' + id, read = () => { try { return JSON.parse(localStorage.getItem(slot)); } catch { return null; } };
  const was = read() || {}, start = was.base || Object.fromEntries(F.map(f => [f, e[f] || ''])), base = Object.fromEntries(F.map(f => [f, split(f, start[f])]));
  const me = { r: was.r || Math.random().toString(36).slice(2, 12), n: was.n || '', m: was.m || '' }, eds = {}; let active, ready = false, gone = false;

  /* page */
  const count = el('span', { id: 'state', role: 'status' }), undo = el('button', { type: 'button', className: 'btn quiet', textContent: 'Undo' }), sendB = el('button', { type: 'button', className: 'btn main', textContent: 'Send back' });
  const back = el('button', { type: 'button', className: 'back', textContent: '← Read it' }), aside = el('aside', { id: 'notes' }), pin = el('button', { type: 'button', className: 'btn main', id: 'pin', textContent: 'Comment', hidden: true });
  const main = el('main'); for (const f of F) { if (f === 'brief' && !start.brief) continue; main.append(el('section', {}, el('h2', { textContent: LABEL[f] }), el('div', { id: f, className: 'ed' }))); }
  const box = el('dialog'), toast = el('div', { id: 'toast', role: 'status' });
  document.body.className = 'rv'; document.body.replaceChildren(el('header', { className: 'top desk' }, el('div', { className: 'in' }, back, count, undo, sendB)),
    el('div', { id: 'rvhow' }, el('p', { innerHTML: '<b>Change anything you like.</b> Just type, as you would in Word, and I’ll see each change you’ve made. To leave a comment, select some words and press Comment.' })),
    el('div', { id: 'sheet' }, main, aside), pin, box, toast);

  /* marks */
  const deco = (f, doc, notes) => {
    const d = [], gap = (at, t, block) => Decoration.widget(at, () => el(block ? 'div' : 'del', { className: 'tc-del' + (block ? ' tc-block' : ''), textContent: t, contentEditable: 'false' }), { side: -1, key: at + t, ignoreSelection: true });
    const list = against(f, base[f], doc);
    for (const c of list) {
      if (c.del) d.push(gap(...c.del)); if (c.delBlock) d.push(gap(...c.delBlock, true));
      if (c.ins) d.push(Decoration.inline(...c.ins, { class: 'tc-ins' })); if (c.insBlock) d.push(Decoration.node(...c.insBlock, { class: 'tc-ins-block' }));
    }
    for (const n of notes) if (n.to > n.from) d.push(Decoration.inline(n.from, n.to, { class: 'tc-note', 'data-note': n.id }));
    return { notes, n: list.length, set: DecorationSet.create(doc, d) };
  };
  const Marks = f => Extension.create({ name: 'review', addProseMirrorPlugins: () => [new Plugin({ key: KEY,
    state: { init: (_, s) => deco(f, s.doc, []), apply(tr, v) { const to = tr.getMeta(KEY); if (!to && !tr.docChanged) return v; let notes = to || v.notes; if (tr.docChanged && !to) notes = notes.map(n => ({ ...n, from: tr.mapping.map(n.from, 1), to: tr.mapping.map(n.to, -1) })); return deco(f, tr.doc, notes); } },
    props: { decorations(s) { return KEY.getState(s).set; }, handleClick(v, pos, ev) { const n = ev.target.closest('[data-note]'); if (n) note(f, n.dataset.note); return false; } } })] });
  for (const f of F) {
    const at = document.getElementById(f); if (!at) continue; const one = f !== 'body';
    eds[f] = new Editor({ element: at, content: (was.docs && was.docs[f]) || (one ? inlineDoc(start[f]) : parseBody(start[f])), extensions: [...kit(one, '', () => {}), Marks(f)], editorProps: kitProps(LABEL[f], one),
      onFocus: () => { active = f; }, onSelectionUpdate: () => { active = f; tag(); }, onBlur: () => setTimeout(tag, 150), onUpdate: () => { keep(); draw(); } });
    if (was.notes && was.notes[f]) put(f, was.notes[f]);
  }
  ready = true;
  function put(f, notes) { eds[f].view.dispatch(eds[f].state.tr.setMeta(KEY, notes)); }
  const notesIn = f => eds[f] ? KEY.getState(eds[f].state).notes : [], changes = () => F.reduce((n, f) => n + (eds[f] ? KEY.getState(eds[f].state).n : 0), 0), all = () => F.flatMap(f => notesIn(f).map(n => ({ f, ...n })));
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const tally = () => { const c = changes(), n = all().length; return [c && plural(c, 'change'), n && plural(n, 'comment')].filter(Boolean).join(' and '); };
  let t; const keep = () => { clearTimeout(t); t = setTimeout(save, 300); };
  function save() { if (gone) return; clearTimeout(t); try { localStorage.setItem(slot, JSON.stringify({ base: start, ...me, docs: Object.fromEntries(F.filter(f => eds[f]).map(f => [f, eds[f].getJSON()])), notes: Object.fromEntries(F.map(f => [f, notesIn(f)])) })); } catch { say('This browser won’t keep a copy, so send your changes before you close the page.'); } }
  let tt; function say(m) { toast.textContent = m; toast.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('on'), 4000); }

  function draw() {
    if (!ready) return; const s = tally(); count.textContent = s ? s + ', kept on this device' : 'No changes yet'; count.dataset.s = s ? 'open' : 'done'; sendB.disabled = !s;
    aside.replaceChildren(...(all().length ? [el('h2', { textContent: 'Comments' })] : []), ...all().map(n => { const b = el('button', { type: 'button' }, el('q', { textContent: n.q.length > 90 ? n.q.slice(0, 88) + '…' : n.q }), el('span', { textContent: n.t })); b.onclick = () => note(n.f, n.id); return b; }));
  }
  // a Comment button appears under whatever is selected
  function tag() {
    const ed = eds[active], s = ed && ed.state.selection; if (!s || s.empty || !ed.view.hasFocus() || box.open) { pin.hidden = true; return; }
    const c = ed.view.coordsAtPos(s.to), h = document.querySelector('header.top').offsetHeight; pin.hidden = c.bottom < h || c.bottom > innerHeight; pin.style.left = Math.max(12, Math.min(innerWidth - 110, c.left - 40)) + 'px'; pin.style.top = Math.min(innerHeight - 48, c.bottom + 10) + 'px';
  }
  addEventListener('scroll', tag, { passive: true }); addEventListener('resize', tag);
  const btn = (label, cls, go) => { const b = el('button', { type: 'button', className: 'btn ' + cls, textContent: label }); b.onclick = go; return b; };
  function dialog(title, kids, btns) { box.replaceChildren(el('h2', { textContent: title }), ...kids, el('div', { className: 'btns' }, ...btns)); pin.hidden = true; if (!box.open) box.showModal(); }
  function note(f, id) {
    const s = eds[f].state.selection, old = id && notesIn(f).find(n => n.id === id), q = old ? old.q : eds[f].state.doc.textBetween(s.from, s.to, ' ').trim(); if (!q) return;
    const range = [s.from, s.to], area = el('textarea', { rows: 4, value: old ? old.t : '' }); area.setAttribute('aria-label', 'Your comment');
    const done = () => { const v = area.value.trim(); if (!v) { area.focus(); return; } put(f, old ? notesIn(f).map(n => n.id === id ? { ...n, t: v } : n) : [...notesIn(f), { id: Math.random().toString(36).slice(2, 9), from: range[0], to: range[1], q, t: v }]); eds[f].commands.setTextSelection(range[1]); box.close(); keep(); draw(); };
    dialog(old ? 'Your comment' : 'Add a comment', [el('p', { className: 'big', textContent: q.length > 160 ? q.slice(0, 158) + '…' : q }), area], [...(old ? [btn('Delete', 'quiet', () => { put(f, notesIn(f).filter(n => n.id !== id)); box.close(); keep(); draw(); })] : []), btn('Cancel', 'quiet', () => box.close()), btn(old ? 'Save' : 'Add comment', 'main', done)]);
    area.focus();
  }
  pin.onmousedown = ev => ev.preventDefault(); pin.onclick = () => note(active);
  undo.onmousedown = ev => ev.preventDefault(); undo.onclick = () => { const ed = eds[active] || eds.body; ed.commands.undo(); };
  back.onclick = () => { save(); location.reload(); };

  /* sending */
  const text = f => eds[f] ? f === 'body' ? writeBody(eds[f].getJSON()) : writeInlineDoc(eds[f].getJSON()) : start[f];
  const reply = async locked => { const r = await pack({ d: id, r: me.r, t: plain(start.title), n: me.n, m: me.m, at: new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long' }), ops: F.filter(f => eds[f]).flatMap(f => collect(f, base[f], text(f))),
    c: all().map(n => { const a = eds[n.f].state.doc.resolve(n.from), s = a.parent.textBetween(0, a.parentOffset, ' '); return { f: n.f, q: n.q, p: s.slice(-24), t: n.t }; }) }); return location.origin + '/admin/' + (locked ? await seal(key, id, r) : r); };
  sendB.onclick = () => {
    const name = el('input', { value: me.n, autocomplete: 'given-name', maxLength: 60 }), msg = el('textarea', { rows: 3, value: me.m }), out = el('p', { className: 'say' });
    const got = async () => { me.n = name.value.trim(); me.m = msg.value.trim(); if (!me.n) { out.textContent = 'Add your name so I know who it’s from.'; name.focus(); return; } save(); return reply(); };
    const words = u => 'My suggestions on “' + plain(start.title) + '”: ' + u, sent = m => { out.textContent = m; };
    const copy = async (s, m) => { try { await navigator.clipboard.writeText(s); sent(m); return true; } catch { const a = el('textarea', { value: s, readOnly: true, rows: 3 }); out.replaceChildren('Copy this and send it to me:', a); a.select(); } };
    const phone = navigator.share && matchMedia('(pointer: coarse)').matches;
    const email = btn('Email it', 'quiet', async () => { const u = await got(); if (!u) return; const s = 'mailto:lucas@lwsluiter.au?subject=' + encodeURIComponent('Suggestions on “' + plain(start.title) + '”') + '&body='; const whole = encodeURIComponent(words(u));
      if (whole.length < 1700) { location.href = s + whole; return; } if (await copy(words(u), 'Copied. Paste it into the email that’s opening, then send it.')) location.href = s + encodeURIComponent('Paste here:\n\n'); });
    const go = phone ? btn('Send', 'main', async () => { const u = await got(); if (!u) return; try { await navigator.share({ text: words(u) }); sent('Thank you. You can change more and send it again, and the new one replaces this one.'); } catch (x) { if (x.name !== 'AbortError') copy(words(u), 'Copied. Paste it into a message to me.'); } })
      : btn('Copy reply', 'main', async () => { const u = await got(); if (u) copy(words(u), 'Copied. Paste it into a message to me. It’s a long link, which is normal: your changes are inside it.'); });
    // straight to Lucas's inbox: the service is given a name, a count and a locked link, not the essay or its title
    const post = MAIL && btn('Send', 'main', async () => {
      if (!(await got())) return; post.disabled = true; sent('Sending…');
      try {
        const r = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ access_key: MAIL, subject: me.n + ' sent back your draft', from_name: 'lwsluiter.au', name: me.n, message: tally() + '. Open them here:\n\n' + await reply(true) + '\n\nIf the link won’t open, copy this whole message into Open a reply on your essays page.' }) });
        if (!r.ok || !(await r.json()).success) throw 0; box.querySelector('.btns button').textContent = 'Close'; sent('Sent. Thank you. If you think of anything else, change it and send again.');
      } catch { sent('That didn’t go through. Press Copy instead and text or email it to me.'); }
      post.disabled = false;
    });
    const manual = btn('Copy instead', 'quiet', async () => { const u = await got(); if (u) copy(words(u), 'Copied. Paste it into a message to me. It’s a long link, which is normal: your changes are inside it.'); });
    dialog('Send back', [el('p', { textContent: 'You’ve made ' + tally() + '. ' + (MAIL ? 'This emails them straight to me.' : 'This puts them in a link, which you can text or email to me.') }), el('label', {}, 'Your name', name), el('label', {}, 'Anything else to say? (optional)', msg), out], [btn('Not yet', 'quiet', () => { me.n = name.value.trim(); me.m = msg.value.trim(); save(); box.close(); }), ...(MAIL ? [manual, post] : [email, go])]);
    if (!me.n) name.focus();
  };
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  draw(); scrollTo(0, 0);
};
