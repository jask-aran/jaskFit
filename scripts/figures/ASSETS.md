# Assets and licences

Only CC0 material or our own work goes into the figures.

| What | Where it is | Source | Licence |
|---|---|---|---|
| Body mesh, body-shape targets, skeleton and skin weights | baked into `body.npz` by `make_body.py` | MPFB 2 (MakeHuman), `src/mpfb/data`: `3dobjs/base.obj`, `targets/macrodetails/`, `rigs/standard/rig.default.json`, `weights.default.json`, from <https://github.com/makehumancommunity/mpfb2> | CC0 1.0, by section C of its `LICENSE.md` and `LICENSE.ASSETS.md` (read 24 December 2026) |
| Muscles | `muscles.py` | Built for this project: outlines and fibre directions given as points on the body above. The layout was compared by eye with the Z-Anatomy atlas (CC BY-SA 4.0); no mesh, texture or data from it was copied, and none of it is in this repository | our own |
| Equipment | `kit.py` | Built by code for this project | our own |
| Poses, camera, lights, materials | the other files here | Written for this project | our own |

MPFB's program code is GPLv3. None of it is copied or run: `make_body.py` only reads the CC0 data files.

Blender (`bpy`, GPL) is a tool used to draw the pictures. It isn't shipped, and its licence doesn't cover what it draws.
