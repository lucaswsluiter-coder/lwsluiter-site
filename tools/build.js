// Builds the pages search engines can list: one per essay (writing/<slug>/),
// the Writing list (writing/), the Profile (profile/) and sitemap.xml, from data/essays.json, using the styles and rendering code in index.html.
// Run by .github/workflows/build.yml whenever an essay is published.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = path.join(__dirname, '..'), SITE = 'https://lwsluiter.au';
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const between = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); if (i < 0 || j < 0) throw new Error('missing ' + a); return html.slice(i + a.length, j); };
const style = between('<style>', '</style>');
const pure = between('/*<pure>*/', '/*</pure>*/');
const ESSAYS = [];
const fx = new Function('ESSAYS', 'HEAD', 'BODY', pure + '; return { esc: esc, plain: plain, essay: essay, norm: norm, writing: writing, about: about, home: home };')(ESSAYS, '/headshot.webp', '/portrait.webp');
const headerRaw = '<header class="site">' + between('<header class="site">', '</header>') + '</header>';
const headerFor = (k, dark) => headerRaw.replace('data-k="' + k + '"', 'data-k="' + k + '" aria-current="page"').replace('<header class="site">', dark ? '<header class="site dark">' : '<header class="site">');
const header = headerFor('writing');
const footer = '<footer>' + between('<footer>', '</footer>') + '</footer>';
const arrive = '<script>' + between('/*<arrive>*/', '/*</arrive>*/') + '</script>';
const curtain = '<div class="curtain" id="curtain" aria-hidden="true"></div><script>if (window.CL) document.getElementById(\'curtain\').textContent = CL;</script>';
const nav = '<script>' + between('/*<nav>*/', '/*</nav>*/') + '</script>';
const counter = (html.match(/<script data-goatcounter[^>]*><\/script>/) || [''])[0];
const icon = (html.match(/<link rel="(?:icon|apple-touch-icon)"[^>]*>/g) || []).join('');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/essays.json'), 'utf8'));
const essays = (data.essays || []).filter(e => e && e.title && !e.draft);
essays.forEach(e => ESSAYS.push(fx.norm(e)));
// One identity for Lucas on every page, matching the one on the homepage
const person = { '@type': 'Person', '@id': SITE + '/#lucas', name: 'Lucas William Sluiter', alternateName: ['Lucas Sluiter', 'Lucas W. Sluiter'], url: SITE + '/profile/', image: SITE + '/headshot.png', jobTitle: 'Law Clerk', alumniOf: { '@type': 'CollegeOrUniversity', name: 'Macquarie University' }, sameAs: ['https://www.linkedin.com/in/lucaswsluiter/'] };
const attr = s => fx.esc(s).replace(/\s+/g, ' ').trim();
// What Google shows for an essay: tools/search.json by web address, or the essay's own title and a shortened brief.
// The page heading, the link previews and the brief itself are never changed.
const SEARCH = JSON.parse(fs.readFileSync(path.join(__dirname, 'search.json'), 'utf8'));
// The few words under a case's name on the Writing page
ESSAYS.forEach(e => { e.topic = (SEARCH[e.s] || {}).topic || ''; e.name = (SEARCH[e.s] || {}).name || ''; });
const shorten = (s, n = 155) => { s = s.replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const cut = s.slice(0, n), end = cut.lastIndexOf('. '); return end > 70 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:–-]+$/, '') + '…'; };

const out = path.join(root, 'writing');
fs.rmSync(out, { recursive: true, force: true });
fs.rmSync(path.join(root, 'profile'), { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
// Case pages for students sit at /cases/<slug>/. They're listed on the Writing page, so /cases/ itself leads there.
fs.rmSync(path.join(root, 'cases'), { recursive: true, force: true });
const urls = [SITE + '/'];

// Link-preview cards, one per essay (needs Python with Pillow; without it the general card is used)
const cards = path.join(root, 'cards');
fs.rmSync(cards, { recursive: true, force: true });
if (ESSAYS.length) {
  const r = spawnSync('python3', [path.join(__dirname, 'card.py')], { input: JSON.stringify(ESSAYS.map(e => ({ s: e.s, t: e.t, d: e.k === 'case' ? '' : e.d, k: (e.c && e.c[0]) || '' }))), encoding: 'utf8' });
  console.log(r.status === 0 ? r.stdout.trim() : 'cards skipped: ' + String(r.stderr || r.error || '').trim().split('\n').pop());
}
const cardFor = s => fs.existsSync(path.join(cards, s + '.png')) ? SITE + '/cards/' + s + '.png' : SITE + '/og.png';


for (const e of ESSAYS) {
  const dir = e.k === 'case' ? 'cases' : 'writing', url = SITE + '/' + dir + '/' + e.s + '/', title = fx.plain(e.t), desc = fx.plain(e.brief || title), g = SEARCH[e.s] || {};
  const t = Date.parse(e.d + ' UTC'), iso = isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
  const ld = { '@context': 'https://schema.org', '@type': 'Article', headline: title, description: desc, url: url, mainEntityOfPage: url, image: cardFor(e.s),
    author: person, publisher: person, inLanguage: 'en-AU' };
  const trail = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Writing', SITE + '/writing/'], [title, url]].map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x[0], item: x[1] })) };
  if (e.c.length) ld.keywords = e.c.map(fx.plain).join(', ');
  if (iso) ld[e.k === 'case' ? 'dateModified' : 'datePublished'] = iso; // a case page only says when it was last updated
  const page = `<!DOCTYPE html>
<html lang="en-AU" class="wf">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${arrive}
<title>${attr(g.title || title + ' | Lucas William Sluiter')}</title>
<meta name="description" content="${attr(g.description || shorten(desc))}">
<meta name="author" content="Lucas William Sluiter">
<meta name="robots" content="max-snippet:-1, max-image-preview:large">
<meta name="generator" content="lwsluiter.au essay builder">
<link rel="canonical" href="${url}">
<link rel="alternate" type="application/rss+xml" title="Essays by Lucas William Sluiter" href="/feed.xml">
<meta property="og:type" content="article">
<meta property="og:title" content="${attr(title)}">
<meta property="og:description" content="${attr(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${cardFor(e.s)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="Lucas William Sluiter">
${iso ? '<meta property="article:' + (e.k === 'case' ? 'modified' : 'published') + '_time" content="' + iso + '">\n' : ''}<meta name="twitter:card" content="summary_large_image">
${icon}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify(trail).replace(/</g, '\\u003c')}</script>
<link rel="preload" href="/fonts/newsreader-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/newsreader-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<style>${style}</style>
</head>
<body class="pg-essay">
${curtain}
${header}
<main id="view">${fx.essay(e)}</main>
${footer}
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script>
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('.paras .n'); if (!b) return;
  var n = b.getAttribute('data-p'), url = location.href.split('#')[0] + '#p' + n, t = document.getElementById('toast');
  [].forEach.call(document.querySelectorAll('.paras li.hit'), function (x) { x.classList.remove('hit'); }); b.parentNode.classList.add('hit');
  var done = function (ok) { if (!ok) history.replaceState(null, '', url); t.textContent = ok ? 'Link to paragraph ' + n + ' copied' : 'The link to paragraph ' + n + ' is now in the address bar'; t.classList.add('on'); setTimeout(function () { t.classList.remove('on'); }, 1800); };
  try { navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); }); } catch (err) { done(false); }
});
</script>
${nav}
${counter}
</body>
</html>
`;
  fs.mkdirSync(path.join(root, dir, e.s), { recursive: true });
  fs.writeFileSync(path.join(root, dir, e.s, 'index.html'), page);
  urls.push(url);
  console.log('built', '/' + dir + '/' + e.s + '/');
  // an essay given a short address keeps its long one working
  if (e.long && e.long !== e.s && !ESSAYS.some(x => x.s === e.long)) {
    fs.mkdirSync(path.join(root, dir, e.long), { recursive: true });
    fs.writeFileSync(path.join(root, dir, e.long, 'index.html'), `<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${attr(title)}</title><link rel="canonical" href="${url}"><meta http-equiv="refresh" content="0; url=/${dir}/${e.s}/"><script>location.replace('/${dir}/${e.s}/' + location.hash)</script></head><body><a href="/${dir}/${e.s}/">${attr(title)}</a></body></html>\n`);
  }
}
// The Writing list and the Profile as pages of their own
function simplePage(o) {
  const url = SITE + o.path;
  return `<!DOCTYPE html>
<html lang="en-AU" class="wf">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${arrive}
<title>${attr(o.title)}</title>
<meta name="description" content="${attr(o.desc)}">
<meta name="author" content="Lucas William Sluiter">
<meta name="robots" content="max-snippet:-1, max-image-preview:large">
<link rel="canonical" href="${url}">
<link rel="alternate" type="application/rss+xml" title="Essays by Lucas William Sluiter" href="/feed.xml">
<meta property="og:type" content="${o.type || 'website'}">
<meta property="og:title" content="${attr(o.title)}">
<meta property="og:description" content="${attr(o.desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="Lucas William Sluiter">
<meta name="twitter:card" content="summary_large_image">
${icon}
${o.ld ? '<script type="application/ld+json">' + JSON.stringify(o.ld).replace(/</g, '\\u003c') + '</script>\n' : ''}<link rel="preload" href="/fonts/newsreader-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/newsreader-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<style>${style}</style>
</head>
<body class="${o.cls}">
${curtain}
${o.header}
<main id="view">${o.main}</main>
${footer}
${o.script || ''}${nav}
${counter}
</body>
</html>
`;
}
// The menu bar turns navy while it's over a navy section
const darkBar = `<script>
(function () { var h = document.querySelector('header.site');
  function f() { var d = false; [].forEach.call(document.querySelectorAll('.dk'), function (s) { var q = s.getBoundingClientRect(); if (q.top <= 30 && q.bottom > 30) d = true; }); h.classList.toggle('dark', d); }
  f(); window.addEventListener('scroll', f, { passive: true }); window.addEventListener('resize', f); })();
</script>
`;
fs.writeFileSync(path.join(out, 'index.html'), simplePage({ path: '/writing/', cls: 'pg-writing', header: headerFor('writing', true), main: fx.writing(), script: darkBar,
  title: 'Australian law cases explained, and essays | Lucas Sluiter', desc: 'Lucas Sluiter explains the cases and sections that come up in an Australian law degree, and writes essays on law, finance and technology.',
  ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Writing', url: SITE + '/writing/', author: person, hasPart: ESSAYS.map(e => ({ '@type': 'Article', headline: fx.plain(e.t), url: SITE + (e.k === 'case' ? '/cases/' : '/writing/') + e.s + '/', author: { '@id': SITE + '/#lucas' } })) } }));
fs.mkdirSync(path.join(root, 'profile'), { recursive: true });
fs.writeFileSync(path.join(root, 'profile', 'index.html'), simplePage({ path: '/profile/', cls: 'pg-about', type: 'profile', header: headerFor('about', true), main: fx.about(),
  title: 'Lucas Sluiter | Law Clerk and law student, Sydney', desc: 'Lucas William Sluiter is a Law Clerk in Norwest and a Bachelor of Laws student at Macquarie University, with an interest in commercial disputes and finance.',
  ld: { '@context': 'https://schema.org', '@type': 'ProfilePage', url: SITE + '/profile/', mainEntity: person },
  script: darkBar }));
urls.splice(1, 0, SITE + '/writing/', SITE + '/profile/');
console.log('built /writing/ and /profile/');
if (ESSAYS.some(e => e.k === 'case')) fs.writeFileSync(path.join(root, 'cases', 'index.html'), `<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Cases</title><link rel="canonical" href="${SITE}/writing/"><meta http-equiv="refresh" content="0; url=/writing/#cases"><script>location.replace('/writing/#cases')</script></head><body><a href="/writing/#cases">Cases</a></body></html>\n`);
fs.writeFileSync(path.join(root, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map(u => { const c = ESSAYS.find(e => e.k === 'case' && u.endsWith('/cases/' + e.s + '/')), t = c && Date.parse(c.d + ' UTC'); return '  <url><loc>' + u + '</loc>' + (t ? '<lastmod>' + new Date(t).toISOString().slice(0, 10) + '</lastmod>' : '') + '</url>'; }).join('\n') + '\n</urlset>\n');
console.log('sitemap:', urls.length, 'addresses');

// RSS feed, so readers can subscribe
const items = ESSAYS.map(e => { const u = SITE + (e.k === 'case' ? '/cases/' : '/writing/') + e.s + '/', t = Date.parse(e.d + ' UTC');
  return '<item><title>' + attr(fx.plain(e.t)) + '</title><link>' + u + '</link><guid isPermaLink="true">' + u + '</guid>' + (isNaN(t) || e.k === 'case' ? '' : '<pubDate>' + new Date(t).toUTCString() + '</pubDate>') + '<description>' + attr(fx.plain(e.brief)) + '</description></item>'; });
fs.writeFileSync(path.join(root, 'feed.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>\n<title>Lucas William Sluiter</title>\n<link>' + SITE + '/writing/</link>\n<atom:link href="' + SITE + '/feed.xml" rel="self" type="application/rss+xml"/>\n<description>Essays on law, finance and technology.</description>\n<language>en-au</language>\n' + items.join('\n') + '\n</channel></rss>\n');
console.log('feed:', items.length, 'essays');

// The homepage, filled in so that search engines and AI tools can read it without running scripts
{
  const p = path.join(root, 'index.html'), was = fs.readFileSync(p, 'utf8'), now = was.replace(/<main id="view">[\s\S]*?<\/main>/, () => '<main id="view">' + fx.home() + '</main>');
  if (!/<h1/.test(now.slice(now.indexOf('<main'), now.indexOf('</main>')))) throw new Error('the homepage came out empty');
  if (now !== was) fs.writeFileSync(p, now);
  console.log('filled in the homepage');
}
