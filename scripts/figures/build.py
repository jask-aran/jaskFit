"""Draws the exercise figures. See README.md.

    python scripts/figures/build.py                 every exercise: animation, still, contact sheet, checks
    python scripts/figures/build.py "Pec deck" …    only these
    python scripts/figures/build.py --check …       the checks alone, no drawing (seconds)
    python scripts/figures/build.py --sheet …       checks and contact sheets, no animation
"""

import argparse
import re
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
MOVING, SHEETS, STILLS = ROOT / "figures-out/v3", ROOT / "figures-out/sheets", ROOT / "public/figures"


def slug(name):
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", name.lower()))


def frame_up(stage, ex, frames, skins, np):
    """One framing rule: person and moving load fill the safe width or the height, whichever comes first, within a small
    range of scales, so figures keep the same size next to each other."""
    pts = []
    for (_, _, groups), v in list(zip(frames, skins))[::4]:
        pts.append(v[::9])
        pts += [q["verts"] @ groups[q["group"]][:3, :3].T + groups[q["group"]][:3, 3] for q in ex.kit.parts if q["group"] in ("bar", "bell.L", "bell.R")]
    pts = np.vstack(pts)
    pts = np.vstack([pts, [*pts[:, :2].mean(0), 0]])        # and always the floor under them
    aim, scale = (pts.min(0) + pts.max(0)) / 2, 230
    for _ in range(12):
        stage.aim(ex.data["view"], aim, scale)
        px = stage.project(pts)
        lo, hi = px.min(0), px.max(0)
        R = np.array(stage.cam.matrix_world)[:3, :3]
        off = (lo + hi) / 2 - [320, 240 + 8]
        aim = aim + (R[:, 0] * off[0] - R[:, 1] * off[1]) / scale
        fit = scale * min(470 / (hi[0] - lo[0]), 412 / (hi[1] - lo[1]))
        scale = float(np.clip(fit, 170, 290))
    stage.aim(ex.data["view"], aim, scale)
    stage.floor((skins[0][:, :2].max(0) + skins[0][:, :2].min(0)) / 2, 180 / scale)


def draw(name, mode, samples, threads):
    import stage as st          # noqa: brings up Blender
    import bpy
    import numpy as np
    from mathutils import Matrix
    from PIL import Image, ImageDraw

    import checks
    from exercises import EXERCISES
    from motion import FPS, Exercise

    began = time.time()
    ex = Exercise(name, EXERCISES[name])
    memo = {}
    for s in ex.progress:
        if s not in memo:
            f = ex.frame(s)
            memo[s] = f, ex.body.skin(f[0])
    frames, skins = [memo[s][0] for s in ex.progress], [memo[s][1] for s in ex.progress]

    stage = st.Stage(samples=samples, threads=threads)
    frame_up(stage, ex, frames, skins, np)
    problems = checks.run(ex, frames, skins, stage)
    if mode == "draft":             # three small rough pictures, for looking at many at once
        stage.scene.render.resolution_x, stage.scene.render.resolution_y = 400, 300
    if mode != "check":
        ex.body.flesh()
        swell = ex.body.flex(skins)
        stage.person(ex.body, ex.body.anatomy(skins[0], swell, 0), ex.data["muscles"], ex.data["secondary"], ex.data.get("sides", "LR"))
        groups = {}
        for i, q in enumerate(ex.kit.parts):
            groups.setdefault(q["group"], []).append(stage.mesh(f"kit{i}", q["verts"], q["faces"], q["mat"], q["smooth"], q["bevel"]))

        def shot(k):
            stage.pose(ex.body.anatomy(skins[k], swell, k))
            for g, obs in groups.items():
                for o in obs:
                    o.matrix_world = Matrix(frames[k][2][g].tolist())
            return stage.shoot()

        n = len(frames)
        if mode == "draft":
            sheet = Image.new("RGB", (1200, 300), st.BG)
            for i, k in enumerate((0, ex.moments[2], ex.moments[4]) if "cycle" not in ex.data else ex.moments[:3]):
                sheet.paste(shot(k), (400 * i, 0))
            ImageDraw.Draw(sheet).text((8, 4), name, fill=(200, 205, 215))
            (ROOT / ".local/drafts").mkdir(parents=True, exist_ok=True)
            sheet.save(ROOT / f".local/drafts/{slug(name)}.png")
        elif mode == "sheet":
            shots = [shot(k) for k in ex.moments]
        else:
            done = {}
            for k in range(n):
                if ex.progress[k] not in done:
                    done[ex.progress[k]] = shot(k)
            pics = [done[s] for s in ex.progress]
            shots = [pics[k] for k in ex.moments]
            save(pics, MOVING / f"{slug(name)}.webp", 1000 / FPS)
    if mode in ("all", "sheet"):
        cut([still(shots[ex.data.get("still", ex.moments.index(ex.turn))])])[0].save(STILLS / f"{slug(name)}.webp", quality=88, method=6)
        sheet = Image.new("RGB", (640 * 3, 960), st.BG)
        for i, im in enumerate(shots):
            sheet.paste(im, (640 * (i % 3), 480 * (i // 3)))
        d = ImageDraw.Draw(sheet)
        for i, t in enumerate(("start", "quarter", "half", "three quarters", "turnaround") if "cycle" not in ex.data else ("0", "1/5", "2/5", "3/5", "4/5")):
            d.text((640 * (i % 3) + 12, 480 * (i // 3) + 10), t, fill=(150, 155, 165))
        small = still(shots[ex.data.get("still", ex.moments.index(ex.turn))])
        sheet.paste(small, (1280 + 80, 480 + 60))
        sheet.paste(small.resize((64, 48), Image.LANCZOS), (1280 + 320, 480 + 60))
        d.text((1360, 700), name + "\nstill as it ships, and at list size", fill=(150, 155, 165))
        SHEETS.mkdir(parents=True, exist_ok=True)
        sheet.save(SHEETS / f"{slug(name)}.webp", quality=88, method=6)
    size = f", {(MOVING / f'{slug(name)}.webp').stat().st_size / 1024:.0f} KB" if mode == "all" else ""
    print(f"{'FAIL' if problems else 'ok  '} {name} ({time.time() - began:.0f} s{size})", *("     " + p for p in problems), sep="\n", flush=True)
    return not problems


def still(im):
    from PIL import Image
    return im.resize((192, 144), Image.LANCZOS)


def cut(pics):
    """Where no frame draws anything the picture is see-through: lossy WebP cannot hold #1a1c1f exactly, the page can.
    One mask for the whole loop, in blocks of eight, costs next to nothing."""
    import numpy as np
    from PIL import Image

    import stage as st
    a = [np.asarray(p.convert("RGB")) for p in pics]
    h, w = a[0].shape[:2]
    seen = np.any([np.abs(x.astype(int) - np.array(st.BG)).max(2).reshape(h // 8, 8, w // 8, 8).max((1, 3)) > 1 for x in a], 0)
    seen = np.kron(seen, np.ones((8, 8), bool)) * np.uint8(255)
    return [Image.fromarray(np.dstack([x, seen]), "RGBA") for x in a]


def save(pics, path, ms):
    """Animated WebP under 150 KB, with a whole frame every dozen so nothing that has moved on leaves specks behind."""
    path.parent.mkdir(parents=True, exist_ok=True)
    pics = cut(pics)
    times = [round((i + 1) * ms) - round(i * ms) for i in range(len(pics))]
    for q in (80, 72, 64, 56, 48, 40, 32):
        pics[0].save(path, save_all=True, append_images=pics[1:], duration=times, loop=0, quality=q, method=6, kmin=9, kmax=12)
        if path.stat().st_size < 150 * 1024:
            return
    raise SystemExit(f"FAIL {path.name} is over 150 KB")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("names", nargs="*")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--sheet", action="store_true")
    ap.add_argument("--draft", action="store_true", help="checks and three small pictures in .local/drafts")
    ap.add_argument("--samples", type=int, default=16)
    ap.add_argument("--jobs", type=int, default=2, help="exercises drawn at once")
    ap.add_argument("--one", action="store_true", help=argparse.SUPPRESS)
    a = ap.parse_args()
    sys.path.insert(0, str(HERE))
    mode = "check" if a.check else "sheet" if a.sheet else "draft" if a.draft else "all"
    if a.one:
        import os
        sys.exit(not draw(a.names[0], mode, a.samples, max(1, (os.cpu_count() or 4) // a.jobs)))
    names = a.names
    if not names:
        import bpy  # noqa: F401
        from exercises import EXERCISES
        names = list(EXERCISES)
    # a process each: Blender keeps one scene per process
    from concurrent.futures import ThreadPoolExecutor
    flags = [f"--{mode}"] if mode != "all" else []
    go = lambda n: subprocess.run([sys.executable, __file__, "--one", *flags, "--samples", str(a.samples), "--jobs", str(a.jobs), n], capture_output=True, text=True)
    bad = 0
    with ThreadPoolExecutor(4 if a.check else a.jobs) as pool:
        for n, r in zip(names, pool.map(go, names)):
            lines = [x for x in r.stdout.splitlines() if x.startswith(("ok  ", "FAIL", "     "))]
            print(*(lines or [f"FAIL {n} did not finish", r.stderr[-3000:]]), sep="\n", flush=True)
            bad += r.returncode != 0
    print(f"{len(names) - bad} of {len(names)} passed")
    sys.exit(bool(bad))
