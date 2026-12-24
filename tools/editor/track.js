// Tracked changes. Nothing is recorded keystroke by keystroke: a change is the difference between two versions of the
// essay, worked out paragraph by paragraph, then word by word. That survives undo, pasting and editing on both sides.
import { parseBody, writeBody, inlineDoc, writeInlineDoc } from './format.js';

/* ---------- words ---------- */
const WORD = /\s+|[\p{L}\p{N}’']+|./gu;
const markKey = n => n.marks.map(m => m.type.name + (m.attrs.href || '')).sort().join();
function tokens(block) {
  const out = [];
  block.forEach((n, off) => { if (n.isText) for (const m of n.text.matchAll(WORD)) out.push({ t: m[0], k: markKey(n), from: off + m.index, to: off + m.index + m[0].length }); });
  return out;
}
const eq = (a, b) => a.t === b.t && a.k === b.k;
const eqAll = (a, b) => a.length === b.length && a.every((x, i) => eq(x, b[i]));
const textOf = l => l.map(x => x.t).join('');
// for each word of a, where it is in b, or -1
function matched(a, b) {
  const map = new Array(a.length).fill(-1); let s = 0, x = a.length, y = b.length;
  while (s < x && s < y && eq(a[s], b[s])) { map[s] = s; s++; }
  while (x > s && y > s && eq(a[x - 1], b[y - 1])) { x--; y--; map[x] = y; }
  const n = x - s, m = y - s;
  if (n && m && n * m < 4e6) {
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = eq(a[s + i], b[s + j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) if (eq(a[s + i], b[s + j])) { map[s + i] = s + j; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  // a stray "the" or space left standing between two changes reads as noise, so it joins them
  for (let i = s; i < x;) {
    if (map[i] < 0) { i++; continue; }
    let e = i + 1; while (e < x && map[e] === map[e - 1] + 1) e++;
    const before = i > 0 && !(map[i - 1] === map[i] - 1 && map[i - 1] >= 0), after = e < a.length && !(map[e] === map[e - 1] + 1);
    if (before && after && textOf(a.slice(i, e)).replace(/[^\p{L}\p{N}]/gu, '').length < 4) for (let k = i; k < e; k++) map[k] = -1;
    i = e;
  }
  return map;
}
// the stretches that differ: words i to j of a became words p to q of b
function edits(a, b) {
  const map = matched(a, b), out = []; let i = 0, p = 0;
  while (i < a.length || p < b.length) {
    if (i < a.length && map[i] === p) { i++; p++; continue; }
    let j = i; while (j < a.length && map[j] < 0) j++;
    const q = j < a.length ? map[j] : b.length; out.push({ i, j, p, q }); i = j; p = q;
  }
  return out;
}

/* ---------- paragraphs ---------- */
const bag = s => { const o = {}; let n = 0; for (const w of s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []) { o[w] = (o[w] || 0) + 1; n++; } return { o, n }; };
export function alike(a, b) { if (a === b) return 1; const x = bag(a), y = bag(b); let c = 0; for (const w in x.o) if (Object.hasOwn(y.o, w)) c += Math.min(x.o[w], y.o[w]); return x.n + y.n ? 2 * c / (x.n + y.n) : 0; }
// lines two lists of paragraphs up: [i, j] pairs, with null where one side has no partner
function align(A, B) {
  let s = 0, x = A.length, y = B.length; const head = [], tail = [];
  while (s < x && s < y && A[s] === B[s]) { head.push([s, s]); s++; }
  while (x > s && y > s && A[x - 1] === B[y - 1]) { x--; y--; tail.unshift([x, y]); }
  const n = x - s, m = y - s, S = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), W = [];
  for (let i = n - 1; i >= 0; i--) { W[i] = []; for (let j = m - 1; j >= 0; j--) { const a = alike(A[s + i], B[s + j]); W[i][j] = A[s + i] === B[s + j] ? 1.5 : a > .4 || (n === 1 && m === 1 && a > .15) ? a : -9; S[i][j] = Math.max(S[i + 1][j], S[i][j + 1], S[i + 1][j + 1] + W[i][j]); } }
  const mid = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && S[i][j] === S[i + 1][j + 1] + W[i][j]) mid.push([s + i++, s + j++]);
    else if (i < n && (j >= m || S[i][j] === S[i + 1][j])) mid.push([s + i++, null]); else mid.push([null, s + j++]);
  }
  return [...head, ...mid, ...tail];
}

/* ---------- fields: the title and brief are one paragraph each, the body is many ---------- */
export const split = (f, text) => f === 'body' ? writeBody(parseBody(text)).split('\n\n').filter(Boolean) : [text || ''];
const str = (f, node) => f === 'body' ? writeBody({ content: [node.toJSON()] }) : writeInlineDoc({ content: [node.toJSON()] });
const cache = new Map();
function nodeOf(schema, f, s) { const key = f + s; let m = cache.get(schema); if (!m) cache.set(schema, m = new Map()); if (!m.has(key)) { if (m.size > 400) m.clear(); m.set(key, schema.nodeFromJSON(f === 'body' ? parseBody(s) : inlineDoc(s)).firstChild); } return m.get(key); }
function blocks(f, doc) { const out = []; doc.forEach((node, pos) => { const s = str(f, node); if (s || f !== 'body') out.push({ node, pos, s }); }); return out; }
const shape = n => n.isTextblock ? n.type.name : n.type.name + '(' + n.content.content.map(shape).join() + ')';
const leaves = (n, at = 0) => { if (n.isTextblock) return [{ n, at: at + 1 }]; const out = []; n.forEach((c, off) => out.push(...leaves(c, at + 1 + off))); return out; };
const wordsOf = n => n.type.name === 'figure' ? '[Figure: ' + n.attrs.name + ']' : n.textBetween(0, n.content.size, ' / ');

/* ---------- what a reader sees while suggesting ---------- */
// marks: { ins: [from, to], insBlock: [from, to], del: [at, text], delBlock: [at, text] }; n is how many changes that makes
export function against(f, base, doc) {
  const out = [], B = blocks(f, doc), A = base; let end = 0;
  for (const [i, j] of align(A, B.map(b => b.s))) {
    if (i === null) { const b = B[j]; end = b.pos + b.node.nodeSize; out.push({ insBlock: [b.pos, end] }); continue; }
    const old = nodeOf(doc.type.schema, f, A[i]);
    if (j === null) { out.push({ delBlock: [end, wordsOf(old)] }); continue; }
    const b = B[j]; end = b.pos + b.node.nodeSize; if (A[i] === b.s) continue;
    if (shape(old) !== shape(b.node)) { out.push({ delBlock: [b.pos, wordsOf(old)], insBlock: [b.pos, end] }); continue; }
    const L = leaves(b.node, b.pos);
    leaves(old).forEach((o, k) => {
      const x = tokens(o.n), y = tokens(L[k].n);
      for (const e of edits(x, y)) {
        const at = L[k].at + (e.p < y.length ? y[e.p].from : y.length ? y[y.length - 1].to : 0), c = {};
        if (e.j > e.i) c.del = [at, textOf(x.slice(e.i, e.j))];
        if (e.q > e.p) c.ins = [at, L[k].at + y[e.q - 1].to];
        out.push(c);
      }
    });
  }
  return out;
}
// the same changes as something that can be sent: old and new wording for each paragraph touched
export function collect(f, base, text) {
  const now = split(f, text), out = []; let last = '', added = '';
  for (const [i, j] of align(base, now)) {
    if (i === null) { out.push({ f, n: now[j], a: added, b: last }); added = now[j]; continue; }
    if (j === null) out.push({ f, o: base[i] }); else if (base[i] !== now[j]) out.push({ f, o: base[i], n: now[j] });
    last = base[i]; added = '';
  }
  return out;
}

/* ---------- what Lucas sees: each suggestion placed in the essay as it stands now ---------- */
const nearest = (B, s, floor = .5) => { let hit = null, top = floor; for (const b of B) { const a = alike(b.s, s); if (a > top) { top = a; hit = b; } } return hit; };
// items: { key, f, from, to, nodes, del, ins, block } or, if the words it touched have since changed, { key, f, lost, del, ins }
export function place(f, ops, doc) {
  const B = blocks(f, doc), S = doc.type.schema, out = [];
  ops.forEach((op, k) => {
    if (op.f !== f) return;
    const old = 'o' in op ? nodeOf(S, f, op.o) : null, neu = 'n' in op ? nodeOf(S, f, op.n) : null, key = k + '.';
    if (!old) {
      if (!neu || B.some(b => b.s === op.n)) return;
      const by = (op.a && B.find(b => b.s === op.a)) || (op.b && (B.find(b => b.s === op.b) || nearest(B, op.b))), at = by ? by.pos + by.node.nodeSize : op.b ? doc.content.size : 0;
      out.push({ key, f, from: at, to: at, nodes: neu, del: '', ins: wordsOf(neu), block: true }); return;
    }
    const exact = B.find(b => b.s === op.o), b = exact || (neu && B.find(x => x.s === op.n)) || (f === 'body' ? nearest(B, op.o) || (neu && nearest(B, op.n)) : B[0]);
    if (!neu) { if (exact) out.push({ key, f, from: b.pos, to: b.pos + b.node.nodeSize, nodes: null, del: wordsOf(old), ins: '', block: true }); else if (b) out.push({ key, f, lost: true, del: wordsOf(old), ins: '', near: b.pos }); return; }
    if (!exact && b && b.s === op.n) return;
    if (!b || shape(old) !== shape(neu) || shape(old) !== shape(b.node)) {
      out.push(exact ? { key, f, from: b.pos, to: b.pos + b.node.nodeSize, nodes: neu, del: wordsOf(old), ins: wordsOf(neu), block: true } : { key, f, lost: true, del: wordsOf(old), ins: wordsOf(neu), near: b ? b.pos : 0 }); return;
    }
    const N = leaves(neu), C = leaves(b.node, b.pos);
    leaves(old).forEach((o, l) => {
      const x = tokens(o.n), y = tokens(N[l].n), z = tokens(C[l].n), map = matched(x, z);
      edits(x, y).forEach((e, h) => {
        const L = e.i ? map[e.i - 1] : -1, R = e.j < x.length ? map[e.j] : z.length, was = x.slice(e.i, e.j), now = y.slice(e.p, e.q), it = { key: key + l + '.' + h, f, del: textOf(was), ins: textOf(now) };
        const seg = (e.i && L < 0) || R < 0 || R <= L ? null : z.slice(L + 1, R);
        if (seg && eqAll(seg, now)) return;
        if (!seg || !eqAll(seg, was)) { out.push({ ...it, lost: true, near: b.pos }); return; }
        const from = C[l].at + (seg.length ? seg[0].from : L >= 0 ? z[L].to : 0), to = seg.length ? C[l].at + seg[seg.length - 1].to : from;
        out.push({ ...it, from, to, nodes: now.length ? N[l].n.content.cut(now[0].from, now[now.length - 1].to) : null });
      });
    });
  });
  return out;
}
// where a comment belongs now, from the words it was attached to
export function find(doc, q, before) {
  let hit = null; if (!q) return hit;
  for (const want of [before + q, q]) { doc.descendants((n, pos) => { if (hit || !n.isTextblock) return !hit; const i = n.textContent.indexOf(want); if (i > -1) hit = [pos + 1 + i + want.length - q.length, pos + 1 + i + want.length]; return false; }); if (hit) break; }
  return hit;
}

/* ---------- the reply link ---------- */
const run = async (bytes, S) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(S)).arrayBuffer());
const sum = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 4).map(x => x.toString(16).padStart(2, '0')).join('');
export async function pack(o) {
  const raw = new TextEncoder().encode(JSON.stringify(o)), zip = 'CompressionStream' in window, u = zip ? await run(raw, new CompressionStream('deflate-raw')) : raw; let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  const d = (zip ? 'z' : 'p') + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''); return '#r=' + d.length.toString(36) + '.' + await sum(d) + '.' + d;
}
// The version sent through the email service is locked with the draft's own key, which the service never sees.
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), to64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''); };
const lock = (k, use) => crypto.subtle.importKey('raw', un64(k), 'AES-GCM', false, [use]);
export async function seal(k, id, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lock(k, 'encrypt'), new TextEncoder().encode(text))), u = new Uint8Array(12 + ct.length); u.set(iv); u.set(ct, 12);
  const d = to64(u); return '#e=' + id + '.' + d.length.toString(36) + '.' + await sum(d) + '.' + d;
}
// keyFor(id) gives the key of the draft it belongs to
export async function unseal(text, keyFor) {
  const m = /#e=([0-9a-f]{24})\.([0-9a-z]+)\.([0-9a-f]{8})\.(.+)/.exec(String(text).replace(/(^|[^e])=\r?\n/g, '$1').replace(/\s/g, '')); if (!m) return text;
  const n = parseInt(m[2], 36), d = m[4].slice(0, n); if (n > 4e5 || d.length < n || await sum(d) !== m[3]) throw new Error('cut');
  const k = await keyFor(m[1]); if (!k) throw new Error('key'); const u = un64(d);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, await lock(k, 'decrypt'), u.slice(12)));
}
// takes a link, or a whole message with a link in it, even if an email program has broken it across lines
export async function unpack(text) {
  const m = /#r=([0-9a-z]+)\.([0-9a-f]{8})\.(.+)/.exec(String(text).replace(/(^|[^r])=\r?\n/g, '$1').replace(/\s/g, '')); if (!m) throw new Error('none');
  const n = parseInt(m[1], 36), d = m[3].slice(0, n); if (n > 3e5 || d.length < n || await sum(d) !== m[2]) throw new Error('cut');
  const u = Uint8Array.from(atob(d.slice(1).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), o = JSON.parse(new TextDecoder().decode(d[0] === 'z' ? await run(u, new DecompressionStream('deflate-raw')) : u));
  const s = (v, max) => typeof v === 'string' ? v.slice(0, max) : '', F = ['title', 'brief', 'body'];
  return { d: s(o.d, 24), r: s(o.r, 24), t: s(o.t, 300), n: s(o.n, 60), m: s(o.m, 5000), at: s(o.at, 40),
    ops: (Array.isArray(o.ops) ? o.ops : []).slice(0, 500).filter(x => x && F.includes(x.f)).map(x => { const y = { f: x.f }; for (const k of ['o', 'n', 'a', 'b']) if (typeof x[k] === 'string') y[k] = x[k].slice(0, 20000); return y; }).filter(x => 'o' in x || 'n' in x),
    c: (Array.isArray(o.c) ? o.c : []).slice(0, 300).filter(x => x && F.includes(x.f)).map(x => ({ f: x.f, q: s(x.q, 5000), p: s(x.p, 40), t: s(x.t, 5000) })) };
}
