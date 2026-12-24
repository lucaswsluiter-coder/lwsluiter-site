// The essay text format, shared with the renderer in /index.html (see ital and parseBody there):
// *italics*, **bold**, [words](https://address), "## heading", "> quotation", "- point", "1. point", blank line between paragraphs.
const TOKEN = /(\*{1,3})|\[((?:[^\[\]]|\[[^\[\]]*\])+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g;

export function parseInline(src, allowBold = true) {
  const toks = [];
  const walk = (s, href) => {
    let at = 0;
    for (const m of s.matchAll(TOKEN)) {
      if (m.index > at) toks.push({ text: s.slice(at, m.index), href });
      if (m[1]) toks.push({ stars: m[1].length, href });
      else walk(m[2], m[3]);
      at = m.index + m[0].length;
    }
    if (at < s.length) toks.push({ text: s.slice(at), href });
  };
  walk(String(src || ''), null);
  let b = false, i = false, lb = 0, li = 0;
  toks.forEach(t => { if (t.stars > 1) lb++; if (t.stars && t.stars !== 2) li++; });
  const out = [];
  const add = (text, href) => {
    const marks = [];
    if (href) marks.push({ type: 'link', attrs: { href } });
    if (b && allowBold) marks.push({ type: 'bold' });
    if (i) marks.push({ type: 'italic' });
    const last = out[out.length - 1];
    if (last && JSON.stringify(last.marks) === JSON.stringify(marks)) last.text += text; else out.push({ type: 'text', text, marks });
  };
  for (const t of toks) {
    if (t.text) { add(t.text, t.href); continue; }
    let raw = '';
    if (t.stars > 1) { lb--; if (b || lb) b = !b; else raw += '**'; }
    if (t.stars !== 2) { li--; if (i || li) i = !i; else raw += '*'; }
    if (raw) add(raw, t.href);
  }
  return out;
}

export function writeInline(nodes) {
  let out = '', b = false, i = false, href = null;
  const to = (nb, ni) => { const n = (nb !== b ? 2 : 0) + (ni !== i ? 1 : 0); out += '*'.repeat(n); b = nb; i = ni; };
  const link = h => { if (h === href) return; to(false, false); if (href) out += '](' + href + ')'; if (h) out += '['; href = h; };
  for (const n of nodes || []) {
    if (n.type !== 'text') continue;
    const has = t => (n.marks || []).find(m => m.type === t), l = has('link');
    link(l ? l.attrs.href.replace(/[()*\s]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')) : null);
    to(!!has('bold'), !!has('italic'));
    out += n.text.replace(/[\n\u00a0]/g, ' ');
  }
  link(null); to(false, false);
  return out;
}

const para = t => { const c = parseInline(t); return c.length ? { type: 'paragraph', content: c } : { type: 'paragraph' }; };
export const inlineDoc = t => ({ type: 'doc', content: [para(t)] });
export const writeInlineDoc = d => (d.content || []).map(p => writeInline(p.content)).join(' ').trim();

const KINDS = [['orderedList', /^\d+[.)]\s+/], ['bulletList', /^[-•]\s+/], ['blockquote', /^>\s*/]];
export function parseBody(src) {
  const out = [];
  for (const chunk of String(src || '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const fig = lines.length === 1 && lines[0].match(/^\[\[figure:([\w-]+)\]\]$/); if (fig) { out.push({ type: 'figure', attrs: { name: fig[1] } }); continue; }
    if (lines.length === 1 && /^##\s+/.test(lines[0])) { out.push({ type: 'heading', attrs: { level: 2 }, content: parseInline(lines[0].replace(/^##\s+/, ''), false) }); continue; }
    const kind = KINDS.find(k => lines.every(l => k[1].test(l)));
    if (!kind) { out.push(para(lines.join(' '))); continue; }
    const items = lines.map(l => para(l.replace(kind[1], ''))).filter(p => p.content);
    if (items.length) out.push({ type: kind[0], content: kind[0] === 'blockquote' ? items : items.map(p => ({ type: 'listItem', content: [p] })) });
  }
  return { type: 'doc', content: out.length ? out : [{ type: 'paragraph' }] };
}
export function writeBody(doc) {
  const text = n => writeInline(n.content).trim(), out = [];
  for (const n of doc.content || []) {
    if (n.type === 'paragraph') out.push(text(n));
    else if (n.type === 'figure') out.push('[[figure:' + n.attrs.name + ']]');
    else if (n.type === 'heading') { const t = text(n); if (t) out.push('## ' + t); }
    else {
      const rows = (n.content || []).map(c => c.type === 'listItem' ? (c.content || []).map(text).join(' ').trim() : text(c)).filter(Boolean);
      out.push(rows.map((r, i) => (n.type === 'orderedList' ? (i + 1) + '. ' : n.type === 'bulletList' ? '- ' : '> ') + r).join('\n'));
    }
  }
  return out.filter(Boolean).join('\n\n');
}

// Text pasted from Word, Google Docs or a web page, reduced to what the site can show
export function cleanPaste(html, oneLine) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  d.querySelectorAll('style,script,meta,title,img,sup > a[href^="#_ftn"]').forEach(n => n.remove());
  d.querySelectorAll('b[id^="docs-internal-guid"], b[style*="font-weight:normal"], b[style*="font-weight: normal"]').forEach(n => n.replaceWith(...n.childNodes));
  d.querySelectorAll('a[href^="#"], a:not([href])').forEach(n => n.replaceWith(...n.childNodes));
  d.querySelectorAll('h1,h3,h4,h5,h6').forEach(n => { const h = d.createElement('h2'); h.append(...n.childNodes); n.replaceWith(h); });
  // Word marks lists as paragraphs with a hand-made bullet or number
  d.querySelectorAll('p[class*="MsoListParagraph"], p[style*="mso-list"]').forEach(p => {
    let mark = '';
    p.querySelectorAll('span[style*="mso-list"]').forEach(s => { if (/ignore/i.test(s.getAttribute('style'))) { mark += s.textContent; s.remove(); } });
    if (!mark.trim()) return;
    const tag = /^[\s(]*[\da-z]{1,4}[.)]/i.test(mark) ? 'OL' : 'UL', prev = p.previousElementSibling, li = d.createElement('li');
    const list = prev && prev.tagName === tag && prev.dataset.w ? prev : d.createElement(tag);
    if (!list.dataset.w) { list.dataset.w = '1'; p.before(list); }
    li.append(...p.childNodes); list.append(li); p.remove();
  });
  // lists here have one level, so points under a point follow on after it
  [...d.querySelectorAll('li ul, li ol, ul > ul, ol > ol, ul > ol, ol > ul')].reverse().forEach(l => { const li = l.closest('li') || l.previousElementSibling; if (li) li.after(...l.children); l.remove(); });
  if (oneLine) {
    [...d.querySelectorAll('p,div,h2,li,blockquote,ul,ol,br,table,tr,td')].reverse().forEach(n => { n.after(' '); n.replaceWith(...n.childNodes); });
    return '<p>' + d.body.innerHTML.trim() + '</p>';
  }
  return d.body.innerHTML;
}
