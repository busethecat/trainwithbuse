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
                   'face': ['#F8DDD3', '#E8BBAD', '#CE9888'], 'cut': '#5A2E24', 'lip': '#FFF1EB'},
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

# ── motifs: sport objects as filled relief glyphs (never generic line icons) ──
# Each glyph is drawn in a local box of roughly ±55 around (0, 0) and returns
# (fill, cut): `fill` is the solid object (stroked parts use stroke="currentColor"),
# `cut` is engraved detail cut out of it (black in an SVG mask).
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


def S(w=8):
    return f'fill="none" stroke="currentColor" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"'

def C(w=4):
    return f'fill="none" stroke="#000" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"'

# Live Classes — the athlete's journey
def g_start_line():
    # Running track in perspective: four lane lines converging, a bold start line across
    def lane(xb, xt, wb=10, wt=4):
        return f'<path d="M{xb-wb/2},48 L{xb+wb/2},48 L{xt+wt/2},-50 L{xt-wt/2},-50 Z"/>'
    fill = (''.join(lane(xb, xt) for xb, xt in ((-62, -22), (-21, -7), (21, 7), (62, 22)))
            + '<path d="M-54,14 L54,14 L57,28 L-57,28 Z"/>')
    cut = ''
    return fill, cut

def g_running_shoe():
    fill = ('<path d="M-56,18 Q-58,-6 -50,-20 Q-46,-30 -36,-30 L-24,-30 Q-16,-30 -12,-22 Q-4,-8 8,-6 '
            'L30,-2 Q50,2 56,14 Q60,24 52,30 L-50,30 Q-58,30 -56,18 Z"/>')
    cut = ('<path d="M-56,18 L58,18" ' + C(4) + '/>'
           '<path d="M-6,-14 L2,-4 M4,-12 L12,-2 M14,-9 L22,1" ' + C(3.5) + '/>'
           '<path d="M-44,-20 Q-40,-4 -24,-6" ' + C(3) + '/>')
    return fill, cut

def g_stopwatch():
    fill = ('<circle cx="0" cy="8" r="44"/>'
            '<path d="M-9,-46 L9,-46 Q12,-46 12,-43 L12,-38 L-12,-38 L-12,-43 Q-12,-46 -9,-46 Z"/>'
            '<rect x="-5" y="-40" width="10" height="8"/>'
            '<path d="M28,-30 L38,-40 L46,-32 L36,-22 Z"/>')
    cut = ('<circle cx="0" cy="8" r="34" fill="#000"/>')
    # The face is cut open; the hands and ticks sit inside it as relief again
    detail = ('<g>' + ''.join(f'<rect x="-2" y="-30" width="4" height="{9 if i % 3 == 0 else 5}" rx="1.5" transform="translate(0,8) rotate({i*30})"/>' for i in range(12)) + '</g>'
              '<path d="M0,8 L0,-18" ' + S(5) + '/><path d="M0,8 L16,18" ' + S(5) + '/><circle cx="0" cy="8" r="5"/>')
    return fill, cut, detail

def g_podium():
    fill = ('<rect x="-18" y="-12" width="36" height="52" rx="3"/>'
            '<rect x="-56" y="6" width="36" height="34" rx="3"/>'
            '<rect x="20" y="16" width="36" height="24" rx="3"/>'
            '<path d="M0,-52 L5.9,-40.1 L19,-38.2 L9.5,-29 L11.8,-15.9 L0,-22.1 L-11.8,-15.9 L-9.5,-29 L-19,-38.2 L-5.9,-40.1 Z" transform="translate(0,8) scale(.62)"/>')
    cut = ('<path d="M-18,-2 L18,-2 M-56,16 L-20,16 M20,26 L56,26" ' + C(2.5) + '/>')
    return fill, cut

def g_torch():
    fill = ('<path d="M-9,52 L9,52 L18,0 L-18,0 Z"/>'
            '<path d="M-26,-10 L26,-10 Q28,-10 27,-6 L24,2 L-24,2 L-27,-6 Q-28,-10 -26,-10 Z"/>'
            '<path d="M0,-58 C14,-44 24,-34 18,-20 C14,-12 6,-10 0,-10 C-6,-10 -16,-12 -19,-22 C-22,-32 -12,-38 -8,-48 C-4,-40 -2,-36 2,-34 C4,-42 2,-50 0,-58 Z"/>')
    cut = ('<path d="M1,-16 C8,-20 9,-26 4,-34 C2,-28 -4,-26 -5,-20 C-4,-16 -2,-15 1,-16 Z" fill="#000"/>'
           '<path d="M-14,14 L14,14 M-12,30 L12,30" ' + C(3) + '/>')
    return fill, cut

def g_laurel():
    # Two open branches rising from a tied stem; leaves alternate outward / inward
    leaves = []
    for side in (-1, 1):
        for i, phi in enumerate(range(28, 160, 22)):           # 0° = bottom, 90° = side, 180° = top
            r = 46 if i % 2 == 0 else 38
            ph = math.radians(phi)
            x, y = side * r * math.sin(ph), r * math.cos(ph) + 4
            tangent = math.degrees(math.atan2(-math.sin(ph), side * math.cos(ph)))
            tilt = 28 if i % 2 == 0 else -28
            rot = tangent + side * tilt
            leaves.append(f'<path d="M-16,0 Q0,-9 16,0 Q0,9 -16,0 Z" transform="translate({x:.1f} {y:.1f}) rotate({rot:.1f})"/>')
    fill = (''.join(leaves) +
            '<path d="M-6,48 A44,44 0 0 1 -40,-22 M6,48 A44,44 0 0 0 40,-22" ' + S(4) + '/>'
            '<path d="M-6,48 L6,48 M-4,48 L-14,60 M4,48 L14,60" ' + S(4) + '/>')
    return fill, ''

def g_trophy():
    fill = ('<path d="M-30,-44 L30,-44 L30,-14 Q30,14 0,18 Q-30,14 -30,-14 Z"/>'
            '<path d="M-30,-36 Q-52,-36 -50,-16 Q-48,2 -28,4 M30,-36 Q52,-36 50,-16 Q48,2 28,4" ' + S(7) + '/>'
            '<rect x="-6" y="16" width="12" height="16"/>'
            '<path d="M-24,32 L24,32 L28,48 L-28,48 Z"/>')
    cut = ('<path d="M-14,-30 Q-14,-6 0,2" ' + C(3) + '/>')
    return fill, cut

# The Lab System — one glyph per Lab topic
def g_motion_arc():  # Movement Lab: joint angle with range-of-motion arc
    fill = ('<path d="M-34,30 L46,30" ' + S(13) + '/><path d="M-34,30 L4,-36" ' + S(13) + '/>'
            '<circle cx="-34" cy="30" r="13"/>'
            '<path d="M14,30 A48,48 0 0 0 -10,-12" ' + S(5) + '/>'
            '<path d="M-20,-20 L-4,-20 L-12,-6 Z" transform="rotate(-25 -10 -12)"/>')
    cut = '<circle cx="-34" cy="30" r="5" fill="#000"/>'
    return fill, cut

def g_dumbbell():  # Sculpt Lab: dumbbell, two plates a side
    fill = ('<rect x="-26" y="-6" width="52" height="12" rx="3"/>'
            '<rect x="-40" y="-32" width="15" height="64" rx="5"/><rect x="25" y="-32" width="15" height="64" rx="5"/>'
            '<rect x="-53" y="-23" width="12" height="46" rx="4"/><rect x="41" y="-23" width="12" height="46" rx="4"/>'
            '<rect x="-60" y="-7" width="8" height="14" rx="2.5"/><rect x="52" y="-7" width="8" height="14" rx="2.5"/>')
    cut = '<path d="M-14,-6 L-14,6 M-6,-6 L-6,6 M6,-6 L6,6 M14,-6 L14,6" ' + C(2.5) + '/>'
    return fill, cut

def g_kettlebell():  # Strength Lab
    fill = ('<path d="M-28,-14 L-28,-34 Q-28,-50 -12,-50 L12,-50 Q28,-50 28,-34 L28,-14 Z"/>'
            '<path d="M-44,20 C-44,-6 -24,-18 0,-18 C24,-18 44,-6 44,20 C44,40 34,50 26,50 L-26,50 C-34,50 -44,40 -44,20 Z"/>')
    cut = ('<path d="M-16,-12 L-16,-30 Q-16,-38 -8,-38 L8,-38 Q16,-38 16,-30 L16,-12 Z" fill="#000"/>'
           '<path d="M-24,4 Q-28,18 -22,30" ' + C(3) + '/>')
    return fill, cut

def g_flame_hr():  # Metabolic Lab: flame with a heart-rate line through it
    fill = ('<path d="M2,-58 C20,-38 40,-20 38,8 C36,36 18,50 0,50 C-20,50 -38,34 -38,10 C-38,-8 -26,-22 -16,-30 '
            'C-14,-16 -8,-8 0,-6 C-6,-24 -6,-42 2,-58 Z"/>'
            '<path d="M-60,16 L-40,16 M40,16 L60,16" ' + S(6) + '/>')
    cut = ('<path d="M-40,16 L-16,16 L-8,-2 L2,34 L12,4 L18,16 L40,16" ' + C(6) + '/>')
    return fill, cut

# Coaching — the summit journey
def g_key():
    fill = ('<g transform="rotate(-35)"><circle cx="-30" cy="0" r="20"/><rect x="-14" y="-6" width="62" height="12" rx="3"/>'
            '<rect x="30" y="4" width="7" height="16" rx="2"/><rect x="41" y="4" width="7" height="11" rx="2"/></g>')
    cut = '<g transform="rotate(-35)"><circle cx="-30" cy="0" r="8" fill="#000"/></g>'
    return fill, cut

def g_compass():
    fill = '<circle cx="0" cy="0" r="50"/>'
    cut = '<circle cx="0" cy="0" r="40" fill="#000"/>'
    detail = ('<path d="M0,-34 L9,0 L0,34 L-9,0 Z"/>'
              + ''.join(f'<path d="M0,-38 L4,-30 L-4,-30 Z" transform="rotate({a})"/>' for a in (90, 180, 270))
              + '<path d="M0,-46 L6,-34 L-6,-34 Z"/><circle cx="0" cy="0" r="4.5"/>')
    detail_cut = '<path d="M0,0 L9,0 L0,34 L-9,0 Z" fill="#000" opacity=".55"/>'
    return fill, cut, detail, detail_cut

def g_path():
    fill = ('<path d="M-46,52 C-34,26 22,30 16,6 C10,-12 -18,-12 -10,-34 C-6,-44 2,-50 6,-54 '
            'L12,-54 C10,-46 4,-40 4,-34 C4,-20 34,-16 36,4 C38,30 -6,32 4,52 Z"/>'
            '<path d="M-6,-54 L22,-54 L8,-70 Z"/>')
    cut = '<path d="M-20,44 C-8,32 18,26 14,10 M8,-10 C-6,-16 -6,-28 2,-40" ' + C(3) + ' stroke-dasharray="6 7"/>'
    return fill, cut

def g_mountain():
    fill = '<path d="M-58,42 L-18,-28 L2,4 L22,-42 L58,42 Z"/>'
    cut = ('<path d="M-30,-8 L-18,-28 L-8,-12 L-14,-6 L-20,-12 Z" fill="#000"/>'
           '<path d="M12,-24 L22,-42 L34,-16 L26,-20 L20,-12 Z" fill="#000"/>')
    return fill, cut

def g_summit_flag():
    fill = ('<path d="M-58,46 L0,-22 L58,46 Z"/>'
            '<path d="M0,-22 L0,-60" ' + S(5) + '/>'
            '<path d="M2,-60 L32,-52 L2,-42 Z"/>')
    cut = '<path d="M-14,-6 L0,-22 L14,-6 L6,-10 L0,-2 L-6,-10 Z" fill="#000"/>'
    return fill, cut

def g_sunrise():
    rays = ''.join(f'<path d="M0,-42 L0,-54" transform="translate(0,-2) rotate({a} 0 -2)" ' + S(5) + '/>' for a in (-60, -30, 0, 30, 60))
    fill = ('<path d="M-30,-2 A30,30 0 0 1 30,-2 Z"/>' + rays +
            '<path d="M-60,48 L-20,4 L0,24 L24,-6 L60,48 Z"/>')
    cut = '<path d="M-60,4 L60,4" ' + C(5) + '/><path d="M14,8 L24,-6 L32,6 L26,4 L22,10 Z" fill="#000"/>'
    return fill, cut

def g_all_labs():  # All four Labs: the four Lab glyphs in a 2 × 2 grid
    import re as _re
    parts = [(g_motion_arc, -27, -27), (g_dumbbell, 27, -27), (g_kettlebell, -27, 27), (g_flame_hr, 27, 27)]
    fill = cut = ''
    for fn, x, y in parts:
        f, c = fn()[:2]
        fill += f'<g transform="translate({x} {y}) scale(.44)">{f}</g>'
        cut += f'<g transform="translate({x} {y}) scale(.44)">{c}</g>'
    return fill, cut

# Consistency and Birthday keep their glyphs
def g_check():
    return '<path d="M-50,2 L-26,-22 L-8,-4 L34,-50 L58,-26 L-8,46 Z"/>', ''

def g_cake():
    fill = ('<path d="M-52,8 Q-52,0 -44,0 L44,0 Q52,0 52,8 L52,50 L-52,50 Z"/>'
            '<path d="M-32,-26 Q-32,-32 -26,-32 L26,-32 Q32,-32 32,-26 L32,0 L-32,0 Z"/>'
            '<path d="M-4,-56 L4,-56 L4,-32 L-4,-32 Z"/>'
            '<path d="M0,-82 C10,-70 10,-63 0,-59 C-10,-63 -10,-70 0,-82 Z"/>'
            '<path d="M-60,50 L60,50 Q60,60 50,60 L-50,60 Q-60,60 -60,50 Z"/>')
    cut = '<path d="M-52,18 Q-39,30 -26,18 Q-13,30 0,18 Q13,30 26,18 Q39,30 52,18" ' + C(5) + '/>'
    return fill, cut

# ── assembly ────────────────────────────────────────────────────────────
def medal(badge_id, shape, finish, glyph, number=None, scale=1.0, cy=108):
    f = FINISH[finish]
    S_ = SHAPES[shape]
    uid = badge_id.replace('-', '')
    b = f['bezel']
    bezel_stops = ''.join(f'<stop offset="{i/(len(b)-1):.2f}" stop-color="{c}"/>' for i, c in enumerate(b))
    rev_stops = ''.join(f'<stop offset="{i/(len(b)-1):.2f}" stop-color="{c}"/>' for i, c in enumerate(reversed(b)))
    parts = glyph()
    fill, cut = parts[0], parts[1]
    detail = parts[2] if len(parts) > 2 else ''
    detail_cut = parts[3] if len(parts) > 3 else ''
    place = f'translate(120,{cy}) scale({scale})'

    def relief(content, mask_id):
        # Lip light below, shadow above, then the metal itself: reads as engraved relief
        m = f' mask="url(#{mask_id})"' if mask_id else ''
        return (f'<g{m}><g transform="translate(0,1.8)"><g transform="{place}" fill="{f["lip"]}" color="{f["lip"]}" opacity=".85">{content}</g></g>'
                f'<g transform="translate(0,-1.4)"><g transform="{place}" fill="#000" color="#000" opacity=".35">{content}</g></g>'
                f'<g transform="{place}" fill="url(#{uid}cut)" color="{f["cut"]}">{content}</g></g>')

    masks = ''
    if cut:
        masks += f'<mask id="{uid}m1" maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="240"><rect width="240" height="240" fill="#fff"/><g transform="{place}">{cut}</g></mask>'
    if detail_cut:
        masks += f'<mask id="{uid}m2" maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="240"><rect width="240" height="240" fill="#fff"/><g transform="{place}">{detail_cut}</g></mask>'
    motif = relief(fill, f'{uid}m1' if cut else None) + (relief(detail, f'{uid}m2' if detail_cut else None) if detail else '')

    plaque = ''
    if number and (number.startswith('marks:') or number == 'star'):
        # Lab level marks (1–3 raised bars) or a star for a completed Lab, on the rim plate
        if number == 'star':
            w = 52
            inner = '<path d="M0,-11 L3.2,-3.5 L11,-3.4 L4.9,1.6 L7.1,9.3 L0,4.8 L-7.1,9.3 L-4.9,1.6 L-11,-3.4 L-3.2,-3.5 Z"/>'
        else:
            k = int(number.split(':')[1]); w = 34 + 16 * k
            inner = ''.join(f'<rect x="{-((k - 1) * 16) / 2 + i * 16 - 4:.1f}" y="-9" width="8" height="18" rx="3"/>' for i in range(k))
        plaque = (f'<g transform="translate(120,192)">'
                  f'<rect x="{-w/2}" y="-20" width="{w}" height="40" rx="20" fill="url(#{uid}bz)" stroke="#fff" stroke-opacity=".6" stroke-width="1.5" filter="url(#{uid}ds)"/>'
                  f'<rect x="{-w/2+3}" y="-17" width="{w-6}" height="34" rx="17" fill="none" stroke="#000" stroke-opacity=".14"/>'
                  f'<g fill="#fff" opacity=".65" transform="translate(0,1.3)">{inner}</g>'
                  f'<g fill="{f["plaque_ink"]}">{inner}</g></g>')
    elif number:
        # Engraved number plate on the lower rim: readable at 64 px, may vanish at 40 px
        w = 34 + 19 * len(number)
        plaque = (f'<g transform="translate(120,192)">'
                  f'<rect x="{-w/2}" y="-20" width="{w}" height="40" rx="20" fill="url(#{uid}bz)" stroke="#fff" stroke-opacity=".6" stroke-width="1.5" filter="url(#{uid}ds)"/>'
                  f'<rect x="{-w/2+3}" y="-17" width="{w-6}" height="34" rx="17" fill="none" stroke="#000" stroke-opacity=".14"/>'
                  f'<g fill="#fff" opacity=".65" transform="translate(0,1.3)">{numeral_path(number, 23, 0, 0)}</g>'
                  f'<g fill="{f["plaque_ink"]}">{numeral_path(number, 23, 0, 0)}</g></g>')
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
<!-- Train With Buse badge "{badge_id}" · {shape} · {finish}. Placeholder art; replace with the 3D render. -->
<defs>
  <linearGradient id="{uid}bz" x1="0" y1="0" x2="1" y2="1">{bezel_stops}</linearGradient>
  <linearGradient id="{uid}bv" x1="0" y1="0" x2="1" y2="1">{rev_stops}</linearGradient>
  <radialGradient id="{uid}fc" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="{f["face"][0]}"/><stop offset=".55" stop-color="{f["face"][1]}"/><stop offset="1" stop-color="{f["face"][2]}"/></radialGradient>
  <linearGradient id="{uid}cut" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{f["cut"]}" stop-opacity="{1 if f.get("inlay") else .92}"/><stop offset="1" stop-color="{f["cut"]}" stop-opacity="{.82 if f.get("inlay") else 1}"/></linearGradient>
  <radialGradient id="{uid}sh" cx=".3" cy=".15" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <filter id="{uid}ds" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#2D2A2E" flood-opacity=".28"/></filter>
  <filter id="{uid}in" x="-10%" y="-10%" width="120%" height="120%">
    <feGaussianBlur in="SourceAlpha" stdDeviation="4"/><feOffset dy="3"/><feComposite in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1" result="inner"/>
    <feFlood flood-color="#000" flood-opacity=".45"/><feComposite in2="inner" operator="in"/><feComposite in2="SourceGraphic" operator="over"/>
  </filter>
  <clipPath id="{uid}clip"><path d="{S_(.84)}"/></clipPath>
  {masks}
</defs>
<g filter="url(#{uid}ds)"><path d="{S_(1)}" fill="url(#{uid}bz)"/></g>
<path d="{S_(1)}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.2"/>
<path d="{S_(.92)}" fill="url(#{uid}bv)"/>
<path d="{S_(.84)}" fill="url(#{uid}fc)" filter="url(#{uid}in)"/>
<g clip-path="url(#{uid}clip)">{motif}<ellipse cx="96" cy="70" rx="120" ry="78" fill="url(#{uid}sh)" transform="rotate(-24 96 70)"/></g>
<path d="{S_(.84)}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1"/>
{plaque}
</svg>
'''

for name, ink in {'rose-gold': '#5A2E24', 'gunmetal': '#E6CF96', 'champagne': '#6E562A', 'antique': '#5A3F1B', 'pearl-rose': '#8A5252', 'satin': '#777'}.items():
    FINISH[name]['plaque_ink'] = ink

LABS = [('movement', g_motion_arc, 1.0), ('sculpt', g_dumbbell, .98), ('strength', g_kettlebell, .98), ('metabolic', g_flame_hr, .98)]

# id: (shape, finish, glyph, plate: engraved number / 'marks:N' / 'star' / None, glyph scale)
BADGES = {
    # Live Classes — the athlete's journey (extends: 500 = trophy)
    'first-class':  ('circle', 'rose-gold', g_start_line, '1', 1.0),
    'classes-10':   ('circle', 'rose-gold', g_running_shoe, '10', 1.0),
    'classes-25':   ('circle', 'rose-gold', g_stopwatch, '25', .98),
    'classes-50':   ('circle', 'rose-gold', g_podium, '50', 1.0),
    'classes-100':  ('circle', 'rose-gold', g_torch, '100', .95),
    'classes-200':  ('circle', 'rose-gold', g_laurel, '200', .98),
    'classes-500':  ('circle', 'rose-gold', g_trophy, '500', .98),
    # The Lab System — one glyph per Lab; levels 1–3 as marks on the rim, complete = star plate
    **{f'lab-{lab}-level-{lv}': ('hexagon', 'gunmetal', g, f'marks:{lv}', s) for lab, g, s in LABS for lv in (1, 2, 3)},
    **{f'lab-{lab}-complete': ('hexagon', 'gunmetal', g, 'star', s) for lab, g, s in LABS},
    'lab-all-complete':       ('hexagon', 'gunmetal', g_all_labs, 'star', 1.05),
    # Consistency
    'weekly-goal':  ('squircle', 'champagne', g_check, None, 1.25),
    # Coaching — the summit journey
    'coaching-first-session': ('shield', 'antique', g_key, '1', .98),
    'coaching-first-week':    ('shield', 'antique', g_compass, None, 1.1),
    'coaching-first-month':   ('shield', 'antique', g_path, None, 1.1),
    'coaching-5-sessions':    ('shield', 'antique', g_mountain, '5', .98),
    'coaching-3-months':      ('shield', 'antique', g_summit_flag, None, 1.1),
    'coaching-10-sessions':   ('shield', 'antique', g_sunrise, '10', .95),
    # Birthday
    'birthday':     ('star', 'pearl-rose', g_cake, None, 1.0),
}

for old in os.listdir(OUT):
    if old.endswith('.svg'):
        os.remove(os.path.join(OUT, old))
for bid, (shape, finish, glyph, number, scale) in BADGES.items():
    cy = 98 if number else 116
    with open(os.path.join(OUT, f'{bid}.svg'), 'w') as fh:
        fh.write(medal(bid, shape, finish, glyph, number, scale, cy))
    # Below 48 px: no number plate, no level marks; the glyph grows to use the room
    with open(os.path.join(OUT, f'{bid}-small.svg'), 'w') as fh:
        fh.write(medal(f'{bid}-small', shape, finish, glyph, None, scale * (1.12 if number else 1.0), 116))
print(len(BADGES), 'badges written (+ -small variants)')
