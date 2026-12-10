// Builds one real page per essay (writing/<slug>/index.html) and sitemap.xml
// from data/essays.json, using the styles and rendering code in index.html.
// Run by .github/workflows/build.yml whenever an essay is published.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), SITE = 'https://lwsluiter.au';
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const between = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); if (i < 0 || j < 0) throw new Error('missing ' + a); return html.slice(i + a.length, j); };
const style = between('<style>', '</style>');
const pure = between('/*<pure>*/', '/*</pure>*/');
const fx = new Function(pure + '; return { esc: esc, plain: plain, essay: essay, norm: norm };')();
const header = ('<header class="site">' + between('<header class="site">', '</header>') + '</header>')
  .replace('href="#/"', 'href="/"').replace('href="#/writing" data-k="writing"', 'href="/#/writing" aria-current="page"').replace('href="#/about"', 'href="/#/about"');
const footer = '<footer>' + between('<footer>', '</footer>') + '</footer>';
const icon = (html.match(/<link rel="icon"[^>]*>/) || [''])[0];
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/essays.json'), 'utf8'));
const essays = (data.essays || []).filter(e => e && e.title && !e.draft);
const attr = s => fx.esc(s).replace(/\s+/g, ' ').trim();

const out = path.join(root, 'writing');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const urls = [SITE + '/'];

for (const raw of essays) {
  const e = fx.norm(raw), url = SITE + '/writing/' + e.s + '/', title = fx.plain(e.t), desc = fx.plain(e.brief || title);
  const t = Date.parse(e.d + ' UTC'), iso = isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
  const ld = { '@context': 'https://schema.org', '@type': 'Article', headline: title, description: desc, url: url, mainEntityOfPage: url, image: SITE + '/og.png',
    author: { '@type': 'Person', name: 'Lucas William Sluiter', url: SITE + '/' }, publisher: { '@type': 'Person', name: 'Lucas William Sluiter' } };
  if (iso) ld.datePublished = iso;
  const page = `<!DOCTYPE html>
<html lang="en-AU" class="wf">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${attr(title)} | Lucas William Sluiter</title>
<meta name="description" content="${attr(desc)}">
<meta name="author" content="Lucas William Sluiter">
<meta name="generator" content="lwsluiter.au essay builder">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:title" content="${attr(title)}">
<meta property="og:description" content="${attr(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="Lucas William Sluiter">
${iso ? '<meta property="article:published_time" content="' + iso + '">\n' : ''}<meta name="twitter:card" content="summary_large_image">
${icon}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<link rel="preload" href="/fonts/newsreader-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/newsreader-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<style>${style}</style>
</head>
<body class="pg-essay">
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
</body>
</html>
`;
  fs.mkdirSync(path.join(out, e.s), { recursive: true });
  fs.writeFileSync(path.join(out, e.s, 'index.html'), page);
  urls.push(url);
  console.log('built', '/writing/' + e.s + '/');
}
// /writing/ itself sends visitors to the list of essays
fs.writeFileSync(path.join(out, 'index.html'), '<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Writing | Lucas William Sluiter</title><meta http-equiv="refresh" content="0; url=/#/writing"><script>location.replace("/#/writing")</script></head><body><a href="/#/writing">Writing</a></body></html>\n');
fs.writeFileSync(path.join(root, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map(u => '  <url><loc>' + u + '</loc></url>').join('\n') + '\n</urlset>\n');
console.log('sitemap:', urls.length, 'addresses');
