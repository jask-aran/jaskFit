"""The muscles, as anatomy: every one a sheet of fibres from its origin to its insertion, laid on the character at rest.

A muscle is a few rows of points, origin first, insertion last; each row runs across the fibres. Points are named by
where they lie on the body, and found on its surface:
    F(x, z)  seen from the front      B(x, z)  from behind      S(y, z)  from the side      T(x, y)  from above
    UA/FA/TH/SH(t, angle)  on the upper arm, forearm, thigh or shin: t from its upper joint (0) to its lower (1), angle
                           about it from the front (0) to the outside (90), back (180) and inside (270)
Left side only, metres and degrees; the right is its mirror. This is original work, drawn for these figures.
"""

import hashlib
import tempfile
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree


def _p(kind):
    return lambda a, b: (kind, a, b)


F, B, S, T, UA, FA, TH, SH = (_p(k) for k in ("F", "B", "S", "T", "UA", "FA", "TH", "SH"))
#   name: (relief in mm, [rows])
MUSCLES = {
    # chest and shoulder
    "pec clavicular": (7, [[F(.118, 1.458), F(.07, 1.45), F(.014, 1.438)], [F(.155, 1.44), F(.115, 1.418), F(.07, 1.402)], [F(.196, 1.412), F(.19, 1.4), F(.183, 1.388)]]),
    "pec sternal": (9, [[F(.01, 1.43), F(.009, 1.37), F(.012, 1.31), F(.05, 1.276)], [F(.075, 1.4), F(.085, 1.36), F(.09, 1.31), F(.105, 1.272)],
                        [F(.14, 1.392), F(.15, 1.362), F(.155, 1.325), F(.158, 1.296)], [F(.19, 1.39), F(.198, 1.378), F(.203, 1.362), F(.203, 1.348)]]),
    "delt front": (8, [[T(.118, -.05), T(.15, -.045), T(.186, -.032)], [UA(.02, 345), UA(.03, 20), UA(.02, 52)], [UA(.25, 10), UA(.24, 32), UA(.24, 58)], [UA(.52, 66), UA(.52, 70), UA(.52, 76)]]),
    "delt side": (8, [[T(.186, -.032), T(.196, 0), T(.186, .026)], [UA(.02, 52), UA(.03, 90), UA(.02, 126)], [UA(.24, 58), UA(.24, 92), UA(.24, 126)], [UA(.54, 76), UA(.54, 86), UA(.54, 96)]]),
    "delt rear": (8, [[T(.186, .026), B(.15, 1.452), B(.105, 1.432)], [UA(.02, 126), UA(.04, 160), B(.165, 1.405)], [UA(.24, 126), UA(.24, 150), UA(.22, 178)], [UA(.52, 96), UA(.52, 102), UA(.52, 108)]]),
    # upper arm
    "biceps long": (8, [[UA(.2, 8), UA(.2, 30)], [UA(.45, 2), UA(.45, 48)], [UA(.7, 2), UA(.7, 52)], [UA(.88, 0), UA(.88, 26)], [UA(1, 2), UA(1, 10)]]),
    "biceps short": (8, [[UA(.2, 335), UA(.2, 6)], [UA(.45, 318), UA(.45, 2)], [UA(.7, 312), UA(.7, 2)], [UA(.88, 332), UA(.88, 0)], [UA(1, 350), UA(1, 2)]]),
    "brachialis": (4, [[UA(.5, 60), UA(.5, 82)], [UA(.75, 54), UA(.75, 84)], [UA(.98, 30), UA(.98, 48)]]),
    "brachialis inner": (3, [[UA(.5, 300), UA(.5, 314)], [UA(.75, 288), UA(.75, 310)], [UA(.98, 318), UA(.98, 338)]]),
    "triceps lateral": (8, [[UA(.26, 128), UA(.26, 160)], [UA(.42, 100), UA(.42, 168)], [UA(.62, 92), UA(.62, 164)], [UA(.82, 118), UA(.82, 160)]]),
    "triceps long": (8, [[UA(.3, 172), UA(.3, 196)], [UA(.42, 170), UA(.42, 234)], [UA(.6, 182), UA(.6, 262)], [UA(.82, 196), UA(.82, 238)]]),
    "triceps medial": (4, [[UA(.64, 94), UA(.64, 112)], [UA(.8, 92), UA(.8, 120)], [UA(.96, 118), UA(.96, 140)]]),
    "triceps tendon": (2.5, [[UA(.6, 169), UA(.6, 179)], [UA(.78, 160), UA(.75, 196)], [UA(.99, 165), UA(.99, 200)]]),
    # forearm
    "brachioradialis": (6, [[UA(.8, 62), UA(.8, 86)], [FA(.06, 30), FA(.06, 68)], [FA(.28, 8), FA(.28, 50)], [FA(.55, 352), FA(.55, 24)], [FA(.92, 352), FA(.92, 6)]]),
    "extensor radialis": (5, [[UA(.9, 88), UA(.9, 104)], [FA(.12, 68), FA(.12, 98)], [FA(.35, 50), FA(.35, 84)], [FA(.65, 24), FA(.65, 56)], [FA(.94, 18), FA(.94, 40)]]),
    "extensor digitorum": (5, [[FA(.03, 98), FA(.03, 114)], [FA(.25, 90), FA(.25, 130)], [FA(.5, 78), FA(.5, 122)], [FA(.75, 62), FA(.75, 106)], [FA(.96, 66), FA(.96, 104)]]),
    "extensor ulnaris": (5, [[FA(.05, 116), FA(.05, 134)], [FA(.3, 132), FA(.3, 166)], [FA(.6, 124), FA(.6, 158)], [FA(.94, 118), FA(.94, 142)]]),
    "flexor ulnaris": (5, [[FA(.02, 232), FA(.02, 252)], [FA(.25, 176), FA(.25, 232)], [FA(.5, 172), FA(.5, 222)], [FA(.94, 190), FA(.94, 216)]]),
    "palmaris": (5, [[FA(.02, 252), FA(.02, 272)], [FA(.25, 232), FA(.25, 274)], [FA(.5, 224), FA(.5, 268)], [FA(.94, 246), FA(.94, 272)]]),
    "flexor radialis": (5, [[FA(.02, 272), FA(.02, 292)], [FA(.25, 276), FA(.25, 324)], [FA(.5, 270), FA(.5, 326)], [FA(.94, 286), FA(.94, 318)]]),
    # trunk
    "abs 1": (6, [[F(.008, 1.262), F(.056, 1.256)], [F(.007, 1.205), F(.066, 1.202)]]),
    "abs 2": (6, [[F(.007, 1.2), F(.067, 1.197)], [F(.007, 1.145), F(.07, 1.142)]]),
    "abs 3": (6, [[F(.007, 1.14), F(.07, 1.137)], [F(.007, 1.085), F(.069, 1.082)]]),
    "abs 4": (5, [[F(.007, 1.08), F(.069, 1.077)], [F(.006, 1.0), F(.056, 1.0)], [F(.004, .935), F(.022, .935)]]),
    "oblique": (6, [[S(-.01, 1.225), S(.03, 1.165), S(.045, 1.075)], [S(-.05, 1.2), S(-.03, 1.13), S(-.01, 1.055)], [F(.1, 1.18), F(.115, 1.1), F(.13, 1.03)], [F(.074, 1.17), F(.077, 1.08), F(.088, .995)]]),
    "serratus 1": (6, [[S(-.02, 1.345), S(-.015, 1.318)], [S(-.055, 1.335), S(-.055, 1.312)], [F(.165, 1.302), F(.158, 1.288)]]),
    "serratus 2": (6, [[S(-.01, 1.315), S(-.005, 1.287)], [S(-.05, 1.306), S(-.05, 1.28)], [F(.148, 1.274), F(.138, 1.26)]]),
    "serratus 3": (6, [[S(.0, 1.284), S(.008, 1.254)], [S(-.045, 1.275), S(-.045, 1.249)], [F(.126, 1.246), F(.114, 1.23)]]),
    "serratus 4": (5, [[S(.01, 1.25), S(.018, 1.222)], [S(-.035, 1.243), S(-.035, 1.216)], [F(.108, 1.218), F(.098, 1.2)]]),
    "trap upper": (6, [[B(.006, 1.6), B(.006, 1.555), B(.006, 1.5)], [B(.045, 1.575), B(.045, 1.54), B(.05, 1.49)], [T(.075, -.03), T(.08, 0), B(.1, 1.485)], [T(.125, -.03), T(.14, -.01), T(.15, .02)]]),
    "trap middle": (6, [[B(.006, 1.495), B(.006, 1.45), B(.006, 1.41)], [B(.05, 1.485), B(.05, 1.45), B(.05, 1.42)], [B(.1, 1.48), B(.1, 1.458), B(.092, 1.437)], [T(.152, .026), B(.145, 1.462), B(.125, 1.447)]]),
    "trap lower": (6, [[B(.006, 1.405), B(.006, 1.33), B(.006, 1.24)], [B(.045, 1.412), B(.035, 1.355), B(.02, 1.28)], [B(.088, 1.432), B(.076, 1.42), B(.066, 1.406)]]),
    "infraspinatus": (7, [[B(.078, 1.418), B(.074, 1.38), B(.078, 1.345)], [B(.12, 1.422), B(.12, 1.395), B(.115, 1.36)], [B(.165, 1.412), B(.168, 1.4), B(.168, 1.388)]]),
    "teres major": (7, [[B(.08, 1.34), B(.09, 1.308)], [B(.125, 1.358), B(.135, 1.33)], [B(.178, 1.385), B(.186, 1.362)]]),
    "rhomboid": (4, [[B(.036, 1.352), B(.026, 1.3)], [B(.058, 1.385), B(.05, 1.325)], [B(.072, 1.402), B(.076, 1.342)]]),
    "lat": (8, [[B(.01, 1.235), B(.012, 1.17), B(.03, 1.11), B(.075, 1.06)], [B(.055, 1.285), B(.075, 1.225), B(.09, 1.165), B(.115, 1.105)],
                [B(.115, 1.318), B(.13, 1.28), B(.145, 1.235), S(.035, 1.18)], [B(.155, 1.342), S(.035, 1.32), S(.02, 1.292), S(.008, 1.26)], [B(.178, 1.358), S(.03, 1.345), S(.018, 1.335), S(.004, 1.325)]]),
    "erector": (7, [[B(.008, 1.27), B(.03, 1.27)], [B(.007, 1.19), B(.045, 1.19)], [B(.007, 1.1), B(.056, 1.1)], [B(.008, 1.02), B(.03, 1.02)]]),
    "sternomastoid": (5, [[F(.01, 1.468), F(.032, 1.47)], [S(-.075, 1.52), S(-.05, 1.52)], [S(-.045, 1.57), S(-.018, 1.57)], [S(-.03, 1.625), S(-.008, 1.625)]]),
    # hip and thigh
    "glute max": (9, [[B(.07, 1.048), B(.028, 1.01), B(.012, .955), B(.018, .895)], [B(.115, 1.01), B(.085, .975), B(.07, .925), B(.065, .875)], [B(.14, .985), B(.135, .94), B(.125, .9), B(.11, .862)], [TH(.06, 112), TH(.12, 118), TH(.18, 128), TH(.22, 146)]]),
    "glute med": (6, [[S(-.04, 1.045), S(.01, 1.06), B(.085, 1.062)], [S(-.03, 1.0), S(.015, 1.01), S(.05, 1.005)], [S(-.012, .93), S(.005, .93), S(.018, .935)]]),
    "tensor fasciae": (6, [[S(-.075, 1.02), S(-.045, 1.04)], [S(-.07, .97), S(-.035, .985)], [S(-.05, .89), S(-.02, .895)]]),
    "it band": (2, [[S(-.045, .885), S(-.012, .92)], [TH(.45, 88), TH(.45, 106)], [TH(.75, 84), TH(.75, 104)], [TH(.99, 80), TH(.99, 96)]]),
    "rectus femoris": (8, [[F(.112, .94), F(.135, .94)], [TH(.25, 0), TH(.25, 34)], [TH(.5, 348), TH(.5, 32)], [TH(.74, 350), TH(.74, 22)], [TH(.9, 355), TH(.9, 12)]]),
    "vastus lateralis": (8, [[TH(.13, 62), TH(.13, 82)], [TH(.35, 36), TH(.35, 90)], [TH(.6, 32), TH(.6, 88)], [TH(.82, 24), TH(.82, 76)], [TH(.94, 22), TH(.94, 46)]]),
    "vastus medialis": (8, [[TH(.42, 332), TH(.42, 346)], [TH(.62, 306), TH(.62, 348)], [TH(.82, 284), TH(.82, 348)], [TH(.97, 300), TH(.97, 340)]]),
    "sartorius": (5, [[F(.13, .985), F(.146, .985)], [F(.075, .885), F(.1, .885)], [TH(.42, 298), TH(.42, 322)], [TH(.68, 270), TH(.68, 294)], [TH(.98, 252), TH(.98, 272)]]),
    "adductors": (5, [[F(.028, .9), F(.07, .915)], [TH(.22, 262), TH(.22, 312)], [TH(.38, 254), TH(.38, 298)], [TH(.62, 254), TH(.62, 268)]]),
    "hamstring outer": (8, [[TH(.2, 160), TH(.2, 182)], [TH(.45, 116), TH(.45, 178)], [TH(.7, 112), TH(.7, 176)], [TH(.88, 112), TH(.88, 146)], [TH(1.02, 108), TH(1.02, 122)]]),
    "hamstring inner": (8, [[TH(.2, 184), TH(.2, 212)], [TH(.45, 180), TH(.45, 246)], [TH(.7, 180), TH(.7, 248)], [TH(.88, 212), TH(.88, 248)], [TH(1.02, 234), TH(1.02, 250)]]),
    "patella": (4, [[TH(.94, 345), TH(.94, 18)], [SH(.0, 340), SH(.0, 20)], [SH(.05, 350), SH(.05, 10)]]),
    # shin
    "calf outer": (9, [[TH(.97, 146), TH(.97, 170)], [SH(.1, 112), SH(.1, 178)], [SH(.24, 104), SH(.24, 178)], [SH(.37, 118), SH(.37, 176)], [SH(.45, 140), SH(.45, 170)]]),
    "calf inner": (9, [[TH(.97, 184), TH(.97, 212)], [SH(.1, 182), SH(.1, 250)], [SH(.24, 182), SH(.24, 262)], [SH(.4, 182), SH(.4, 254)], [SH(.5, 188), SH(.5, 226)]]),
    "soleus outer": (5, [[SH(.2, 92), SH(.2, 103)], [SH(.42, 96), SH(.42, 128)], [SH(.6, 112), SH(.6, 160)], [SH(.76, 146), SH(.76, 168)]]),
    "soleus inner": (5, [[SH(.25, 264), SH(.25, 276)], [SH(.45, 250), SH(.45, 278)], [SH(.62, 208), SH(.62, 262)], [SH(.78, 198), SH(.78, 226)]]),
    "achilles": (3, [[SH(.47, 172), SH(.47, 188)], [SH(.65, 164), SH(.65, 202)], [SH(.85, 168), SH(.85, 194)], [SH(1.0, 164), SH(1.0, 196)]]),
    "tibialis": (6, [[SH(.05, 22), SH(.05, 46)], [SH(.25, 10), SH(.25, 48)], [SH(.5, 6), SH(.5, 36)], [SH(.75, 354), SH(.75, 16)], [SH(.98, 330), SH(.98, 350)]]),
    "extensor longus": (4, [[SH(.08, 50), SH(.08, 66)], [SH(.35, 48), SH(.35, 68)], [SH(.65, 34), SH(.65, 64)], [SH(.96, 356), SH(.96, 30)]]),
    "peroneus": (5, [[SH(.06, 70), SH(.06, 88)], [SH(.3, 68), SH(.3, 94)], [SH(.6, 68), SH(.6, 106)], [SH(.92, 90), SH(.92, 122)]]),
}
TENDONS = {"triceps tendon", "it band", "patella", "achilles"}
GROUPS = {
    "pectorals": ["pec clavicular", "pec sternal"], "delts": ["delt front", "delt side", "delt rear"],
    "triceps": ["triceps lateral", "triceps long", "triceps medial"], "biceps": ["biceps long", "biceps short"],
    "forearms": ["brachioradialis", "extensor radialis", "extensor digitorum", "extensor ulnaris", "flexor ulnaris", "palmaris", "flexor radialis"],
    "lats": ["lat", "teres major"], "upper back": ["trap middle", "trap lower", "rhomboid", "infraspinatus", "teres major"],
    "traps": ["trap upper", "trap middle", "trap lower"], "spine": ["erector"], "glutes": ["glute max"],
    "hamstrings": ["hamstring outer", "hamstring inner"], "quads": ["rectus femoris", "vastus lateralis", "vastus medialis"],
    "calves": ["calf outer", "calf inner", "soleus outer", "soleus inner"], "abductors": ["glute med", "tensor fasciae"],
    "abs": ["abs 1", "abs 2", "abs 3", "abs 4"],
}
DEEP = 1.25                 # overall relief: enough to read at the size of a phone's list


class Surface:
    """Finds named points on the resting body."""

    def __init__(self, V, faces, heads):
        from mathutils.bvhtree import BVHTree
        self.tree = BVHTree.FromPolygons(V.tolist(), [tuple(dict.fromkeys(map(int, f))) for f in faces])
        h = {k[:-2]: np.asarray(v, float) for k, v in heads.items() if k.endswith(".L")}
        up = h["upperarm01"] - h["lowerarm01"]
        self.axes = {"UA": (h["upperarm01"], h["lowerarm01"], [0, -1, 0], [1, 0, 1]), "FA": (h["lowerarm01"], h["wrist"], up, [1, 0, 1]),
                     "TH": (h["upperleg01"], h["lowerleg01"], [0, -1, 0], [1, 0, 0]), "SH": (h["lowerleg01"], h["foot"], [0, -1, 0], [1, 0, 0])}

    def cast(self, o, d):
        """The outermost skin along a ray from outside."""
        hit = self.tree.ray_cast(tuple(o), tuple(d))[0]
        return None if hit is None else np.array(hit)

    def __call__(self, p):
        kind, a, b = p
        if kind in self.axes:
            u, w, front, out = self.axes[kind]
            z = (w - u) / np.linalg.norm(w - u)
            f = np.asarray(front, float) - z * (z @ front)
            f /= np.linalg.norm(f)
            s = np.cross(z, f)
            s *= np.sign(s @ out)
            c, t = u + (w - u) * a, np.radians(b)
            d = np.cos(t) * f + np.sin(t) * s
            hit = self.cast(c, d)               # from the bone outwards: other limbs are never in the way
        else:
            o, d = {"F": ((a, -1, b), (0, 1, 0)), "B": ((a, 1, b), (0, -1, 0)), "T": ((a, b, 3), (0, 0, -1))}.get(kind, (None, None))
            if kind == "S":                      # from the midline out, so the hanging arm is not hit
                o, d = (.03, a, b), (1, 0, 0)
            hit = self.cast(o, d)
        if hit is None:
            raise ValueError(f"no skin at {p}")
        return hit


def spline(P, t):
    """Catmull-Rom through the points P (n, ...) at parameters t in 0..1."""
    n = len(P)
    if n == 1:
        return np.repeat(P, len(t), 0)
    P = np.concatenate([2 * P[:1] - P[1:2], P, 2 * P[-1:] - P[-2:-1]])
    x = np.clip(t, 0, 1) * (n - 1)
    i = np.minimum(x.astype(int), n - 2)
    f = (x - i).reshape((-1,) + (1,) * (P.ndim - 1))
    a, b, c, d = P[i], P[i + 1], P[i + 2], P[i + 3]
    return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)


def lay(V, base, faces, heads):
    """Lays every muscle on the fine rest skin V. Returns, per muscle: the vertices it covers, its relief there in metres
    (rounded belly, zero at the outline), its fibre pattern, and the run of vertices along its middle (for its length)."""
    find, tree = Surface(base, faces, heads), cKDTree(V)
    out = {}
    U, K = 80, 56
    for name, (mm, rows) in MUSCLES.items():
        P = np.stack([spline(np.array([find(p) for p in r]), np.linspace(0, 1, K)) for r in rows])
        G = spline(P, np.linspace(0, 1, U))      # U x K x 3
        G = V[tree.query(G.reshape(-1, 3))[1]].reshape(U, K, 3) * .5 + G * .5
        width = np.linalg.norm(np.diff(G, axis=1), axis=2).sum(1)
        length = np.linalg.norm(np.diff(G, axis=0), axis=2).sum(0)
        grid = cKDTree(G.reshape(-1, 3))
        near = np.nonzero(((V > G.min((0, 1)) - .012) & (V < G.max((0, 1)) + .012)).all(1))[0]
        d, j = grid.query(V[near], k=4)
        ok = d[:, 0] < .013
        near, d, j = near[ok], d[ok], j[ok]
        w = 1 / (d + 1e-4) ** 2
        w /= w.sum(1, keepdims=True)
        u, v = ((j // K) * w).sum(1) / (U - 1), ((j % K) * w).sum(1) / (K - 1)
        wide, long_ = np.interp(u, np.linspace(0, 1, U), width), np.interp(v, np.linspace(0, 1, K), length)
        round_ = lambda x: np.sqrt(np.clip(1 - (1 - np.clip(x, 0, 1)) ** 2, 0, 1))
        side = round_(np.minimum(v, 1 - v) * wide / np.minimum(wide / 2, .017))
        end = round_(np.minimum(u, 1 - u) * long_ / np.minimum(long_ / 3, .03))
        h = DEEP * mm / 1000 * side * end
        strands = max(3, round(width.max() / .0085))
        # strands of uneven width that drift and fade along the belly, as bundles of fibre do
        drift = .55 * np.sin(5.1 * v * strands / 4 + 2.3 * u) + .3 * np.sin(9.7 * v * strands / 5 - 3.1 * u + 1)
        fibre = .5 + .5 * np.cos(2 * np.pi * v * strands + 2.2 * drift)
        fibre *= .62 + .38 * np.sin(7 * v * strands / 3 + 4 * u + strands)
        keep = h > mm * 2e-5
        mid = tree.query(G[::8, K // 2])[1]
        out[name] = near[keep], h[keep], fibre[keep] * side[keep], mid
    return out


def subdivide(n, faces):
    """One Catmull-Clark step as a sparse matrix, so a posed skin can be refined by one multiplication."""
    import scipy.sparse as sp
    F = np.asarray(faces)
    tri = F[:, 2] == F[:, 3]
    m, corners = len(F), np.where(tri, 3, 4)
    ring = [np.stack([F[:, i], np.where(tri & (i == 2), F[:, 0], F[:, (i + 1) % 4])], 1) for i in range(4)]
    fi = np.concatenate([np.arange(m) if i < 3 else np.nonzero(~tri)[0] for i in range(4)])
    ed = np.concatenate([ring[i] if i < 3 else ring[3][~tri] for i in range(4)])
    vi = np.concatenate([F[:, i] if i < 3 else F[~tri, 3] for i in range(4)])
    pos = np.concatenate([np.full(m if i < 3 else (~tri).sum(), i) for i in range(4)])
    M = lambda d, r, c, s: sp.coo_matrix((d, (r, c)), s).tocsr()
    face = M(1 / corners[fi], fi, vi, (m, n))
    key, inv, count = np.unique(np.sort(ed, 1), axis=0, return_inverse=True, return_counts=True)
    inv = inv.ravel()
    k = len(key)
    mids = M(np.full(2 * k, .5), np.repeat(np.arange(k), 2), key.ravel(), (k, n))
    ef = M(1 / count[inv], inv, fi, (k, m)) @ face
    whole = (count == 2).astype(float)
    edge = sp.diags(whole * .5 + (1 - whole)) @ mids + sp.diags(whole * .5) @ ef
    val = np.bincount(vi, minlength=n).astype(float)
    Q = M(1 / val[vi], vi, fi, (n, m)) @ face
    ve = np.bincount(key.ravel(), minlength=n)
    R = M(1 / ve[key.ravel()], key.ravel(), np.repeat(np.arange(k), 2), (n, k)) @ mids
    vert = sp.diags(1 / val) @ (Q + 2 * R) + sp.diags((val - 3) / val)
    last = {}
    e_of = np.full((m, 4), -1)
    e_of[fi, pos] = inv
    quads = []
    for i in range(4):
        rows = np.arange(m) if i < 3 else np.nonzero(~tri)[0]
        prev = np.where(i == 0, np.where(tri[rows], 2, 3), i - 1)
        quads.append(np.stack([F[rows, i], n + e_of[rows, i], n + k + rows, n + e_of[rows, prev]], 1))
    return sp.vstack([vert, edge, face]).tocsr(), np.concatenate(quads)


def build(verts, faces, heads, levels):
    """Refining matrix, fine faces and every muscle on the fine skin; kept in the temporary folder between runs."""
    import pickle
    key = hashlib.sha256(Path(__file__).read_bytes() + verts.tobytes() + bytes([levels])).hexdigest()[:16]
    path = Path(tempfile.gettempdir()) / f"jaskfit-muscles-{key}.pkl"
    if path.exists():
        return pickle.loads(path.read_bytes())
    A, f, n = None, faces, len(verts)
    for _ in range(levels):
        M, f = subdivide(n, f)
        A, n = M if A is None else M @ A, M.shape[0]
    V = A @ verts
    left = lay(V, verts, faces, heads)
    mirror = cKDTree(V).query(V * [-1, 1, 1])[1]
    # settle each relief over its neighbours, so outlines run smooth instead of along the mesh
    import scipy.sparse as sp
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]]), 1)
    N = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
    N = ((N + N.T) > 0).astype(float)
    N = (.4 * sp.eye(n) + .6 * sp.diags(1 / np.asarray(N.sum(1)).ravel()) @ N).tocsr()
    out = {}
    for name, (i, h, fibre, mid) in left.items():
        full, fib = np.zeros(n), np.zeros(n)
        full[i], fib[i] = h, fibre
        for _ in range(7):
            full = N @ full
        full[full < 4e-5] = 0
        for side, (a, b, m) in {".L": (full, fib, mid), ".R": (full[mirror], fib[mirror], mirror[mid])}.items():
            k = np.nonzero(a)[0]
            out[name + side] = k, a[k].astype("f4"), b[k].astype("f4"), m
    data = A.astype("f4"), f.astype("i4"), out
    tmp = path.with_suffix(f".{__import__('os').getpid()}")
    tmp.write_bytes(pickle.dumps(data))
    tmp.replace(path)
    return data
