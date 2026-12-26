// Case pages for students (cases/<slug>/ and the list at cases/), built by tools/build.js.
// The words of each page are in tools/cases/<slug>.md, written the same way as an essay.
// live: false keeps a page off the menu, the sitemap and Google. Anyone with its link can still open it. Set it to true to publish.
const fs = require('fs'), path = require('path');
const CASES = [{
  s: 'chan-v-cresdon', live: false, date: '',
  t: '*Chan v Cresdon* explained', cite: ['(1989) 168 CLR 242', 'High Court of Australia'], subject: 'Property',
  brief: 'In *Chan v Cresdon Pty Ltd*, the landlord (Cresdon) had a five-year lease with Sarcourt that was never registered, and it cost Cresdon a claim for $28,877.70. When Sarcourt stopped paying, the Chans, who had guaranteed the rent ‘under this lease’, didn’t have to cover it. It’s the case to use when someone treats an equitable lease as though it’s identical to a legal one – because it isn’t.',
  title: 'Chan v Cresdon (1989) 168 CLR 242 explained: case summary',
  desc: 'A plain-English student guide to Chan v Cresdon: the facts, the decision, why the Chans didn’t have to pay Sarcourt’s rent, and how to use it in an exam.'
}];

const shop = '<svg data-at viewBox="0 0 120 92" aria-hidden="true"><path class="wall" d="M12 40v50h96V40"/><path class="roof" d="M16 3h88l13 25v12H3V28z"/><path class="door" d="M68 90V56h24v34"/><path class="pane" d="M26 56h30v20H26z"/></svg>';
const FIGS = {
  leases: f => {
    const row = [['signed', 'The one they signed', 'Never registered', 'Guaranteed', 'No legal lease', 'It was never registered'],
      ['filled', 'The one the law filled in', 'Ends on a month’s notice', 'Not guaranteed', 'A legal tenancy', 'From moving in and paying rent'],
      ['equity', 'The one equity might recognise', '<em>Walsh v Lonsdale</em>', 'Not guaranteed', 'An equitable lease', 'If a court would enforce the agreement']];
    return f.figure('One shop, three ‘leases’', 'The Chans guaranteed the first. Rent could only be owed under the second or the third.',
      '<div class="shops">' + row.map((r, i) => '<div class="' + r[0] + '"' + f.tip(r[4], r[5], r[1]) + ' style="--d:' + (i * .35).toFixed(2) + 's">' + shop + '<div><b>' + r[1] + '</b><span>' + r[2] + '</span><span class="g">' + r[3] + '</span></div></div>').join('') + '</div>',
      '<em>Chan v Cresdon Pty Ltd</em> (1989) 168 CLR 242.');
  },
  questions: f => {
    const row = [['Is the lease registered?', 'If not, there’s no legal lease.', '<em>Real Property Act</em> ss 41, 53'],
      ['Did the tenant move in and pay rent?', 'If so, there’s likely a month-to-month tenancy.', '<em>Conveyancing Act</em> s 127'],
      ['Would a court enforce the agreement?', 'If so, there may be an equitable lease as well.', '<em>Walsh v Lonsdale</em>'],
      ['What did the guarantor promise?', 'If it’s only ‘under this lease’, the rent likely isn’t covered.', '<em>Chan v Cresdon</em>']];
    return f.figure('Four questions, in this order', 'For any lease of more than three years with a guarantor',
      '<ol class="asks">' + row.map((r, i) => '<li style="--d:' + (i * .22).toFixed(2) + 's"><i aria-hidden="true">' + (i + 1) + '</i><div><b>' + r[0] + '</b><p>' + r[1] + '</p><span>' + r[2] + '</span></div></li>').join('') + '</ol>',
      'Both Acts are the New South Wales ones.');
  },
  amounts: f => {
    const row = [['Chan v Cresdon', 1989, 28877.70, 'High Court of Australia'], ['Ashton v Hunt', 1998, 104945.66, 'Queensland Court of Appeal'], ['PAR Recycling v Shoebill', 2025, 164924.96, 'Supreme Court of New South Wales']], max = row[2][2];
    const money = n => '$' + n.toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ',');
    return f.figure('What it’s cost landlords', 'What each one couldn’t get from the guarantor, because the lease was never registered',
      '<div class="sums">' + row.map((r, i) => '<div' + f.tip(money(r[2]), r[3], r[0] + ', ' + r[1]) + ' style="--d:' + (i * .25).toFixed(2) + 's"><span><em>' + r[0] + '</em>, ' + r[1] + '</span><i data-at style="width:' + (r[2] / max * 100).toFixed(2) + '%"></i><b>$' + Math.round(r[2]).toLocaleString('en-AU') + '</b></div>').join('') + '</div>',
      'Not adjusted for inflation. The 2025 amount includes interest. Sources: (1989) 168 CLR 242; [1998] QCA 308; [2025] NSWSC 274 at [457].');
  }
};

const CSS = `
  .case .brief { margin-top: 44px; } .case .body { margin: 52px 0 0 126px; max-width: 35em; }
  .case .body > h2 { margin: 2.1em 0 .55em; font-weight: 600; font-size: 25px; line-height: 1.25; letter-spacing: -.01em; } .case .body > h2:first-child { margin-top: 0; }
  .case .body > p { margin: 0 0 1.1em; text-wrap: pretty; } .case strong { font-weight: 600; }
  .case .body > ol, .case .body > ul { margin: 0 0 1.1em; padding-left: 1.5em; } .case .body > ol > li, .case .body > ul > li { padding-left: .3em; } .case .body > ol > li + li, .case .body > ul > li + li { margin-top: .6em; } .case .body > ol > li::marker { color: var(--ox); font: 500 15px var(--ui); }
  .case blockquote { margin: .4em 0 1.5em; padding: 22px 26px 24px; background: var(--wash); } .case blockquote p { margin: 0; text-wrap: pretty; }
  .case .fig { margin: 3em 0 3.2em; } .case .fig figure { margin-left: 0; } .case .fig .ft, .case .fig .fs { margin-bottom: 0; } .case .fig .ft { margin-top: 0; } .case .body > h2 em { font-weight: 500; } .pagehead p { text-wrap: balance; }
  .shops { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 30px; margin-top: 38px; } .shops > div { transition: opacity .45s ease; } .on .shops > div:not(.at) { opacity: .28; }
  .fig .shops svg { width: 104px; margin: 0 0 20px; } .shops path { fill: var(--ink); } .shops .door, .shops .pane { fill: var(--paper); }
  .shops .signed path { fill: none; stroke: var(--ox); stroke-width: 1.6; stroke-dasharray: 4 3.4; stroke-linejoin: round; } .shops .equity .wall, .shops .equity .roof { fill-opacity: .34; }
  .shops b { display: block; font-size: 21px; font-weight: 500; line-height: 1.18; letter-spacing: -.008em; text-wrap: balance; } .shops span { display: block; margin-top: 8px; font: 500 14px/1.4 var(--ui); color: var(--muted); } .shops span em { font-family: var(--serif); font-size: 16px; font-weight: 400; } .shops .g { color: var(--ink); } .shops .signed .g { color: var(--ox); }
  .asks { margin: 30px 0 0; padding: 0; list-style: none; } .asks li { display: grid; grid-template-columns: 34px minmax(0, 1fr); gap: 18px; } .asks li + li { margin-top: 26px; } .asks i { font: 500 34px/.95 var(--serif); color: var(--ox); font-variant-numeric: lining-nums; }
  .asks b { display: block; font-size: 22px; font-weight: 500; line-height: 1.2; letter-spacing: -.008em; } .asks p { margin: 5px 0 0; font-size: 18px; line-height: 1.45; } .asks span { display: block; margin-top: 4px; font: 500 14px/1.45 var(--ui); color: var(--muted); } .asks span em { font-family: var(--serif); font-size: 16px; font-weight: 400; }
  .sums { margin-top: 34px; } .sums > div { position: relative; padding-right: 128px; transition: opacity .45s ease; } .sums > div + div { margin-top: 26px; } .on .sums > div:not(.at) { opacity: .28; } .sums span { display: block; margin-bottom: 9px; font: 500 15px/1.4 var(--ui); } .sums span em { font-family: var(--serif); font-size: 17.5px; font-weight: 400; }
  .sums i { display: block; height: 16px; background: var(--ink); transform-origin: left; } .sums > div:first-child i { background: var(--ox); } .sums b { position: absolute; right: 0; bottom: -7px; font: 500 28px/1 var(--serif); letter-spacing: -.02em; font-variant-numeric: lining-nums; }
  .fig.wait .shops > div, .fig.wait .asks li { opacity: 0; transform: translateY(8px); } .fig.go .shops > div, .fig.go .asks li { transition: opacity .8s ease var(--d), transform .8s ease var(--d); } .fig.wait .sums i { transform: scaleX(0); } .fig.go .sums i { transition: transform 1.2s cubic-bezier(.2,.7,.2,1) var(--d); }
  @media (max-width: 820px) { .case .body { margin-left: 0; } .case .brief { margin-left: 0; } .by { margin-left: 0; } }
  @media (max-width: 640px) { .shops { grid-template-columns: 1fr; gap: 28px; } .shops > div { display: grid; grid-template-columns: 78px minmax(0, 1fr); gap: 20px; align-items: start; } .fig .shops svg { width: 78px; margin: 3px 0 0; } .shops span { margin-top: 5px; } .sums > div { padding-right: 104px; } .sums b { font-size: 23px; bottom: -4px; } .case blockquote { padding: 18px 20px 20px; } header.site .wrap { gap: 14px; } header.site .name { font-size: 17.5px; white-space: nowrap; } nav.main { gap: 13px; font-size: 13.5px; } }
  @media (max-width: 375px) { header.site .wrap { gap: 10px; } header.site .name { font-size: 16px; } nav.main { gap: 10px; font-size: 13px; } }
  @media print { .case .body { margin: 16pt 0 0; max-width: none; } .case .body > h2 { font-size: 14pt; break-after: avoid; } .case blockquote { background: none; border-left: 2pt solid #000; padding: 0 0 0 12pt; break-inside: avoid; } }
`;

module.exports = function (x) {
  const { fx, root, SITE, attr, page, person, headerFor, curtain } = x, list = CASES.map(c => ({ ...c, body: fs.readFileSync(path.join(__dirname, c.s + '.md'), 'utf8') }));
  const mins = c => Math.max(1, Math.round((c.body + ' ' + c.brief).split(/\s+/).filter(Boolean).length / 220)) + ' minute read';
  const body = c => fx.parseBody(c.body).map(t => {
    const one = typeof t === 'string', m = one && t.match(/^\[\[figure:([\w-]+)\]\]$/);
    if (m) { if (!FIGS[m[1]]) throw new Error('no figure called ' + m[1]); return '<div class="fig"><figure>' + FIGS[m[1]](fx) + '</figure></div>'; }
    if (t.h) return '<h2>' + fx.ital(t.h) + '</h2>';
    const first = one ? t : t.t;
    return (first ? '<p>' + fx.ital(first) + '</p>' : '') + (one ? '' : t.x.map(g => g.k === 'q' ? '<blockquote>' + g.l.map(l => '<p>' + fx.ital(l) + '</p>').join('') + '</blockquote>' : '<' + g.k + '>' + g.l.map(l => '<li>' + fx.ital(l) + '</li>').join('') + '</' + g.k + '>').join(''));
  }).join('\n');
  const share = c => '<button class="share" type="button" data-share="' + SITE + '/cases/' + c.s + '/" data-title="' + fx.esc(fx.plain(c.t)) + '">Share</button>';
  const catchline = c => '<div class="catch">' + c.cite.concat(c.subject).map(fx.esc).join(' – ') + '</div>';
  const anyLive = list.some(c => c.live), menu = '<a href="/cases/" data-k="cases">Cases</a>', base = headerFor('cases');
  const header = base.includes('data-k="cases"') ? base : base.replace('<a href="/profile/"', menu.replace('data-k="cases"', 'data-k="cases" aria-current="page"') + '<a href="/profile/"');
  const out = path.join(root, 'cases'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const style = '<style>' + CSS + '</style>', urls = [];
  for (const c of list) {
    const url = SITE + '/cases/' + c.s + '/', t = Date.parse(c.date + ' UTC'), iso = isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
    const main = '<div class="wrap"><article class="essay case"><div class="crumb"><a href="/cases/">Cases</a> / ' + fx.esc(c.subject) + '</div><h1>' + fx.ital(c.t) + '</h1>' + catchline(c) +
      '<div class="meta">By Lucas W. Sluiter. ' + mins(c) + '.' + share(c) + '</div><div class="brief"><h2>The short version</h2><p>' + fx.ital(c.brief) + '</p></div><div class="body">' + body(c) + '</div>' +
      '<div class="by"><p><a href="/profile/"><strong>Lucas W. Sluiter</strong></a> is a Law Clerk in Norwest and a Bachelor of Laws student at Macquarie University. Follow on <a class="u" href="https://www.linkedin.com/in/lucaswsluiter/" target="_blank" rel="noopener">LinkedIn</a> for new cases.</p><div class="go">' + share(c) + '<a href="#print" onclick="window.print(); return false;">Print</a></div></div></article></div>';
    const ld = { '@context': 'https://schema.org', '@type': 'Article', headline: fx.plain(c.t), description: c.desc, url, mainEntityOfPage: url, inLanguage: 'en-AU', author: { '@type': 'Person', name: 'Lucas William Sluiter', url: SITE + '/' }, publisher: { '@type': 'Person', name: 'Lucas William Sluiter' } };
    if (iso) ld.datePublished = iso;
    fs.mkdirSync(path.join(out, c.s)); fs.writeFileSync(path.join(out, c.s, 'index.html'), page({ path: '/cases/' + c.s + '/', cls: 'pg-essay', type: 'article', header, main, title: c.title, desc: c.desc, ld, hide: !c.live, head: style, toast: true }));
    if (c.live) urls.push(url); console.log('built', '/cases/' + c.s + '/', c.live ? '' : '(hidden)');
  }
  const shown = anyLive ? list.filter(c => c.live) : list;
  fs.writeFileSync(path.join(out, 'index.html'), page({ path: '/cases/', cls: 'pg-writing', header, hide: !anyLive, head: style, title: 'Cases explained in plain English | Lucas William Sluiter', desc: 'The cases that come up again and again in an Australian law degree, explained in plain English: what happened, what was decided and how to use them in an exam.',
    ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Cases', url: SITE + '/cases/', author: person },
    main: '<div class="wrap"><section class="pagehead"><h1>Cases</h1><p>The cases that come up again and again in a law degree, explained in plain English.</p></section><section class="list" aria-label="Cases">' + shown.map(c => '<a class="entry" href="/cases/' + c.s + '/"><div class="when">' + fx.esc(c.subject) + '<br>' + mins(c) + '</div><div><h2>' + fx.ital(c.t) + '</h2>' + catchline({ ...c, cite: c.cite, subject: [] }) + '</div></a>').join('') + '</section></div>' }));
  if (anyLive) urls.unshift(SITE + '/cases/');
  return urls;
};
