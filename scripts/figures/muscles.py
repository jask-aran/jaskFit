"""The muscles and the bones that show between them. Every muscle is a closed 3D body of its own: a belly that tapers into
tendon at both ends and is anchored on the frame beneath, from its origin to its insertion.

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
    "abs 1": (4.5, [[F(.005, 1.282), F(.064, 1.262)], [F(.004, 1.204), F(.07, 1.2)]]),
    "abs 2": (4.5, [[F(.004, 1.202), F(.07, 1.198)], [F(.004, 1.142), F(.073, 1.138)]]),
    "abs 3": (4.5, [[F(.004, 1.14), F(.073, 1.136)], [F(.004, 1.08), F(.073, 1.076)]]),
    "abs 4": (4, [[F(.004, 1.078), F(.073, 1.074)], [F(.004, 1.0), F(.06, 1.0)], [F(.003, .925), F(.026, .925)]]),
    "oblique": (4.5, [[S(.0, 1.235), S(.035, 1.165), S(.045, 1.075)], [S(-.05, 1.225), S(-.03, 1.14), S(-.01, 1.058)], [F(.112, 1.215), F(.12, 1.115), F(.135, 1.02)], [F(.075, 1.235), F(.078, 1.09), F(.075, .965)]]),
    "infrahyoid": (3, [[F(.003, 1.462), F(.02, 1.462)], [F(.003, 1.5), F(.022, 1.5)], [F(.003, 1.54), F(.02, 1.54)]]),
    "scalenes": (3, [[F(.05, 1.478), F(.085, 1.485)], [S(-.045, 1.522), S(-.012, 1.525)], [S(-.02, 1.575), S(.004, 1.575)]]),
    "pectineus": (4, [[F(.045, .945), F(.1, .955)], [F(.05, .9), F(.085, .91)], [TH(.24, 312), TH(.24, 330)]]),
    "gracilis": (4, [[F(.018, .878), F(.03, .89)], [TH(.4, 246), TH(.4, 260)], [TH(.75, 250), TH(.75, 266)], [TH(1.0, 244), TH(1.0, 252)]]),
    "serratus 1": (6, [[S(-.02, 1.345), S(-.015, 1.318)], [S(-.055, 1.335), S(-.055, 1.312)], [F(.165, 1.302), F(.158, 1.288)]]),
    "serratus 2": (6, [[S(-.01, 1.315), S(-.005, 1.287)], [S(-.05, 1.306), S(-.05, 1.28)], [F(.148, 1.274), F(.138, 1.26)]]),
    "serratus 3": (6, [[S(.0, 1.284), S(.008, 1.254)], [S(-.045, 1.275), S(-.045, 1.249)], [F(.126, 1.246), F(.114, 1.23)]]),
    "serratus 4": (5, [[S(.01, 1.25), S(.018, 1.222)], [S(-.035, 1.243), S(-.035, 1.216)], [F(.108, 1.218), F(.098, 1.2)]]),
    "trap upper": (6, [[B(.006, 1.6), B(.006, 1.555), B(.006, 1.5)], [B(.045, 1.575), B(.045, 1.54), B(.05, 1.49)], [T(.075, -.03), T(.08, 0), B(.1, 1.485)], [T(.125, -.03), T(.14, -.01), T(.15, .02)]]),
    "trap middle": (6, [[B(.006, 1.495), B(.006, 1.45), B(.006, 1.41)], [B(.05, 1.485), B(.05, 1.45), B(.05, 1.42)], [B(.1, 1.48), B(.1, 1.458), B(.092, 1.437)], [T(.152, .026), B(.145, 1.462), B(.125, 1.447)]]),
    "trap lower": (6, [[B(.006, 1.405), B(.006, 1.33), B(.006, 1.24)], [B(.045, 1.412), B(.035, 1.355), B(.02, 1.28)], [B(.088, 1.432), B(.076, 1.42), B(.066, 1.406)]]),
    "infraspinatus": (7, [[B(.075, 1.422), B(.07, 1.38), B(.076, 1.342)], [B(.12, 1.43), B(.12, 1.395), B(.118, 1.355)], [B(.175, 1.42), B(.18, 1.4), B(.182, 1.382)]]),
    "coracobrachialis": (4, [[F(.19, 1.41), F(.2, 1.385)], [UA(.2, 330), UA(.2, 306)], [UA(.45, 312), UA(.45, 296)]]),
    "popliteal": (4, [[TH(.86, 170), TH(.86, 200)], [TH(1.0, 160), TH(1.0, 208)], [SH(.12, 172), SH(.12, 188)]]),
    "iliopsoas": (4, [[F(.09, .97), F(.128, .972)], [F(.085, .93), F(.115, .93)], [TH(.2, 335), TH(.2, 352)]]),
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
    "vastus lateralis": (8, [[TH(.09, 58), TH(.09, 92)], [TH(.35, 36), TH(.35, 90)], [TH(.6, 32), TH(.6, 88)], [TH(.82, 24), TH(.82, 76)], [TH(.94, 22), TH(.94, 46)]]),
    "vastus medialis": (8, [[TH(.42, 332), TH(.42, 346)], [TH(.62, 306), TH(.62, 348)], [TH(.82, 284), TH(.82, 348)], [TH(.97, 300), TH(.97, 340)]]),
    "sartorius": (5, [[F(.13, .985), F(.146, .985)], [F(.075, .885), F(.1, .885)], [TH(.42, 298), TH(.42, 322)], [TH(.68, 270), TH(.68, 294)], [TH(.98, 252), TH(.98, 272)]]),
    "adductors": (5, [[F(.028, .9), F(.07, .915)], [TH(.22, 262), TH(.22, 312)], [TH(.38, 254), TH(.38, 298)], [TH(.62, 254), TH(.62, 268)]]),
    "hamstring outer": (8, [[TH(.15, 152), TH(.15, 182)], [TH(.45, 116), TH(.45, 178)], [TH(.7, 112), TH(.7, 176)], [TH(.88, 112), TH(.88, 146)], [TH(1.02, 108), TH(1.02, 122)]]),
    "hamstring inner": (8, [[TH(.15, 184), TH(.15, 222)], [TH(.45, 180), TH(.45, 246)], [TH(.7, 180), TH(.7, 248)], [TH(.88, 212), TH(.88, 248)], [TH(1.02, 234), TH(1.02, 250)]]),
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
TENDONS = {"triceps tendon", "it band", "patella", "achilles"}      # sheets of tendon from end to end
SHEETS = {"pec clavicular", "pec sternal", "lat", "trap upper", "trap middle", "trap lower", "oblique", "infrahyoid", "glute max", "abs 1", "abs 2", "abs 3", "abs 4", "rhomboid"}   # broad: meet the bone along a line
#   bones near the surface: (radius in mm, rows as above but one point each: a line)
BONES = {
    "clavicle": (7, [F(.014, 1.455), F(.06, 1.467), F(.11, 1.478), F(.155, 1.483)]),
    "scapula spine": (6, [B(.075, 1.425), B(.115, 1.442), B(.15, 1.458), T(.18, .012)]),
    "scapula edge": (5, [B(.078, 1.42), B(.072, 1.37), B(.088, 1.312)]),
    "iliac crest": (7, [F(.13, .985), S(-.06, 1.04), S(.0, 1.066), B(.085, 1.066), B(.045, 1.035)]),
    "tibia": (7, [SH(.03, 350), SH(.2, 352), SH(.5, 345), SH(.8, 325), SH(.98, 290)]),
    "ulna": (5.5, [FA(.0, 178), FA(.2, 172), FA(.5, 165), FA(.95, 160)]),
    "trochanter": (9, [TH(.02, 95), TH(.07, 96)]),
}
MIDLINE = {"sternum": (10, [F(0, 1.44), F(0, 1.38), F(0, 1.32), F(0, 1.285)]), "spine": (6, [B(0, 1.53), B(0, 1.4), B(0, 1.27), B(0, 1.14), B(0, 1.03)])}
GROUPS = {
    "pectorals": ["pec clavicular", "pec sternal"], "delts": ["delt front", "delt side", "delt rear"],
    "triceps": ["triceps lateral", "triceps long", "triceps medial"], "biceps": ["biceps long", "biceps short"],
    "forearms": ["brachioradialis", "extensor radialis", "extensor digitorum", "extensor ulnaris", "flexor ulnaris", "palmaris", "flexor radialis"],
    "lats": ["lat", "teres major"], "upper back": ["trap middle", "trap lower", "rhomboid", "infraspinatus", "teres major"],
    "traps": ["trap upper", "trap middle", "trap lower"], "spine": ["erector"], "glutes": ["glute max"],
    "hamstrings": ["hamstring outer", "hamstring inner"], "quads": ["rectus femoris", "vastus lateralis", "vastus medialis"],
    "calves": ["calf outer", "calf inner", "soleus outer", "soleus inner"], "abductors": ["glute med", "tensor fasciae"], "adductors": ["adductors"],
    "abs": ["abs 1", "abs 2", "abs 3", "abs 4", "oblique"],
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


CORE = .0105                # how far under the skin the frame lies where muscle covers it
BARE = .0035                # and where bone is close to the surface


def grid_faces(u, w):
    """A closed tube of u rings of w points, capped."""
    a = np.arange(u * w).reshape(u, w)
    b = np.roll(a, -1, 1)
    q = np.stack([a[:-1], a[1:], b[1:], b[:-1]], 2).reshape(-1, 4)
    caps = [[r[i], r[i + 1], r[w - 2 - i], r[w - 1 - i]] for r in (a[0], a[-1][::-1]) for i in range(w // 2 - 1)]
    return np.vstack([q, caps])


def tie(P, V, tree, smooth):
    """Binds points (u x v x 3) to the skin: a matrix that finds them again on the skin in any pose."""
    import scipy.sparse as sp
    u, k = P.shape[:2]
    d, j = tree.query(P.reshape(-1, 3), k=6)
    w = 1 / (d + .002) ** 2
    w /= w.sum(1, keepdims=True)
    M = sp.csr_matrix((w.ravel(), (np.repeat(np.arange(u * k), 6), j.ravel())), (u * k, len(V)))
    # even the lie of it over its neighbours, outline fixed
    a = np.arange(u * k).reshape(u, k)
    rows, cols, val = [], [], []
    for du, dk in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        x, y = np.clip(np.arange(u) + du, 0, u - 1), np.clip(np.arange(k) + dk, 0, k - 1)
        rows.append(a.ravel()), cols.append(a[np.ix_(x, y)].ravel()), val.append(np.full(u * k, .25))
    L = sp.csr_matrix((np.concatenate(val), (np.concatenate(rows), np.concatenate(cols))), (u * k, u * k))
    for _ in range(smooth):
        M = L @ M
    return M.tocsr()


U, K = 40, 22                # rings along a belly, points across it


def outline(name, rows, find, V, tree):
    """A muscle's own ground at rest, before it meets its neighbours: U rings of K points on the skin."""
    P = np.stack([spline(np.array([find(p) for p in r]), np.linspace(0, 1, K)) for r in rows])
    P = spline(P, np.linspace(0, 1, U))
    if name not in SHEETS:              # drawn in towards its ends, so it runs out into a tendon
        e = np.clip(np.minimum(np.arange(U), np.arange(U)[::-1]) / (U - 1) / .16, 0, 1)[:, None, None]
        mid = P.mean(1, keepdims=True)
        P = mid + (P - mid) * (.55 + .45 * e * (2 - e))
    return V[tree.query(P.reshape(-1, 3))[1]].reshape(U, K, 3) * .6 + P * .4


INTO_ARM = {"lat", "pec sternal", "pec clavicular"}      # end under the shoulder, not against the next muscle
REACH, LAP = .045, .0085     # how far a muscle will spread to meet a neighbour, and how far they then overlap


def meet(G, others, tag, me, V, tree):
    """Spreads a muscle sideways (and sheets lengthways) until it presses on whatever lies next to it, as muscles do."""
    def march(edge, inner):
        """New border points beyond `edge`, going away from `inner`."""
        step, d = .002, unit_rows(edge - inner)
        q, reach, open_ = edge.copy(), np.zeros(len(edge)), np.ones(len(edge), bool)
        path = [edge.copy()]
        for _ in range(int(REACH / step)):
            n = q + d * step
            on = V[tree.query(n, k=4)[1]].mean(1)
            moved = np.where(open_[:, None], on, q)
            d = np.where(open_[:, None], unit_rows(.7 * d + .3 * unit_rows(moved - q)), d)
            q = moved
            reach += step * open_
            path.append(q.copy())
            dist, who = others.query(q, k=12)
            hit = ((dist < .0045) & (tag[who] != me)).any(1)
            open_ &= ~hit
        gap = np.where(open_, .012, reach)              # nobody there: bone. Go a little way and stop
        ext = np.where(open_, .012, gap / 2 + LAP)
        k = np.hanning(13)[1:-1]
        ext = np.convolve(np.pad(ext, 5, mode="edge"), k / k.sum(), "valid")
        path = np.array(path)
        x = np.clip(ext / step, 0, len(path) - 1.001)
        a = x.astype(int)
        f = (x - a)[:, None]
        i = np.arange(len(edge))
        out = path[a, i] * (1 - f) + path[a + 1, i] * f
        for _ in range(12):             # a clean border, not one that follows every bump of its neighbour's
            out[1:-1] = .5 * out[1:-1] + .25 * (out[:-2] + out[2:])
        return out

    a, b = march(G[:, 0], G[:, 2]), march(G[:, -1], G[:, -3])
    return a, b


def unit_rows(x):
    return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-9)


def respace(P, n):
    """Evenly spaced points along each row of P (rows x points x 3)."""
    d = np.linalg.norm(np.diff(P, axis=1), axis=2)
    t = np.concatenate([np.zeros((len(P), 1)), np.cumsum(d, 1)], 1)
    return np.stack([np.stack([np.interp(np.linspace(0, x[-1], n), x, p[:, c]) for c in range(3)], 1) for x, p in zip(t, P)])


def grow(grounds, V, tree):
    """All muscles at once, both sides of the body, so each meets the others where they really are."""
    flip = lambda G: G * [-1, 1, 1]
    for sheets in (False, True):        # first sideways, then the broad ones along their fibres
        names = list(grounds)
        pts = np.concatenate([grounds[n].reshape(-1, 3) for n in names] + [flip(grounds[n]).reshape(-1, 3) for n in names])
        tag = np.repeat(np.arange(2 * len(names)), U * K)
        others = cKDTree(pts)
        new = {}
        for i, n in enumerate(names):
            G = grounds[n]
            if n in TENDONS and n != "it band":
                new[n] = G
                continue
            if sheets:
                if n not in SHEETS:
                    new[n] = G
                    continue
                H = G.transpose(1, 0, 2)
                a, b = meet(H, others, tag, i, V, tree)
                if n in INTO_ARM:
                    b = H[:, -1] + (H[:, -1] - H[:, -2]) * .5
                new[n] = respace(np.concatenate([a[:, None], H, b[:, None]], 1), U).transpose(1, 0, 2)
            else:
                a, b = meet(G, others, tag, i, V, tree)
                e = np.ones(U) if n in SHEETS else np.clip(np.minimum(np.arange(U), np.arange(U)[::-1]) / (U - 1) / .08, .55, 1)
                a, b = G[:, 0] + (a - G[:, 0]) * e[:, None], G[:, -1] + (b - G[:, -1]) * e[:, None]
                new[n] = respace(np.concatenate([a[:, None], G, b[:, None]], 1), K)
        grounds = new
    return grounds


def belly(name, mm, P, V, tree):
    M = tie(P, V, tree, 5)
    G = (M @ V).reshape(U, K, 3)
    width = np.linalg.norm(np.diff(G, axis=1), axis=2).sum(1)
    length = np.linalg.norm(np.diff(G, axis=0), axis=2).sum(0).mean()
    u, v = np.linspace(0, 1, U)[:, None], np.linspace(0, 1, K)[None]
    wide = width[:, None]
    arc = lambda x: np.sqrt(np.clip(1 - (1 - np.clip(x, 0, 1)) ** 2, 0, 1))
    side = arc(np.minimum(v, 1 - v) * wide / np.minimum(wide / 2, .02))
    run = np.minimum(u, 1 - u) * length
    sheet, sinew = name in SHEETS, name in TENDONS
    reach = min(length * (.12 if sheet else .3), .018 if sheet else .06)
    full = np.broadcast_to(arc(run / reach), side.shape)
    thick = side * full if not sinew else side * np.clip(run / .012, 0, 1) * .6
    if sheet or sinew:
        pale = np.clip(1 - run / (.006 if sheet else 9), 0, 1) * (0 if name.startswith(("abs", "oblique")) else 1)
    else:
        pale = np.clip(1.4 - run / min(length * .09, .02), 0, 1)
    strands = max(3.0, width.max() / .007)
    return dict(tie=M, rise=mm / 1000 * DEEP, shape=thick, across=np.broadcast_to(v * strands, side.shape), along=np.broadcast_to(u * length / .007, side.shape),
                pale=np.broadcast_to(pale, side.shape) if not sinew else np.ones(side.shape), length=length)


def deep_grain(V, heads):
    """Fibre directions for the layer underneath: along each limb's bone, and round the trunk."""
    across, along, best = np.degrees(np.arctan2(V[:, 0], -V[:, 1])) / 4.5, V[:, 2] / .007, np.full(len(V), .16)
    across, along = V[:, 2] / .009, np.abs(V[:, 0]) / .007
    for a, b in (("upperarm01", "lowerarm01"), ("lowerarm01", "wrist"), ("upperleg01", "lowerleg01"), ("lowerleg01", "foot")):
        for s in (".L", ".R"):
            p, q = np.asarray(heads[a + s], float), np.asarray(heads[b + s], float)
            L = np.linalg.norm(q - p)
            z = (q - p) / L
            t = (V - p) @ z
            r = V - p - np.outer(t, z)
            d = np.linalg.norm(r, axis=1) + 2 * np.maximum(0, np.maximum(-t - .02, t - L))
            if a.startswith("upperleg"):
                d += 4 * np.maximum(0, V[:, 2] - .93)
            i = d < np.minimum(best, .13 if "leg" in a else .075)
            x = np.array([0, -1., 0]) - z * -z[1]
            x /= np.linalg.norm(x)
            across[i] = (np.arctan2(r @ np.cross(z, x), r @ x) * .05 / .007)[i]
            along[i], best[i] = (t / .007)[i], d[i]
    return across, along


def build(verts, faces, heads, levels=2):
    """Everything under the skin, bound to it; kept in the temporary folder between runs. Returns the refining matrix, the
    refined faces, how deep the frame lies under each point, and the muscles and bones."""
    import pickle
    import scipy.sparse as sp
    key = hashlib.sha256(Path(__file__).read_bytes() + verts.tobytes() + bytes([levels])).hexdigest()[:16]
    path = Path(tempfile.gettempdir()) / f"jaskfit-muscles-{key}.pkl"
    if path.exists():
        return pickle.loads(path.read_bytes())
    A, f, n = None, faces, len(verts)
    for _ in range(levels):
        M, f = subdivide(n, f)
        A, n = M if A is None else M @ A, M.shape[0]
    V = A @ verts
    tree, find = cKDTree(V), Surface(verts, faces, heads)
    mirror = tree.query(V * [-1, 1, 1])[1]
    flip = lambda M: sp.csr_matrix((M.data, mirror[M.indices], M.indptr), M.shape)
    muscles, bones, cover = {}, {}, np.zeros(n)
    grounds = grow({n: outline(n, rows, find, V, tree) for n, (_, rows) in MUSCLES.items()}, V, tree)
    for name, (mm, _) in MUSCLES.items():
        b = belly(name, mm, grounds[name], V, tree)
        muscles[name + ".L"], muscles[name + ".R"] = b, dict(b, tie=flip(b["tie"]))
        if name not in TENDONS:
            G = (b["tie"] @ V)[b["shape"].ravel() > .5]
            near = tree.query_ball_point(G, .009)
            i = np.unique(np.concatenate([np.asarray(x, int) for x in near]))
            cover[i] = cover[mirror[i]] = 1
    for name, (mm, line) in {**BONES, **MIDLINE}.items():
        P = spline(np.array([find(p) for p in line]), np.linspace(0, 1, 30))[:, None]
        M = tie(P, V, tree, 14)
        bones[name + ".L"] = dict(tie=M, r=mm / 1000)
        if name in BONES:
            bones[name + ".R"] = dict(tie=flip(M), r=mm / 1000)
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]]), 1)
    N = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
    N = ((N + N.T) > 0).astype(float)
    N = (sp.diags(1 / np.asarray(N.sum(1)).ravel()) @ N).tocsr()
    for _ in range(14):
        cover = N @ cover
    data = A, f.astype("i4"), BARE + (CORE - BARE) * cover, muscles, bones, deep_grain(V, heads)
    tmp = path.with_suffix(f".{__import__('os').getpid()}")
    tmp.write_bytes(pickle.dumps(data))
    tmp.replace(path)
    return data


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
