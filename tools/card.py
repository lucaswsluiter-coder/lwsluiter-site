"""Draws the link-preview card for each essay (cards/<slug>.png, 1200x630).
Called by tools/build.js, which passes the essays as JSON on standard input:
[{"s": slug, "t": title with *italics*, "d": date shown, "k": first catchword}]"""
import json, os, re, sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'cards')
INK, PAPER, SOFT, RULE = (21, 31, 46), (243, 244, 241), (170, 179, 189), (88, 97, 111)
W, H, PAD = 1200, 630, 76

def font(size, italic=False, weight=500):
    f = ImageFont.truetype(os.path.join(HERE, 'fonts', 'Newsreader-Italic.ttf' if italic else 'Newsreader.ttf'), size)
    try:
        axes = f.get_variation_axes(); vals = []
        for a in axes:
            name = a.get('name'); name = name.decode() if isinstance(name, bytes) else str(name)
            lo, hi = a['minimum'], a['maximum']
            want = weight if 'eight' in name else min(max(size, lo), hi)
            vals.append(min(max(want, lo), hi))
        f.set_variation_by_axes(vals)
    except Exception:
        pass
    return f

def tokens(title):
    out = []
    for i, part in enumerate(re.split(r'\*+', title)):
        out += [(w, i % 2 == 1) for w in part.split()]
    return out

def layout(toks, size, width):
    rom, ita = font(size), font(size, True); space = rom.getlength(' ')
    lines, cur, x = [], [], 0
    for w, it in toks:
        wl = (ita if it else rom).getlength(w)
        if cur and x + space + wl > width: lines.append(cur); cur, x = [], 0
        if cur: x += space
        cur.append((w, it, x, wl)); x += wl
    if cur: lines.append(cur)
    return lines, rom, ita

def card(e):
    im = Image.new('RGB', (W, H), INK); d = ImageDraw.Draw(im)
    small = font(30); d.text((PAD, PAD - 8), 'Lucas William Sluiter', font=small, fill=PAPER)
    kicker = (e.get('k') or '').strip()
    if kicker:
        kf = font(24, weight=600); d.text((W - PAD - kf.getlength(kicker.upper()), PAD - 2), kicker.upper(), font=kf, fill=SOFT)
    d.line([(PAD, PAD + 46), (W - PAD, PAD + 46)], fill=RULE, width=1)
    toks = tokens(e['t']); top, bottom = PAD + 46 + 44, H - PAD - 58
    for size in range(78, 37, -2):
        lines, rom, ita = layout(toks, size, W - 2 * PAD); lh = int(size * 1.08)
        if len(lines) * lh <= bottom - top: break
    full = W - 2 * PAD; width = full          # even out the lines: narrow the measure while the line count holds
    while width > full * 0.55:
        trial, _, _ = layout(toks, size, width - 20)
        if len(trial) != len(lines): break
        width -= 20; lines = trial
    y = top + max(0, (bottom - top - len(lines) * lh)) // 2 - 4
    for ln in lines:
        for w, it, x, wl in ln: d.text((PAD + x, y), w, font=ita if it else rom, fill=PAPER)
        y += lh
    foot = font(26, weight=400); d.text((PAD, H - PAD - 22), 'lwsluiter.au', font=foot, fill=SOFT)
    if e.get('d'): d.text((W - PAD - foot.getlength(e['d']), H - PAD - 22), e['d'], font=foot, fill=SOFT)
    im.save(os.path.join(OUT, e['s'] + '.png'), optimize=True)

if __name__ == '__main__':
    essays = json.load(sys.stdin); os.makedirs(OUT, exist_ok=True)
    for e in essays: card(e); print('card', e['s'])
