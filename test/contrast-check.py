"""WCAG contrast verification for Store Manager PC — Apple palette (1.1.12 group 5).
Computes ratios for the new tokens; run: python3 test/contrast-check.py

Rules encoded here (see group-apple-palette-draft.md §6):
- t1 >= 7, t2/t3 >= 4.5 on bg/surf/card/hov; coloured text tokens >= 4.5 on bg/surf/card.
- NO --act assertion: t3 on --act fails by design (dark 3.95, light 4.16) and no
  t3 text sits on --act today — the rule is "never put t3 (or any text below t2)
  on --act".
- Badge tints blend the *b fill / tint-base colour at the tint alpha over the
  card — NOT the text token (blending the text token would fail dark indigo
  4.34 and dark red 4.42).
- White on --redb (#FF3B30/#FF453A) is EXPECTED TO FAIL (3.55/3.41) — that is why
  --redbtn exists; the guard asserts the old value still fails.
- FAB icons are non-text glyphs (3:1 bar), checked at gradient start, midpoint
  AND end in both themes; the midpoint is the sRGB channel-average of the ends.
  Four FABs take black icons (105 delivery, 108 purchase, 109 sale, 110 new
  product); expense (106) and return (107) keep white.
"""
import math

def lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def lum(hexs):
    h = hexs.lstrip('#')
    if len(h) == 3:
        h = ''.join(ch * 2 for ch in h)
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)

def ratio(fg, bg):
    l1, l2 = lum(fg), lum(bg)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)

def blend(fg_hex, alpha, bg_hex):
    """alpha-blend fg over bg -> solid hex"""
    def ch(f, b):
        return round(alpha * f + (1 - alpha) * b)
    fh = fg_hex.lstrip('#'); bh = bg_hex.lstrip('#')
    fr, fg_, fb = int(fh[0:2], 16), int(fh[2:4], 16), int(fh[4:6], 16)
    br, bg_, bb = int(bh[0:2], 16), int(bh[2:4], 16), int(bh[4:6], 16)
    return '#%02X%02X%02X' % (ch(fr, br), ch(fg_, bg_), ch(fb, bb))

def mid(a, b):
    """sRGB channel-average of two gradient ends (the colour under the glyph centre)"""
    ah, bh = a.lstrip('#'), b.lstrip('#')
    return '#%02X%02X%02X' % tuple(
        round((int(ah[i:i + 2], 16) + int(bh[i:i + 2], 16)) / 2) for i in (0, 2, 4))

def check(name, fg, bg, need):
    r = ratio(fg, bg)
    print(f"  {'PASS' if r >= need else 'FAIL'} {name}: {fg} on {bg} = {r:.2f}:1 (need {need})")
    return r >= need

DARK = dict(bg='#000000', surf='#1C1C1E', card='#2C2C2E', hov='#1C1C1E', act='#3A3A3C')
LIGHT = dict(bg='#FFFFFF', surf='#F5F5F7', card='#FFFFFF', hov='#F2F2F7', act='#E5E5EA')

# --- text tokens (dark t2 is rgba(235,235,245,0.6), blended per surface) ---
dark_text = dict(t1='#FFFFFF', t3='#98989D',
                 grn='#30D158', red='#FF6961', goldtx='#FFD60A',
                 acctx='#64D2FF', orn='#FF9F0A', purtx='#9B98FF', bronz='#FFD60A')
light_text = dict(t1='#000000', t2='#3C3C43', t3='#6C6C70',
                  grn='#1F7A33', red='#D70015', goldtx='#7A5C00',
                  acctx='#0057B8', orn='#B25000', purtx='#5856D6', bronz='#7A5C00')

print("== DARK theme: t1>=7, t2/t3>=4.5 on bg/surf/card/hov ==")
ok = True
for tok, need in (('t1', 7.0), ('t2', 4.5), ('t3', 4.5)):
    for surf in ('bg', 'surf', 'card', 'hov'):
        fg = blend('#EBEBF5', 0.6, DARK[surf]) if tok == 't2' else dark_text[tok]
        ok &= check(f"{tok} on {surf}", fg, DARK[surf], need)
print("== LIGHT theme ==")
for tok, need in (('t1', 7.0), ('t2', 4.5), ('t3', 4.5)):
    for surf in ('bg', 'surf', 'card', 'hov'):
        ok &= check(f"{tok} on {surf}", light_text[tok], LIGHT[surf], need)

print("== DARK: coloured text tokens >=4.5 on bg/surf/card ==")
for tok in ('grn', 'red', 'goldtx', 'acctx', 'orn', 'purtx', 'bronz'):
    for surf in ('bg', 'surf', 'card'):
        ok &= check(f"{tok} on {surf}", dark_text[tok], DARK[surf], 4.5)
print("== LIGHT: coloured text tokens >=4.5 on bg/surf/card ==")
for tok in ('grn', 'red', 'goldtx', 'acctx', 'orn', 'purtx', 'bronz'):
    for surf in ('bg', 'surf', 'card'):
        ok &= check(f"{tok} on {surf}", light_text[tok], LIGHT[surf], 4.5)

print("== Badge text on its glow background (tint-base *b fill blended over card) ==")
# tint alphas: acc/grn .12, red .08, gold .18, warn .10, indigo .14
dark_badges = [
    ('bx-g grn', '#30D158', blend('#30D158', .12, '#2C2C2E')),
    ('bx-r red', '#FF6961', blend('#FF453A', .08, '#2C2C2E')),
    ('bx-o goldtx', '#FFD60A', blend('#FFD60A', .18, '#2C2C2E')),
    ('bx-b acctx', '#64D2FF', blend('#0A84FF', .12, '#2C2C2E')),
    ('bx-n orn', '#FF9F0A', blend('#FF9F0A', .10, '#2C2C2E')),
    ('bx-p purtx', '#9B98FF', blend('#5E5CE6', .14, '#2C2C2E')),
    ('rank gold', '#FFD60A', blend('#FFD60A', .18, '#2C2C2E')),
    ('rank bronze', '#FFD60A', blend('#FFD60A', .18, '#2C2C2E')),
]
for name, fg, bg in dark_badges:
    ok &= check(f"DARK {name} ({bg})", fg, bg, 4.5)
light_badges = [
    ('bx-g grn', '#1F7A33', blend('#34C759', .12, '#FFFFFF')),
    ('bx-r red', '#D70015', blend('#FF3B30', .08, '#FFFFFF')),
    ('bx-o goldtx', '#7A5C00', blend('#FFCC00', .18, '#FFFFFF')),
    ('bx-b acctx', '#0057B8', blend('#007AFF', .12, '#FFFFFF')),
    ('bx-n orn', '#B25000', blend('#FF9500', .10, '#FFFFFF')),
    ('bx-p purtx', '#5856D6', blend('#5856D6', .14, '#FFFFFF')),
    ('rank gold', '#7A5C00', blend('#FFCC00', .18, '#FFFFFF')),
    ('rank bronze', '#7A5C00', blend('#FFCC00', .18, '#FFFFFF')),
]
for name, fg, bg in light_badges:
    ok &= check(f"LIGHT {name} ({bg})", fg, bg, 4.5)

print("== Solid-button foregrounds ==")
ok &= check("white #FFFFFF on --accbtn #0066CC (.btn-p/.btn-3d/.fab/.cbx/sp-sel)", '#FFFFFF', '#0066CC', 4.5)
ok &= check("white on --redbtn #D70015 (light badge/confirm)", '#FFFFFF', '#D70015', 4.5)
ok &= check("white on --redbtn #D92D20 (dark badge/confirm)", '#FFFFFF', '#D92D20', 4.5)
print("== Must-fail guard: white on --redb is NOT a button background ==")
for name, redb in (('light #FF3B30', '#FF3B30'), ('dark #FF453A', '#FF453A')):
    r = ratio('#FFFFFF', redb)
    print(f"  {'PASS (fails as expected)' if r < 4.5 else 'FAIL (passes — guard broken)'} white on {name} = {r:.2f}:1 (must stay < 4.5, so --redbtn exists)")
    ok &= (r < 4.5)

print("== Selected sidebar row: --acctx on the blended tint ==")
ok &= check("LIGHT #0057B8 on blend(#007AFF,.15,#F5F5F7)", '#0057B8', blend('#007AFF', .15, '#F5F5F7'), 4.5)
ok &= check("DARK #64D2FF on blend(#0A84FF,.15,#1C1C1E)", '#64D2FF', blend('#0A84FF', .15, '#1C1C1E'), 4.5)

print("== Fab-mini icons (need >=3:1) at gradient start / midpoint / end ==")
# (label, icon colour, light start, light end, dark start, dark end)
fabs = [
    ('blue 105/110', '#000000', '#007AFF', '#64D2FF', '#0A84FF', '#64D2FF'),
    ('expense 106', '#FFFFFF', '#FF3B30', '#D70015', '#FF453A', '#D92D20'),
    ('return 107', '#FFFFFF', '#5856D6', '#4A48C0', '#5E5CE6', '#5E5CE6'),
    ('gold 108', '#000000', '#FFCC00', '#7A5C00', '#FFD60A', '#FFD60A'),
    ('sale 109', '#000000', '#34C759', '#1F7A33', '#30D158', '#30D158'),
]
for name, icon, ls, le, ds, de in fabs:
    for theme, s, e in (('LIGHT', ls, le), ('DARK', ds, de)):
        for point, bg in (('start', s), ('mid', mid(s, e)), ('end', e)):
            ok &= check(f"{theme} {name} {point} {bg}", icon, bg, 3.0)

print("== OLD values (for the report: what was failing) ==")
check("OLD white on orange #FF7A1A", '#FFFFFF', '#FF7A1A', 4.5)
check("OLD cream #F7F2EA on #C45A00", '#F7F2EA', '#C45A00', 4.5)
check("OLD white on spec blue #007AFF (why --accbtn exists)", '#FFFFFF', '#007AFF', 4.5)
check("OLD white on spec blue #0A84FF (why --accbtn exists)", '#FFFFFF', '#0A84FF', 4.5)
check("OLD raw #007AFF text on the light selected tint (rejected literal)", '#007AFF', blend('#007AFF', .15, '#F5F5F7'), 4.5)
print()
print("ALL PASS" if ok else "SOME CHECKS FAILED")
