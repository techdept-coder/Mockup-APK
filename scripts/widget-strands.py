"""Generates the faint hair strands behind the widgets, as Android vectors and as SVG data URIs for the app's preview."""
import math, random, re, urllib.parse

REPO = __import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__))) + '/'


def strands(w, h, seed):
    rnd = random.Random(seed)
    out = []
    # A bundle sweeping up from the lower left to the upper right, like the tail of the Spark S.
    n = 18
    for i in range(n):
        k = (i - (n - 1) / 2) / ((n - 1) / 2)  # -1..1 across the bundle
        end = k * h * 0.05 + rnd.uniform(-1, 1) * h * 0.015
        mid = k * h * 0.16 + rnd.uniform(-1, 1) * h * 0.03
        x0, y0 = -0.06 * w, 0.86 * h + end
        x3, y3 = 1.06 * w, 0.18 * h + end * 1.2
        x1, y1 = 0.34 * w, 1.08 * h + mid
        x2, y2 = 0.62 * w, -0.06 * h + mid
        out.append((f'M{x0:.1f},{y0:.1f}C{x1:.1f},{y1:.1f} {x2:.1f},{y2:.1f} {x3:.1f},{y3:.1f}', None))
    # Loose ends that peel off the bundle.
    for j in range(4):
        t = 0.3 + j * 0.13
        sx, sy = t * w, (0.95 - t * 0.85) * h + rnd.uniform(-1, 1) * h * 0.04
        ex, ey = sx + w * rnd.uniform(0.12, 0.2), sy - h * rnd.uniform(0.18, 0.3)
        cx, cy = sx + w * 0.02, sy - h * 0.2
        out.append((f'M{sx:.1f},{sy:.1f}Q{cx:.1f},{cy:.1f} {ex:.1f},{ey:.1f}', None))
    styled = []
    for idx, (d, _) in enumerate(out):
        if idx == 5:
            color, alpha, width = '#F2A2DC', 0.16, 0.9
        elif idx == 12:
            color, alpha, width = '#FFD48A', 0.14, 0.8
        else:
            color, alpha, width = '#FFFFFF', rnd.uniform(0.06, 0.12), rnd.choice([0.7, 0.9, 1.1, 1.3])
        styled.append((d, color, alpha, width))
    return styled


def vector(w, h, paths, dp_w, dp_h):
    body = '\n'.join(
        f'    <path android:pathData="{d}" android:strokeColor="{c}" android:strokeAlpha="{a:.2f}" android:strokeWidth="{sw}" android:strokeLineCap="round" android:fillColor="#00000000" />'
        for d, c, a, sw in paths
    )
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Generated: faint hair strands behind the widgets, matching the app's preview in src/index.css. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="{dp_w}dp"
    android:height="{dp_h}dp"
    android:viewportWidth="{w}"
    android:viewportHeight="{h}">
{body}
</vector>
'''


def svg(w, h, paths):
    body = ''.join(
        f"<path d='{d}' stroke='{c}' stroke-opacity='{a:.2f}' stroke-width='{sw}' stroke-linecap='round' fill='none'/>" for d, c, a, sw in paths
    )
    raw = f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {w} {h}' preserveAspectRatio='xMidYMid slice'>{body}</svg>"
    return 'url("data:image/svg+xml,' + urllib.parse.quote(raw, safe="/:=' ,.-") + '")'


wide = strands(400, 200, 7)
square = strands(200, 200, 11)
open(REPO + 'android/app/src/main/res/drawable/bg_strands_wide.xml', 'w').write(vector(400, 200, wide, 400, 200))
open(REPO + 'android/app/src/main/res/drawable/bg_strands_square.xml', 'w').write(vector(200, 200, square, 200, 200))

css_path = REPO + 'src/index.css'
css = open(css_path).read()
block = f"""/* strands:start - generated with the widget's Android vectors, so the preview matches the home screen */
:root {{
  --strands-wide: {svg(400, 200, wide)};
  --strands-square: {svg(200, 200, square)};
}}
/* strands:end */
"""
if 'strands:start' in css:
    css = re.sub(r'/\* strands:start.*?/\* strands:end \*/\n', lambda _: block, css, flags=re.S)
else:
    css += '\n' + block
open(css_path, 'w').write(css)
print('ok', len(wide), len(square))
