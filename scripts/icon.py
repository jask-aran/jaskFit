"""Draws the launcher icon: the macro ring on the app's dark ground, its gaps with parallel edges as in the app
(src/domain/ring.ts). Writes every density under android/app/src/main/res. Needs Pillow.   python3 scripts/icon.py"""
import math
from pathlib import Path
from PIL import Image, ImageDraw

RES = Path(__file__).resolve().parent.parent / "android/app/src/main/res"
GROUND, PARTS = (19, 20, 22, 255), [(0, 144, (240, 126, 100)), (144, 270, (232, 184, 75)), (270, 360, (180, 145, 242))]
OUT, IN, GAP, S = 0.25, 0.175, 0.036, 8   # of the foreground's side; S: drawn this many times larger, then scaled down

def ring(side, scale=1.0):
    n = side * S; img = Image.new("RGBA", (n, n), (0, 0, 0, 0)); d = ImageDraw.Draw(img); c = n / 2
    ro, ri, g = OUT * n * scale, IN * n * scale, GAP * n * scale
    p = lambda r, a: (c + r * math.sin(a), c - r * math.cos(a))
    for a, b, col in PARTS:
        a, b = math.radians(a), math.radians(b); o, i = math.asin(g / 2 / ro), math.asin(g / 2 / ri)
        arc = lambda r, x, y: [p(r, x + (y - x) * k / 240) for k in range(241)]
        d.polygon(arc(ro, a + o, b - o) + arc(ri, b - i, a + i), fill=col + (255,))
    return img

for name, dp in {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}.items():
    out, fg, px = RES / f"mipmap-{name}", int(108 * dp), int(48 * dp)
    ring(fg).resize((fg, fg), Image.LANCZOS).save(out / "ic_launcher_foreground.png")
    for file, radius in (("ic_launcher", 0.19), ("ic_launcher_round", 0.5)):
        n = px * S; img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
        ImageDraw.Draw(img).rounded_rectangle((0, 0, n - 1, n - 1), radius * n, fill=GROUND)
        img.alpha_composite(ring(px, 1.2)); img.resize((px, px), Image.LANCZOS).save(out / f"{file}.png")
