"""Generates the badge medallion art: one self-contained SVG per badge id.

Run:  python3 design-preview/badges/generate.py design-preview/badges/cormorant-lining-digits.json
The digits file holds Cormorant Garamond's lining-figure outlines (font units,
weight 600; Cormorant Garamond is SIL Open Font License),
so numerals are plain paths and the SVGs need no web font (they are used as
<img> and exported to PNG). These files are placeholders for the 3D renders:
swap badges/<id>.svg (or .png) and nothing else changes.
"""
import json, math, os, sys

OUT = os.path.dirname(os.path.abspath(__file__))
DIGITS = json.load(open(sys.argv[1]))
UPM = DIGITS['upm']

# ── finishes: bezel (brushed band), face, engraving ─────────────────────
FINISH = {
    'rose-gold':  {'bezel': ['#F6D9CF', '#D9A493', '#F3CDBF', '#B97C6C', '#E8B8A8', '#9E6455'],
                   'face': ['#F1C9BC', '#D79E8E', '#B9786A'], 'cut': '#7A4639', 'lip': '#FFE9E1'},
    'gunmetal':   {'bezel': ['#9A979D', '#56535A', '#8C8990', '#3A373D', '#6E6B72', '#2B282E'],
                   'face': ['#59565C', '#3B383E', '#26232A'], 'cut': '#D9BF86', 'lip': '#6E6A72', 'inlay': True},
    'champagne':  {'bezel': ['#FBF1D9', '#DCC594', '#F6E7C2', '#B89A5E', '#EAD6A6', '#9C7E45'],
                   'face': ['#F5E9CC', '#E0C995', '#C3A66C'], 'cut': '#7D6331', 'lip': '#FFF8E8'},
    'antique':    {'bezel': ['#EBD3A0', '#B48E50', '#E1C38A', '#8C6A33', '#C9A367', '#6E5226'],
                   'face': ['#8E6468', '#6E4A4F', '#4F3237'], 'cut': '#E6D0A2', 'lip': '#9C767A', 'inlay': True},
    'pearl-rose': {'bezel': ['#FFF4EE', '#E9C3B8', '#FBE5DD', '#C9978A', '#F2D3CA', '#B07E72'],
                   'face': ['#FCE8E4', '#F0C9C4', '#DDA7A3'], 'cut': '#9B5F5F', 'lip': '#FFFFFF'},
    'satin':      {'bezel': ['#F4F1EC', '#CFC9C1', '#EDE9E3', '#B3ACA3', '#DCD6CE', '#9F978D'],
                   'face': ['#EEEAE4', '#DAD4CC', '#C4BDB3'], 'cut': '#9A9187', 'lip': '#FFFFFF'},
}

# ── silhouettes (path at scale s, centred on 120,120) ───────────────────
def circle(s):
    r = 110 * s
    return f'M{120-r},120 a{r},{r} 0 1,0 {2*r},0 a{r},{r} 0 1,0 {-2*r},0 Z'

def polygon(points):
    return 'M' + ' L'.join(f'{x:.2f},{y:.2f}' for x, y in points) + ' Z'

def rounded_polygon(pts, radius):
    # Rounds each corner with a quadratic curve
    out = []
    n = len(pts)
    for i in range(n):
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
        def toward(a, b, d):
            dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy)
            return (a[0] + dx / L * d, a[1] + dy / L * d)
        a = toward(p1, p0, radius); b = toward(p1, p2, radius)
        out.append((a, p1, b))
    d = f'M{out[0][2][0]:.2f},{out[0][2][1]:.2f}'
    for i in range(1, n + 1):
        a, c, b = out[i % n]
        d += f' L{a[0]:.2f},{a[1]:.2f} Q{c[0]:.2f},{c[1]:.2f} {b[0]:.2f},{b[1]:.2f}'
    return d + ' Z'

def hexagon(s):
    R = 116 * s
    pts = [(120 + R * math.cos(math.radians(a)), 120 + R * math.sin(math.radians(a))) for a in range(-90, 270, 60)]
    return rounded_polygon(pts, 16 * s)

def squircle(s):
    h = 102 * s
    pts = [(120 - h, 120 - h), (120 + h, 120 - h), (120 + h, 120 + h), (120 - h, 120 + h)]
    return rounded_polygon(pts, 44 * s)

def shield(s):
    # Classic heater shield: flat top with rounded shoulders, pointed base
    w, top, bottom = 100 * s, 120 - 104 * s, 120 + 112 * s
    return (f'M{120-w:.2f},{top+18*s:.2f} Q{120-w:.2f},{top:.2f} {120-w+18*s:.2f},{top:.2f} '
            f'L{120+w-18*s:.2f},{top:.2f} Q{120+w:.2f},{top:.2f} {120+w:.2f},{top+18*s:.2f} '
            f'L{120+w:.2f},{120+10*s:.2f} C{120+w:.2f},{120+70*s:.2f} {120+40*s:.2f},{bottom-14*s:.2f} 120,{bottom:.2f} '
            f'C{120-40*s:.2f},{bottom-14*s:.2f} {120-w:.2f},{120+70*s:.2f} {120-w:.2f},{120+10*s:.2f} Z')

def star(s):
    # 10-point rounded star (rosette): unmistakable at watch size, roomy centre
    pts = []
    for i in range(20):
        a = math.radians(-90 + i * 18)
        r = (116 if i % 2 == 0 else 92) * s
        pts.append((120 + r * math.cos(a), 120 + r * math.sin(a)))
    return rounded_polygon(pts, 7 * s)

SHAPES = {'circle': circle, 'hexagon': hexagon, 'squircle': squircle, 'shield': shield, 'star': star}

# ── motifs: engraved numerals and relief glyphs (filled, never line icons) ──
def numeral_path(text, height, cx, cy):
    # Lining figures from Cormorant; height = cap height in px
    cap = 640  # lining-figure height in font units (Cormorant ~ 0.64 em)
    s = height / cap
    width = sum(DIGITS['glyphs'][c]['adv'] for c in text) * s - (len(text) - 1) * 18 * s
    x = cx - width / 2
    parts = []
    for c in text:
        g = DIGITS['glyphs'][c]
        parts.append(f'<path transform="translate({x:.2f},{cy + height/2:.2f}) scale({s:.4f},{-s:.4f})" d="{g["d"]}"/>')
        x += g['adv'] * s - 18 * s
    return ''.join(parts)

def glyph_check(cx, cy, k=1.0):
    return f'<path d="M{cx-38*k:.1f},{cy+2*k:.1f} L{cx-20*k:.1f},{cy-16*k:.1f} L{cx-6*k:.1f},{cy-2*k:.1f} L{cx+26*k:.1f},{cy-38*k:.1f} L{cx+44*k:.1f},{cy-20*k:.1f} L{cx-6*k:.1f},{cy+34*k:.1f} Z"/>'

def glyph_flask(cx, cy, k=1.0):
    p = lambda x, y: f'{cx + x*k:.1f},{cy + y*k:.1f}'
    return (f'<path d="M{p(-14,-50)} L{p(14,-50)} L{p(14,-44)} L{p(9,-44)} L{p(9,-14)} L{p(40,36)} '
            f'Q{p(46,48)} {p(32,48)} L{p(-32,48)} Q{p(-46,48)} {p(-40,36)} L{p(-9,-14)} L{p(-9,-44)} L{p(-14,-44)} Z '
            f'M{p(-22,18)} L{p(22,18)} L{p(31,34)} Q{p(33,38)} {p(28,38)} L{p(-28,38)} Q{p(-33,38)} {p(-31,34)} Z" fill-rule="evenodd"/>')

def glyph_cake(cx, cy, k=1.0):
    # Filled two-tier cake with candle and flame; the frosting edge is cut out (evenodd)
    p = lambda x, y: f'{cx + x*k:.1f},{cy + y*k:.1f}'
    return (f'<path fill-rule="evenodd" d="M{p(-44,8)} Q{p(-44,2)} {p(-38,2)} L{p(38,2)} Q{p(44,2)} {p(44,8)} L{p(44,44)} L{p(-44,44)} Z '
            f'M{p(-44,16)} Q{p(-33,26)} {p(-22,16)} Q{p(-11,26)} {p(0,16)} Q{p(11,26)} {p(22,16)} Q{p(33,26)} {p(44,16)} L{p(44,21)} '
            f'Q{p(33,31)} {p(22,21)} Q{p(11,31)} {p(0,21)} Q{p(-11,31)} {p(-22,21)} Q{p(-33,31)} {p(-44,21)} Z"/>'
            f'<path d="M{p(-28,-18)} Q{p(-28,-23)} {p(-23,-23)} L{p(23,-23)} Q{p(28,-23)} {p(28,-18)} L{p(28,2)} L{p(-28,2)} Z"/>'
            f'<path d="M{p(-3.5,-40)} L{p(3.5,-40)} L{p(3.5,-23)} L{p(-3.5,-23)} Z"/>'
            f'<path d="M{p(0,-62)} C{p(9,-52)} {p(9,-46)} {p(0,-43)} C{p(-9,-46)} {p(-9,-52)} {p(0,-62)} Z"/>'
            f'<path d="M{p(-52,44)} L{p(52,44)} Q{p(52,52)} {p(44,52)} L{p(-44,52)} Q{p(-52,52)} {p(-52,44)} Z"/>')

def pips(n, cx, cy, gap=13, r=4.2):
    x0 = cx - (n - 1) * gap / 2
    return ''.join(f'<circle cx="{x0 + i*gap:.1f}" cy="{cy}" r="{r}"/>' for i in range(n))

# ── assembly ────────────────────────────────────────────────────────────
def medal(badge_id, shape, finish, motif, count=None):
    f = FINISH[finish]
    S = SHAPES[shape]
    uid = badge_id.replace('-', '')
    b = f['bezel']
    bezel_stops = ''.join(f'<stop offset="{i/(len(b)-1):.2f}" stop-color="{c}"/>' for i, c in enumerate(b))
    rev_stops = ''.join(f'<stop offset="{i/(len(b)-1):.2f}" stop-color="{c}"/>' for i, c in enumerate(reversed(b)))
    cut = f['cut']
    engrave = (
        f'<g fill="{f["lip"]}" opacity=".85" transform="translate(0,1.8)">{motif}</g>'
        f'<g fill="#000" opacity=".35" transform="translate(0,-1.4)">{motif}</g>'
        f'<g fill="url(#{uid}cut)">{motif}</g>'
    )
    tab = ''
    if count:
        tab = (f'<g transform="translate(120,222)">'
               f'<rect x="-27" y="-15" width="54" height="30" rx="15" fill="url(#{uid}bz)" stroke="#fff" stroke-opacity=".5"/>'
               f'<g fill="#3A2F2A"><path d="M-14,-5 L-11,-8 L-6,-3 L-1,-8 L2,-5 L-3,0 L2,5 L-1,8 L-6,3 L-11,8 L-14,5 L-9,0 Z"/>'
               f'{numeral_path(str(count), 15, 9, 0)}</g></g>')
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
<!-- Train With Buse badge "{badge_id}" · {shape} · {finish}. Placeholder art; replace with the 3D render. -->
<defs>
  <linearGradient id="{uid}bz" x1="0" y1="0" x2="1" y2="1">{bezel_stops}</linearGradient>
  <linearGradient id="{uid}bv" x1="0" y1="0" x2="1" y2="1">{rev_stops}</linearGradient>
  <radialGradient id="{uid}fc" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="{f["face"][0]}"/><stop offset=".55" stop-color="{f["face"][1]}"/><stop offset="1" stop-color="{f["face"][2]}"/></radialGradient>
  <linearGradient id="{uid}cut" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{cut}" stop-opacity="{1 if f.get("inlay") else .92}"/><stop offset="1" stop-color="{cut}" stop-opacity="{.82 if f.get("inlay") else 1}"/></linearGradient>
  <radialGradient id="{uid}sh" cx=".3" cy=".15" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <filter id="{uid}ds" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#2D2A2E" flood-opacity=".28"/></filter>
  <filter id="{uid}in" x="-10%" y="-10%" width="120%" height="120%">
    <feGaussianBlur in="SourceAlpha" stdDeviation="4"/><feOffset dy="3"/><feComposite in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1" result="inner"/>
    <feFlood flood-color="#000" flood-opacity=".45"/><feComposite in2="inner" operator="in"/><feComposite in2="SourceGraphic" operator="over"/>
  </filter>
  <clipPath id="{uid}clip"><path d="{S(.84)}"/></clipPath>
</defs>
<g filter="url(#{uid}ds)"><path d="{S(1)}" fill="url(#{uid}bz)"/></g>
<path d="{S(1)}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.2"/>
<path d="{S(.92)}" fill="url(#{uid}bv)"/>
<path d="{S(.84)}" fill="url(#{uid}fc)" filter="url(#{uid}in)"/>
<g clip-path="url(#{uid}clip)">{engrave}<ellipse cx="96" cy="70" rx="120" ry="78" fill="url(#{uid}sh)" transform="rotate(-24 96 70)"/></g>
<path d="{S(.84)}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1"/>
{tab}
</svg>
'''

BADGES = {
    # Live Classes — circle, rose gold, engraved numerals
    'first-class':        ('circle',   'rose-gold',  lambda: numeral_path('1', 96, 120, 122)),
    'classes-10':         ('circle',   'rose-gold',  lambda: numeral_path('10', 86, 120, 122)),
    'classes-25':         ('circle',   'rose-gold',  lambda: numeral_path('25', 86, 120, 122)),
    'classes-50':         ('circle',   'rose-gold',  lambda: numeral_path('50', 86, 120, 122)),
    # The Lab System — hexagon, gunmetal with champagne inlay
    'lab-movement-complete': ('hexagon', 'gunmetal', lambda: glyph_flask(120, 122, 1.25)),
    # Consistency — rounded square, champagne; repeatable (count tab)
    'weekly-goal':        ('squircle', 'champagne',  lambda: glyph_check(120, 124, 1.35)),
    # Coaching — shield, antique gold with plum enamel and gold inlay
    'coaching-5-sessions': ('shield',  'antique',    lambda: numeral_path('5', 92, 120, 112)),
    'coaching-3-months':  ('shield',   'antique',    lambda: numeral_path('3', 80, 120, 104) + pips(3, 120, 158)),
    # Birthday — star rosette, pearl rose
    'birthday':           ('star',     'pearl-rose', lambda: glyph_cake(120, 124, 1.15)),
}
# Repeat counts (×8) are drawn by the page, not baked into the art
COUNTS = {}

for bid, (shape, finish, motif) in BADGES.items():
    with open(os.path.join(OUT, f'{bid}.svg'), 'w') as fh:
        fh.write(medal(bid, shape, finish, motif(), COUNTS.get(bid)))
    print('wrote', bid)
