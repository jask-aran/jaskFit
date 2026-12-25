# Exercise figures

Every figure is data in `exercises.py`, drawn by the same code: one anatomical character, one set of equipment, one look.

## Draw them

Once, from the root of the repository (Python 3.13; Blender comes as a Python package, about 430 MB):

```bash
uv venv -p 3.13 .local/figures && uv pip install -p .local/figures bpy==5.3.1 numpy pillow scipy
```

Everything:

```bash
.local/figures/bin/python scripts/figures/build.py
```

A named few:

```bash
.local/figures/bin/python scripts/figures/build.py "Hammer curl, dumbbell" "Bench press, barbell"
```

On Windows the interpreter is `.local\figures\Scripts\python.exe` (not tried there yet).

Allow 6 to 7 minutes of one core per animation, so all 92 take about 2.5 hours on 4 cores and 75 minutes on 8. Set `--jobs` to
the number of cores; each needs about 1 GB of memory. Names can be given to redraw part of the set.

The command fails if any figure fails a check. It writes

- `figures-out/v3/<slug>.webp`, the animation, 640×480 at 15 fps, under 150 KB
- `public/figures/<slug>.webp`, the still, 192×144
- `figures-out/sheets/<slug>.webp`, five moments of the lift to compare with how it is really done

Other ways to run it, all of which also take names:

| Flag | What it does |
|---|---|
| `--check` | Checks only, nothing drawn. About 4 minutes for all 92 on 4 cores |
| `--draft` | Checks, and three rough pictures of each in `.local/drafts` |
| `--sheet` | Checks, contact sheets and stills, no animations |
| `--jobs N` | How many are drawn at once (default 2). Each takes an equal share of the cores |
| `--samples N` | Light samples per pixel (default 16). More is slower and slightly smoother |

Nothing is drawn as pure background colour: where no frame draws anything the picture is see-through, because lossy
WebP can't hold `#1a1c1f` exactly. Put the figures on that colour.

The app loads animations from `figures/v3/` on the update host, so upload them before releasing a build with this change.

## What is where

| File | What it does |
|---|---|
| `exercises.py` | The exercises: equipment, body position, hand path, muscles, camera, and what must be true of the lift |
| `motion.py` | Tempo, paths, resting the body on its pads |
| `body.py` | Skeleton, inverse kinematics, gripping hands, skin, muscles that swell as they shorten |
| `muscles.py` | Each muscle from origin to insertion, and which belong to the app's muscle groups |
| `kit.py` | Equipment, with the solids the checks measure against |
| `stage.py` | Cameras, lights, floor, materials, drawing |
| `checks.py`, `test_checks.py` | The checks, and proof that they catch a broken figure |
| `make_body.py` | Rebuilds `body.npz` from MakeHuman's files. Only needed to change the body |

## Add or change an exercise

Copy the nearest one in `exercises.py`. Give the path of the hands for the left side (the right mirrors it), the
direction the thumb points along the handle, and which way the elbow goes; the joints follow. State what the lift must
do under `expect`. Run `--check`, then `--sheet`, and look at the sheet before drawing the animation.
