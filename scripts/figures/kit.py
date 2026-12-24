"""The gym: parametric equipment. Each piece adds meshes to look at and plain solids the checks measure against.

A piece belongs to a group: "room" stands still, any other group ("bar", "bell.L") moves as one, placed each frame by a
4x4 matrix. Bars and handles lie along their group's X axis with the middle of the grip at its origin.
"""

import numpy as np

from body import X, Y, Z, frame, unit


class Kit:
    def __init__(self):
        self.parts = []     # dict(group, verts, faces, mat, bevel, smooth)
        self.solids = []    # dict(group, kind, ..., pad): what a body may not pass through
        self.cables = []    # (point, point): each (group, local point)
        self.group = "room"

    # ---- shapes ----
    def _add(self, verts, faces, mat, bevel=0, smooth=True):
        self.parts.append(dict(group=self.group, verts=np.asarray(verts, float), faces=faces, mat=mat, bevel=bevel, smooth=smooth))

    def _solid(self, kind, pad=False, grip=False, **k):
        self.solids.append(dict(group=self.group, kind=kind, pad=pad, grip=grip, **k))

    def box(self, centre, size, mat="frame", R=np.eye(3), bevel=.008, pad=False):
        c, h = np.asarray(centre, float), np.asarray(size, float) / 2
        v = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]) * h
        f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        self._add(v @ R.T + c, f, mat, min(bevel, h.min() * .95))
        self._solid("box", pad, centre=c, half=h, R=R)

    def rod(self, a, b, r, mat="frame", n=28, bevel=0, solid=True, grip=False):
        a, b = np.asarray(a, float), np.asarray(b, float)
        F = frame(b - a, Z if abs(unit(b - a) @ Z) < .9 else X)
        ang = np.linspace(0, 2 * np.pi, n, endpoint=False)
        ring = (np.outer(np.cos(ang), F[:, 1]) + np.outer(np.sin(ang), F[:, 2])) * r
        v = np.vstack([a + ring, b + ring])
        f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
        self._add(v, f, mat, bevel or min(.004, r * .3))
        if solid:
            self._solid("rod", False, grip, a=a, b=b, r=r)

    def lathe(self, centre, axis, profile, mat, n=48):
        """A turned shape: profile is (along the axis, radius) pairs, closed at both ends."""
        c, F = np.asarray(centre, float), frame(axis, Z if abs(unit(axis) @ Z) < .9 else X)
        ang = np.linspace(0, 2 * np.pi, n, endpoint=False)
        ring = np.outer(np.cos(ang), F[:, 1]) + np.outer(np.sin(ang), F[:, 2])
        v = np.vstack([c + F[:, 0] * t + ring * r for t, r in profile])
        m = len(profile)
        f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(m - 1) for i in range(n)]
        f += [tuple(range(n))[::-1], tuple(range((m - 1) * n, m * n))]
        self._add(v, f, mat, .0025)

    def beam(self, a, b, w=.05, d=.05, mat="frame", up=Z):
        """Square tube from a to b."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        F = frame(b - a, up if abs(unit(b - a) @ up) < .95 else Y)
        self.box((a + b) / 2, (np.linalg.norm(b - a), w, d), mat, F, .006)

    def cushion(self, centre, size, R=np.eye(3)):
        self.box(centre, size, "pad", R, .022, pad=True)

    # ---- free weights ----
    def plate(self, x, r, t, side):
        """A bumper plate whose inner face is at x: raised lip, dished web, steel hub."""
        s = side
        self.lathe((x, 0, 0), X * s, [(0, .03), (0, r - .006), (.005, r), (t - .005, r), (t, r - .006), (t, r * .84), (t - .007, r * .8),
                                      (t - .007, r * .36), (t, r * .32), (t, .03)], "rubber", 64)
        self.lathe((x, 0, 0), X * s, [(t - .001, .026), (t - .001, .046), (t + .004, .044), (t + .004, .026)], "steel", 36)
        self._solid("rod", False, a=X * x, b=X * (x + s * t), r=r)

    def barbell(self, group="bar", plates=((.225, .05),), length=2.2, sleeve=.655):
        self.group = group
        self.rod((-sleeve, 0, 0), (sleeve, 0, 0), .014, "steel", grip=True)
        for s in (1, -1):
            self.lathe((s * sleeve, 0, 0), X * s, [(-.03, .014), (-.03, .036), (0, .036), (0, .025), (length / 2 - sleeve, .025)], "steel")
            x = sleeve
            for r, t in plates:
                self.plate(s * x, r, t, s)
                x += t + .002
            self.lathe((s * x, 0, 0), X * s, [(0, .025), (0, .042), (.035, .042), (.035, .025)], "rim")
        self.group = "room"

    def dumbbell(self, group, r=.062, head=.075, grip=.068):
        """grip is half the handle's bare length."""
        self.group = group
        self.rod((-grip, 0, 0), (grip, 0, 0), .016, "steel", grip=True)
        for s in (1, -1):
            self.lathe((s * grip, 0, 0), X * s, [(0, .02), (0, r * .86), (.01, r), (head - .012, r), (head, r * .84), (head, .02)], "rubber", 40)
            self.lathe((s * grip, 0, 0), X * s, [(head - .001, .008), (head - .001, r * .58), (head + .003, r * .55), (head + .003, .008)], "rim", 36)
            self._solid("rod", False, a=X * s * grip, b=X * s * (grip + head), r=r)
        self.group = "room"

    # ---- benches and racks ----
    def flat_bench(self, head=.36, foot=-.86, top=.45, width=.29):
        """Runs along Y, the lifter's head towards +Y; top is the height of the pad."""
        mid = (head + foot) / 2
        self.cushion((0, mid, top - .035), (width, head - foot, .07))
        z = top - .09
        self.beam((0, foot + .08, z), (0, head - .08, z), .06, .04)
        for y in (foot + .16, head - .16):
            self.beam((0, y, z), (0, y, .05), .05, .05)
            self.beam((-.24, y, .025), (.24, y, .025), .05, .05)

    def press_rack(self, y, x=.5, hook=.98, tall=1.12):
        """The uprights a bench press bar comes out of, standing at y behind the lifter's shoulders."""
        for s in (1, -1):
            self.beam((s * x, y, .05), (s * x, y, tall), .05, .05, up=X)
            self.beam((s * x, y - .3, .025), (s * x, y + .2, .025), .05, .05)
            self.box((s * x, y - .045, hook - .03), (.05, .05, .014), "steel")
            self.box((s * x, y - .072, hook - .015), (.05, .01, .05), "steel")
        self.beam((-x, y, .2), (x, y, .2), .05, .05)


def depth(solid, P):
    """How far points are inside a solid (metres, negative outside); P in the solid's own group space."""
    if solid["kind"] == "box":
        q = np.abs((P - solid["centre"]) @ solid["R"]) - solid["half"]
        return -(np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0))
    a, b, r = solid["a"], solid["b"], solid["r"]
    L = np.linalg.norm(b - a)
    z = (b - a) / L
    t = (P - a) @ z
    rad = np.linalg.norm(P - a - np.outer(t, z), axis=1)
    q = np.stack([np.abs(t - L / 2) - L / 2, rad - r], 1)
    return -(np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0))
