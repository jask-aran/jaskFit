"""Draws the exercise figures: figures.json here has one per built-in exercise, by its name in src/domain/exercises.ts.

    uv run --no-project --with numpy --with pillow python scripts/figures/build.py OUT [name…]

OUT/<slug>.webp is the animation, for the update bucket (jaskfit/figures/v2/); public/figures/<slug>.webp is a small still
that ships in the app. A new look needs a new folder in the bucket (v3) and in src/ui/Figure.tsx: phones keep these for good.
muscles is the first of musclesOf() for the movement, secondary the rest.
"""

import json
import re
import sys
from multiprocessing import Pool
from pathlib import Path

import render

HERE = Path(__file__).parent
STILLS = HERE.parent.parent / "public" / "figures"


def slug(name):
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", name.lower()))


def draw(job):
    name, fig, out = job
    problems = render.problems(fig) if len(fig["poses"]) > 1 else []
    keys = render.render(fig, only_keys=True)
    keys[min(1, len(keys) - 1)].resize((192, 144), render.Image.LANCZOS).save(STILLS / f"{slug(name)}.webp", quality=78, method=6)
    frames = render.render(fig) if len(keys) > 1 else keys
    render.save(frames, out / f"{slug(name)}.webp")
    return name, problems


if __name__ == "__main__":
    out, only = Path(sys.argv[1]), sys.argv[2:]
    out.mkdir(parents=True, exist_ok=True)
    STILLS.mkdir(parents=True, exist_ok=True)
    figures = json.loads((HERE / "figures.json").read_text())
    with Pool(6) as pool:
        for name, problems in pool.imap_unordered(draw, [(n, f, out) for n, f in figures.items() if not only or n in only]):
            for p in problems:
                print(f"{name}: {p}")
