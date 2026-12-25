"""Bakes the one character into body.npz from MakeHuman's CC0 assets (see ASSETS.md). Only needed to change the body.

    python scripts/figures/make_body.py PATH/TO/mpfb2-master

Takes the base mesh, blends the body-shape targets, keeps the skin faces only, simplifies the rig to the bones the
figures pose and smooths the face into a mannequin's. The muscles are laid on it by muscles.py. Metres, Z up, facing -Y, left is +X.
"""

import gzip
import json
import sys
from pathlib import Path

import bpy  # noqa: F401  first: it puts Blender's own modules on the path
import numpy as np
import scipy.sparse as sp

HERE = Path(__file__).parent
HEIGHT = 1.78

TARGETS = [  # (file under targets/, weight)
    ("macrodetails/caucasian-male-young", 1 / 3), ("macrodetails/african-male-young", 1 / 3), ("macrodetails/asian-male-young", 1 / 3),
    ("macrodetails/universal-male-young-averagemuscle-averageweight", .0),
    ("macrodetails/universal-male-young-maxmuscle-averageweight", 1.0),
    ("macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions", .15),
    ("macrodetails/proportions/male-young-maxmuscle-averageweight-idealproportions", .55),
]


def drop(name):
    """Bones the figures never move on their own, and what carries their skin instead."""
    base = name.split(".")[0]
    side = name[len(base):]
    if base == "breast":
        return "spine02"
    if base.startswith("toe"):
        return "toes" + side
    if base.startswith(("metacarpal",)):
        return "wrist" + side
    return None


def load(data):
    verts, faces, groups, group = [], [], {}, None
    for line in open(data / "3dobjs/base.obj"):
        p = line.split()
        if not p:
            continue
        if p[0] == "v":
            verts.append([float(x) for x in p[1:4]])
        elif p[0] == "g":
            group = p[1]
        elif p[0] == "f":
            f = [int(x.split("/")[0]) - 1 for x in p[1:]]
            groups.setdefault(group, set()).update(f)
            if group == "body":
                faces.append(f if len(f) == 4 else f + [f[-1]])
    v = np.array(verts)
    for name, w in TARGETS:
        with gzip.open(data / f"targets/{name}.target.gz", "rt") as fh:
            for line in fh:
                p = line.split()
                if len(p) == 4 and not p[0].startswith("#"):
                    v[int(p[0])] += w * np.array([float(x) for x in p[1:]])
    v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
    return v, np.array(faces), groups


def main(root):
    data = Path(root) / "src/mpfb/data"
    v, faces, groups = load(data)
    body = np.unique(faces)
    lo, hi = v[body, 2].min(), v[body, 2].max()
    v = (v - [0, 0, lo]) * HEIGHT / (hi - lo)

    rig = json.loads((data / "rigs/standard/rig.default.json").read_text())
    rig = rig.get("bones", rig)
    weights = json.loads((data / "rigs/standard/weights.default.json").read_text())["weights"]
    cube = lambda n: v[sorted(groups[n])].mean(0)

    def point(end):
        s = end["strategy"]
        if s == "CUBE":
            return cube(end["cube_name"])
        if s == "VERTEX":
            return v[end["vertex_index"]]
        return v[end["vertex_indices"]].mean(0)

    keep, carrier = [], {}
    for name in rig:
        to = drop(name)
        if to is None:
            p = name
            while p and p != "head":
                p = rig[p]["parent"]
            to = "head" if p == "head" else name
        carrier[name] = to
        if to == name:
            keep.append(name)
    heads = {n: point(rig[n]["head"]) for n in keep}
    tails = {n: point(rig[n]["tail"]) for n in keep}
    parents = {}
    for n in keep:
        p = rig[n]["parent"]
        parents[n] = carrier[p] if p else ""
    for s in ("L", "R"):
        n = "toes." + s
        keep.append(n)
        roots = [cube(f"joint-{s.lower()}-toe-{i}-1") for i in range(1, 6)]
        heads[n], tails[n], parents[n] = np.mean(roots, 0), cube(f"joint-{s.lower()}-toe-2-4"), "foot." + s
        heads[n] = heads[n] * [1, 1, 1]
    order = []
    while len(order) < len(keep):
        order += [n for n in keep if n not in order and (parents[n] == "" or parents[n] in order)]
    index = {n: i for i, n in enumerate(order)}
    W = np.zeros((len(v), len(order)))
    for n, pairs in weights.items():
        for i, w in pairs:
            W[i, index[carrier[n]]] += w

    remap = -np.ones(len(v), int)
    remap[body] = np.arange(len(body))
    f, V, W = remap[faces], v[body], W[body]

    V, W, f, A = mannequin(V, f, W, index["head"])
    W[W < .004] = 0
    W /= W.sum(1, keepdims=True)

    # fingers a little fuller, so a closed hand reads as one fist when it is a dozen pixels wide
    q = np.vstack([f[:, :3], f[:, [0, 2, 3]]])
    c = np.cross(V[q[:, 1]] - V[q[:, 0]], V[q[:, 2]] - V[q[:, 0]])
    nrm = np.stack([np.bincount(q.ravel(), np.repeat(c[:, k], 3), len(V)) for k in range(3)], 1)
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    V = V + nrm * (.0014 * W[:, [i for n, i in index.items() if n.startswith("finger")]].sum(1))[:, None]

    ii, bb = np.nonzero(W)
    np.savez_compressed(HERE / "body.npz", verts=V.astype("f4"), faces=f.astype("i4"), wi=ii.astype("i4"), wb=bb.astype("i2"),
                        ww=W[ii, bb].astype("f4"), bones=np.array(order), parents=np.array([parents[n] for n in order]),
                        heads=np.array([heads[n] for n in order]).astype("f4"), tails=np.array([tails[n] for n in order]).astype("f4"))
    print(len(V), "vertices", len(order), "bones", (HERE / "body.npz").stat().st_size // 1024, "KB")


def adjacency(n, f):
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]])
    e = e[e[:, 0] != e[:, 1]]
    A = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
    A = ((A + A.T) > 0).astype(float)
    return sp.diags(1 / np.asarray(A.sum(1)).ravel()) @ A


def mannequin(V, f, W, head):
    """Seals the eyes, mouth and nostrils and melts the features, so nobody in particular is looking out."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    c = np.array([0, -.06, 1.665])
    d = V - c
    r = np.linalg.norm(d, axis=1)
    d = d / r[:, None]
    front = (W[:, head] > .5) & (d[:, 1] < -.35) & (V[:, 2] > 1.565)
    tree = BVHTree.FromPolygons([tuple(map(float, v)) for v in V], [tuple(dict.fromkeys(map(int, q))) for q in f])
    hidden = np.zeros(len(V), bool)
    for i in np.nonzero(front | (np.linalg.norm(V - [0, -.1, 1.65], axis=1) < .06))[0]:
        hidden[i] = tree.ray_cast(Vector(map(float, c + d[i] * (r[i] + .0015))), Vector(map(float, d[i])))[0] is not None or r[i] < .075
    f = f[~hidden[f].any(1)]
    # fans over the holes that leaves
    e = {}
    for q in f:
        q = list(dict.fromkeys(map(int, q)))
        for a, b in zip(q, q[1:] + q[:1]):
            e[(a, b)] = 1
    nxt = {b: a for a, b in e if (b, a) not in e}
    extraV, extraW, extraF = [], [], []
    while nxt:
        start, loop = next(iter(nxt)), []
        x = start
        while x in nxt:
            loop.append(x)
            x = nxt.pop(x)
        k = len(V) + len(extraV)
        extraV.append(V[loop].mean(0))
        extraW.append(W[loop].mean(0))
        extraF += [[a, b, k, k] for a, b in zip(loop, loop[1:] + loop[:1])]
    print(len(extraV), "holes sealed")
    V, W, f = np.vstack([V, *extraV]), np.vstack([W, *extraW]), np.vstack([f, *extraF])
    used = np.unique(f)
    m = -np.ones(len(V), int)
    m[used] = np.arange(len(used))
    V, W, f = V[used], W[used], m[f]
    A = adjacency(len(V), f)
    d = V - c
    blend = np.clip((-d[:, 1] / np.linalg.norm(d, axis=1) - .25) / .35, 0, 1) * (W[:, head] > .5) * np.clip((V[:, 2] - 1.55) / .02, 0, 1)
    for _ in range(26):
        V = V + (blend * .6)[:, None] * (A @ V - V)
    # smoothing shrinks: bring the face back out a little
    d = V - c
    V = V + d * (blend * .035)[:, None]
    return V, W, f, A


if __name__ == "__main__":
    main(sys.argv[1])
