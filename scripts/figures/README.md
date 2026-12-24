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

Only the exercises in `exercises.py` are drawn, 3 of 72 so far. An animation took about 10 minutes on a 4-core machine
drawing three at once with `--samples 24`. More cores help; `--jobs` sets how many are drawn at once.

`--check` runs the checks without drawing (seconds); `--sheet` draws the contact sheets only (about a minute each).
The command fails if any figure fails a check. It writes

- `figures-out/v3/<slug>.webp`, the animation, 640×480 at 15 fps
- `public/figures/<slug>.webp`, the still, 192×144
- `figures-out/sheets/<slug>.webp`, five moments of the lift to compare with how it is really done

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
| `figures.json` | Muscle lists of the exercises not redrawn yet, from the old set. Goes when the last one is done |

## Add or change an exercise

Copy the nearest one in `exercises.py`. Give the path of the hands for the left side (the right mirrors it), the
direction the thumb points along the handle, and which way the elbow goes; the joints follow. State what the lift must
do under `expect`. Run `--check`, then `--sheet`, and look at the sheet before drawing the animation.
