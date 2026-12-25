"""The gym: parametric equipment. Each piece adds meshes to look at and plain solids the checks measure against.

A piece belongs to a group: "room" stands still, any other group ("bar", "bell.L") moves as one, placed each frame by a
4x4 matrix. Bars and handles lie along their group's X axis with the middle of the grip at its origin.
"""

import contextlib

import numpy as np

from body import X, Y, Z, about, frame, unit


class Kit:
    def __init__(self):
        self.parts = []     # dict(group, verts, faces, mat, bevel, smooth)
        self.solids = []    # dict(group, kind, ..., pad): what a body may not pass through
        self.group = "room"
        self.R, self.o = np.eye(3), np.zeros(3)     # where the piece being built stands

    def _add(self, verts, faces, mat, bevel=0, smooth=True):
        self.parts.append(dict(group=self.group, verts=np.asarray(verts, float) @ self.R.T + self.o, faces=faces, mat=mat, bevel=bevel, smooth=smooth))

    def _solid(self, kind, pad=False, grip=False, **k):
        for n in ("centre", "a", "b"):
            if n in k:
                k[n] = self.R @ np.asarray(k[n], float) + self.o
        if "R" in k:
            k["R"] = self.R @ k["R"]
        self.solids.append(dict(group=self.group, kind=kind, pad=pad, grip=grip, free=self.free, **k))

    free = ()               # groups that may touch what is being built: a bar its rails, a pin its plates

    @contextlib.contextmanager
    def at(self, x=0, y=0, z=0, yaw=0, group=None, free=()):
        """Builds what follows somewhere else, turned about the vertical, or as part of a moving group."""
        keep = self.R, self.o, self.group, self.free
        self.R, self.o = self.R @ about(Z, yaw), self.o + self.R @ np.array([x, y, z], float)
        self.group, self.free = group or self.group, free or self.free
        yield
        self.R, self.o, self.group, self.free = keep

    # ---- shapes ----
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

    def roller(self, a, b, r):
        """A padded roll."""
        self.rod(a, b, r, "pad", 36, .018, solid=False)
        self._solid("rod", True, a=a, b=b, r=r)

    def cable(self, group, r):
        """One metre along X; motion.py stretches it between its ends."""
        with self.at(group=group):
            self.rod((0, 0, 0), (1, 0, 0), r, "cable" if r < .006 else "belt", 14, .0002, solid=False)

    # ---- free weights ----
    def plate(self, x, r, t, side):
        """A bumper plate whose inner face is at x: raised lip, dished web, steel hub."""
        s = side
        self.lathe((x, 0, 0), X * s, [(0, .03), (0, r - .006), (.005, r), (t - .005, r), (t, r - .006), (t, r * .84), (t - .007, r * .8),
                                      (t - .007, r * .36), (t, r * .32), (t, .03)], "rubber", 64)
        self.lathe((x, 0, 0), X * s, [(t - .001, .026), (t - .001, .046), (t + .004, .044), (t + .004, .026)], "steel", 36)
        self._solid("rod", False, a=X * x, b=X * (x + s * t), r=r)

    def barbell(self, group="bar", plates=((.225, .05),), length=2.2, sleeve=.655):
        keep, self.group = self.group, group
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

    def slab(self, a, b, width, thick=.07, up=Z, mat="pad"):
        """A cushion whose top surface runs from a to b."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        F = frame(b - a, X)                       # length, width, and out of the surface
        n = F[:, 2] if F[:, 2] @ up > 0 else -F[:, 2]
        self.box((a + b) / 2 - n * thick / 2, (np.linalg.norm(b - a), width, thick), mat, F, .022 if mat == "pad" else .006, pad=mat == "pad")

    def foot_bar(self, y, w=.5):
        self.beam((-w / 2, y, .025), (w / 2, y, .025), .05, .05)

    def angled_bench(self, angle=30, seat=.45, back=.84, hinge=0.0, front=-.36):
        """Seat towards -Y from the hinge, back pad rising (or falling) from it."""
        a = np.radians(angle)
        d = np.array([0, np.cos(a), np.sin(a)])
        self.slab((0, front, seat), (0, hinge - .015, seat), .29)
        p = np.array([0, hinge + .02, seat + .01])
        self.slab(p, p + d * back, .29, up=np.array([0, -np.sin(a), np.cos(a)]))
        self.beam((0, front + .06, seat - .09), (0, hinge + .1, seat - .09), .06, .04)
        self.beam((0, front + .1, seat - .09), (0, front + .1, .05))
        self.foot_bar(front + .1)
        q = p + d * back * .72 - np.array([0, -np.sin(a), np.cos(a)]) * .09
        self.beam(q, (0, q[1] + .04, .05))
        self.foot_bar(q[1] + .04)
        self.beam((0, front + .1, .03), (0, q[1] + .04, .03), .05, .04)
        self.beam(p + d * .1 - np.array([0, -np.sin(a), np.cos(a)]) * .09, q, .05, .04)

    def smith(self, y=0, x=.58, tall=2.05, back=.42):
        """Two polished rails the bar rides on; the frame that holds them stands `back` behind, out of the way."""
        with self.at(free=("bar",)):
            for s in (1, -1):
                self.rod((s * x, y, .06), (s * x, y, tall), .016, "steel")
                self.beam((s * x, y + back, .03), (s * x, y + back, tall), .05, .05)
                self.beam((s * x, y - .4, .03), (s * x, y + back + .1, .03), .05, .05)
                self.beam((s * x, y, tall), (s * x, y + back, tall), .05, .05)
                for z in np.arange(.4, tall - .2, .15):
                    self.rod((s * x, y + back - .02, z), (s * x, y + back - .06, z), .009, "steel", 12)
            self.beam((-x, y + back, tall), (x, y + back, tall), .05, .05)
            self.beam((-x, y + back, .06), (x, y + back, .06), .05, .05)

    def smith_bar(self, plates=((.19, .045),)):
        """The Smith machine's own bar, with the sleeves that ride its rails."""
        self.barbell(plates=plates, length=1.75, sleeve=.66)
        with self.at(group="bar"):
            for s in (1, -1):
                self.rod((s * .58, 0, -.045), (s * .58, 0, .045), .028, "rim", solid=False)

    def tower(self, x=0, y=0, yaw=0, pulley=2.0, tall=2.15, arm=.2, stack=True, base=.3):
        """A cable station: weights between two posts; the pulley sits `arm` in front of it (towards -Y before turning)."""
        with self.at(x, y, 0, yaw):
            for s in (1, -1):
                self.beam((s * .2, 0, .03), (s * .2, 0, tall), .05, .07)
                self.beam((s * .2, -base, .025), (s * .2, .22, .025), .05, .05)
                if stack:
                    self.rod((s * .08, 0, .06), (s * .08, 0, tall - .03), .009, "steel", 12)
            self.beam((-.225, 0, tall), (.225, 0, tall), .07, .06)
            self.beam((-.2, 0, .04), (.2, 0, .04), .06, .05)
            if stack:
                for i in range(9):
                    self.box((0, 0, .1 + i * .048), (.29, .1, .042), "rubber")
                with self.at(group="stack", free=("room",)):
                    for i in range(3):
                        self.box((0, 0, .1 + (9 + i) * .048), (.29, .1, .042), "rubber")
                    self.rod((0, 0, .64), (0, 0, .72), .012, "steel", solid=False)
            self.beam((-.2, -.04, pulley), (.2, -.04, pulley), .05, .05)
            self.box((0, -arm / 2 - .03, pulley), (.012, arm - .02, .05), "steel")
            self.lathe((-.012, -arm, pulley), X, [(0, .012), (0, .05), (.006, .042), (.018, .042), (.024, .05), (.024, .012)], "rim", 36)

    # ---- things a cable pulls ----
    def cable_bar(self, half=.24, drop=0, bend=0):
        """A straight bar, or a lat bar whose ends drop beyond `bend`."""
        with self.at(group="bar"):
            m = bend or half
            self.rod((-m, 0, 0), (m, 0, 0), .014, "steel", grip=True)
            for s in (1, -1):
                if bend:
                    self.rod((s * m, 0, 0), (s * half, 0, -drop), .014, "steel", grip=True)
                e = (s * half, 0, -drop)
                self.lathe(e, X * s, [(-.004, .008), (-.004, .021), (.012, .021), (.016, .008)], "rim", 24)
            self.rod((0, 0, 0), (0, 0, .05), .012, "steel", solid=False)

    def close_handle(self, gap=.075, upright=False):
        """Two short parallel grips joined to one ring: grips run along Y with the ring above, or upright with it in front."""
        g, r = (Z, -Y * .13) if upright else (Y, Z * .13)
        with self.at(group="bar"):
            for s in (1, -1):
                self.rod(X * s * gap - g * .065, X * s * gap + g * .065, .014, "rubber", grip=True)
                for e in (1, -1):
                    self.rod(X * s * gap + g * .06 * e, r, .006, "steel", 14, solid=False)

    def fly_arms(self, pivot, reach, hand_z, high):
        """Pec deck arms, open: from a pivot over the shoulder out to an upright handle."""
        for k, s in (("L", 1), ("R", -1)):
            with self.at(group="arm." + k, free=("room",)):
                x, y, _ = pivot
                self.beam((s * x, y, high), (s * (x + reach), y, high), .05, .05)
                self.beam((s * (x + reach), y, high), (s * (x + reach), y, hand_z + .1), .035, .035, up=X)
                self.rod((s * (x + reach), y, hand_z + .11), (s * (x + reach), y, hand_z - .09), .017, "rubber", grip=True)
                self.rod((s * x, y, high - .05), (s * x, y, high + .06), .035, "steel")

    def knee_arms(self, pivot, reach, z, inside=False):
        """Hip abduction pads, closed: outside each knee, turning about an upright pin by the hip; inside each, for
        adduction."""
        for k, s in (("L", 1), ("R", -1)):
            with self.at(group="arm." + k, free=("room",)):
                x, y, _ = pivot
                self.beam((s * x, y, z - .3), (s * x, y - reach, z - .3), .05, .05)
                self.beam((s * x, y - reach + .03, z - .3), (s * x, y - reach + .03, z), .04, .04, up=X)
                a = x - (.218 if inside else .045)
                self.slab((s * a, y - reach - .1, z), (s * a, y - reach + .14, z), .17, .05, X * s if inside else -X * s)
                if inside:
                    self.beam((s * x, y - reach + .02, z - .09), (s * (a - .02), y - reach + .02, z - .09), .03, .03)

    def rope_ends(self):
        for k in "LR":
            with self.at(group="bell." + k):
                self.rod((-.06, 0, 0), (.055, 0, 0), .013, "belt", grip=True)
                self.lathe((-.055, 0, 0), -X, [(0, .013), (0, .024), (.03, .024), (.034, .01)], "rubber", 24)

    def d_handles(self, sides="LR"):
        for k in sides:
            with self.at(group="bell." + k):
                self.rod((-.062, 0, 0), (.062, 0, 0), .015, "rubber", grip=True)

    def kettlebell(self):
        with self.at(group="bar"):
            self.rod((-.09, 0, 0), (.09, 0, 0), .015, "steel", grip=True)
            for s in (1, -1):
                self.rod((s * .09, 0, 0), (s * .075, 0, -.09), .015, "steel", 16, solid=False)
            a = np.linspace(.12, np.pi - .12, 14)
            self.lathe((0, 0, -.15), Z, [(-.095 * np.cos(t), .095 * np.sin(t)) for t in a], "rubber")
            self._solid("rod", a=(0, 0, -.22), b=(0, 0, -.08), r=.085)

    def upright_bell(self, r=.075, head=.075, grip=.07):
        """One dumbbell held on end, by its upper head: origin under that head, handle hanging down."""
        with self.at(group="bar"):
            self.rod((0, 0, 0), (0, 0, -2 * grip), .016, "steel", solid=False)
            for z, d in ((0, 1), (-2 * grip, -1)):
                self.lathe((0, 0, z), Z * d, [(0, .02), (0, r * .86), (.01, r), (head - .012, r), (head, r * .84), (head, .02)], "rubber", 40)
                self._solid("rod", False, True, a=(0, 0, z), b=(0, 0, z + d * head), r=r - .006)

    def ball(self, r=.1):
        """A medicine ball, held between the palms."""
        with self.at(group="bar"):
            a = np.linspace(.06, np.pi - .06, 22)
            self.lathe((0, 0, 0), X, [(-r * np.cos(t), r * np.sin(t)) for t in a], "rubber", 56)
            self.lathe((-.006, 0, 0), X, [(0, r * .9), (0, r + .002), (.012, r + .002), (.012, r * .9)], "rim", 56)
            self._solid("rod", False, True, a=(-r * .8, 0, 0), b=(r * .8, 0, 0), r=r * .7)

    def ez_bar(self, plates=((.14, .035),)):
        with self.at(group="bar"):
            pts = [(-.62, 0), (-.25, 0), (-.19, .028), (-.09, -.028), (-.03, 0), (.03, 0), (.09, -.028), (.19, .028), (.25, 0), (.62, 0)]
            for (a, b), (c, d) in zip(pts, pts[1:]):
                self.rod((a, 0, b), (c, 0, d), .013, "steel", 18, grip=True)
            for s in (1, -1):
                self.lathe((s * .36, 0, 0), X * s, [(-.03, .013), (-.03, .034), (0, .034), (0, .025), (.27, .025)], "steel")
                x = .362
                for r, t in plates:
                    self.plate(s * x, r, t, s)
                    x += t + .002
                self.lathe((s * x, 0, 0), X * s, [(0, .025), (0, .04), (.03, .04), (.03, .025)], "rim")

    def wheel(self):
        with self.at(group="bar"):
            self.rod((-.21, 0, 0), (.21, 0, 0), .014, "rubber", grip=True)
            self.lathe((-.03, 0, 0), X, [(0, .02), (0, .06), (.008, .085), (.014, .095), (.046, .095), (.052, .085), (.06, .06), (.06, .02)], "rubber", 56)
            self.lathe((-.032, 0, 0), X, [(0, .015), (0, .055), (.064, .055), (.064, .015)], "rim", 40)

    # ---- frames to hang from and lean on ----
    def pullup_rig(self, z=2.1, x=.72, back=0):
        """A bar between two posts; with `back` the posts stand that far behind it and hold it on arms."""
        for s in (1, -1):
            self.beam((s * x, back, .03), (s * x, back, z + (.03 if back else 0)), .06, .06)
            self.beam((s * x, back - .45, .03), (s * x, back + .45, .03), .06, .06)
            if back:
                self.beam((s * x, back, z), (s * x, -.02, z), .05, .05)
        if back:
            self.beam((-x, back, z), (x, back, z), .05, .05)
        self.rod((-x, 0, z), (x, 0, z), .016, "steel", grip=True)

    def dip_bars(self, z=1.2, x=.27, front=-.32, back=.34):
        for s in (1, -1):
            self.rod((s * x, front, z), (s * x, back, z), .019, "steel", grip=True)
            self.beam((s * x, front, z - .01), (s * x, front, .03), .05, .05)
            self.beam((s * x, front - .25, .025), (s * x, back + .15, .025), .05, .05)
        self.beam((-x, front, .3), (x, front, .3), .05, .05)

    def knee_pad(self, y, z, size=(.44, .3)):
        """The assisted machines' platform; z is its top where the group stands at zero."""
        with self.at(group="pad", free=("room",)):
            self.cushion((0, y, z - .035), (size[0], size[1], .07))
            self.beam((0, y - size[1] / 2 + .02, z - .09), (0, y - size[1] / 2 - .22, z - .09), .06, .05)

    def belt_plate(self):
        """A plate hung from a dip belt; origin at the front of the hips."""
        with self.at(group="belt"):
            self.lathe((0, -.02, -.44), Y, [(0, .025), (0, .19), (.005, .2), (.04, .2), (.045, .19), (.045, .025)], "rubber", 56)
            self.lathe((0, -.022, -.44), Y, [(0, .025), (0, .05), (.049, .05), (.049, .025)], "steel", 36)
            for s in (1, -1):
                self.rod((s * .13, .05, .01), (s * .012, 0, -.42), .006, "cable", 10, solid=False)

    def seat(self, y=0, z=.48, back=88, height=.72, depth=.4, width=.36, post=True):
        """A machine's seat: y is where the back pad's face meets the seat; back is its angle, None for no back pad."""
        self.slab((0, y - depth, z), (0, y - .01, z), width)
        if back is not None:
            a = np.radians(back)
            d = np.array([0, np.cos(a), np.sin(a)])
            n = np.array([0, -np.sin(a), np.cos(a)])
            p = np.array([0, y, z + .04])
            self.slab(p, p + d * height, .3, up=n)
            self.beam(p + d * .1 - n * .1, p + d * height * .8 - n * .1, .06, .05, up=n)
            self.beam(p + d * height * .4 - n * .1, (0, p[1] + .22, z - .1), .05, .05)
        if post:
            self.beam((0, y - depth + .08, z - .09), (0, y + .22, z - .09), .07, .05)
            self.beam((0, y - depth / 2, z - .1), (0, y - depth / 2, .04), .07, .07)
            self.beam((0, y - depth, .03), (0, y + .5, .03), .07, .05)
            self.foot_bar(y - depth, .44)
            self.foot_bar(y + .5, .5)

    def side_grips(self, y, z, x=.23, tilt=40, across=False):
        """Handles beside a seat to hold on to, their front ends raised by tilt."""
        a = np.radians(tilt)
        d = np.array([0, -np.cos(a), np.sin(a)])
        for s in (1, -1):
            c = np.array([s * x, y, z])
            if across:
                d = X
            self.rod(c - d * .075, c + d * .075, .015, "rubber", grip=True)
            self.rod(c - d * .07, (s * .1, y + .1, z - .12), .012, "steel", 14, solid=False)

    def lever(self, group, pivot, hand, x=.38, grip=(.19, .36), along="x"):
        """A press or row arm: from its pivot down (or out) to a handle on each side, joined across at the pivot."""
        with self.at(group=group, free=("room",)):
            for s in (1, -1):
                self.beam((s * x, pivot[1], pivot[2]), (s * x, hand[1], hand[2]), .045, .045, up=X)
                if along == "z":
                    self.rod((s * grip[0], hand[1], hand[2] - .07), (s * grip[0], hand[1], hand[2] + .07), .016, "rubber", grip=True)
                    for e in (-.065, .065):
                        self.rod((s * grip[0], hand[1], hand[2] + e), (s * x, hand[1], hand[2] + e), .012, "steel", 14, solid=False)
                elif along == "x":
                    self.rod((s * x, hand[1], hand[2]), (s * grip[0], hand[1], hand[2]), .016, "rubber", grip=True)
                else:
                    self.rod((s * grip[0], hand[1] - .07, hand[2]), (s * grip[0], hand[1] + .07, hand[2]), .016, "rubber", grip=True)
                    self.rod((s * grip[0], hand[1] - .065, hand[2]), (s * x, hand[1] - .065, hand[2]), .012, "steel", 14, solid=False)
                    self.rod((s * grip[0], hand[1] + .065, hand[2]), (s * x, hand[1] + .065, hand[2]), .012, "steel", 14, solid=False)
            self.rod((-x - .03, pivot[1], pivot[2]), (x + .03, pivot[1], pivot[2]), .03, "steel")

    def weights(self, x=0, y=.75, tall=1.5, yaw=0):
        """A stack in its frame, for machines whose levers hide the cable."""
        with self.at(x, y, 0, yaw):
            for s in (1, -1):
                self.beam((s * .2, 0, .03), (s * .2, 0, tall), .05, .07)
                self.rod((s * .08, 0, .06), (s * .08, 0, tall - .03), .009, "steel", 12)
            self.beam((-.225, 0, tall), (.225, 0, tall), .07, .06)
            self.beam((-.225, 0, .03), (.225, 0, .03), .07, .05)
            for i in range(12):
                self.box((0, 0, .1 + i * .048), (.29, .1, .042), "rubber")

    def posts(self, ends, w=.06, free=()):
        with self.at(free=free or self.free):
            for a, b in ends:
                self.beam(a, b, w, w)

    def rollers(self, group, ends):
        with self.at(group=group, free=("room",)):
            for a, b, r in ends:
                self.roller(a, b, r)

    def moving(self, group, ends, w=.045):
        with self.at(group=group, free=("room",)):
            for a, b in ends:
                self.beam(a, b, w, w, up=X if abs(unit(np.subtract(b, a)) @ X) < .9 else Z)

    def slabs(self, pads, group=None, mat="pad"):
        """(a, b, width, thickness, up) each."""
        with self.at(group=group, free=("room",) if group else ()):
            for a, b, w, t, up in pads:
                self.slab(a, b, w, t, np.asarray(up, float), mat)

    def tbar(self, pivot, grip_y, plates_y):
        """A bar anchored to the floor at one end, plates and a close handle at the other."""
        with self.at(group="bar"):
            L = plates_y - pivot[1]
            self.rod(pivot, (0, plates_y - .2, pivot[2]), .014, "steel", solid=False)
            with self.at(0, plates_y, pivot[2], 90):
                self.lathe((-.16, 0, 0), X, [(0, .02), (0, .034), (.03, .034), (.03, .025), (.34, .025)], "steel")
                self.plate(-.12, .17, .045, 1)
                self.plate(-.07, .17, .045, 1)
            for s in (1, -1):
                self.rod((s * .09, grip_y - .065, pivot[2] + .035), (s * .09, grip_y + .065, pivot[2] + .035), .014, "rubber", grip=True)
                self.rod((s * .09, grip_y, pivot[2] + .03), (0, grip_y, pivot[2]), .012, "steel", 14, solid=False)
        with self.at(free=("bar",)):
            self.box((0, pivot[1] + .02, .03), (.3, .2, .05), "frame")

    def decline_bench(self, angle=17, top=.66):
        """Head end low; padded rolls hold the ankles."""
        a = np.radians(angle)
        d, n = np.array([0, np.cos(a), -np.sin(a)]), np.array([0, np.sin(a), np.cos(a)])
        p = np.array([0, 0, top])
        self.slab(p - d * .2, p + d * .92, .29, up=n)
        self.beam(p - d * .15 - n * .1, p + d * .85 - n * .1, .06, .04)
        for y, q in ((-.1, p - d * .1 - n * .1), (.75, p + d * .75 - n * .1)):
            self.beam(q, (0, y, .05))
            self.foot_bar(y)
        self.beam((0, -.1, .04), (0, .75, .04), .05, .04)
        self.beam(p - d * .15 - n * .1, (0, -.62, top - .2), .05, .05)
        self.beam((0, -.62, top - .2), (0, -.655, .47), .045, .045)
        self.roller((-.22, -.665, .455), (.22, -.665, .455), .045)

    def roman_chair(self, angle=45):
        """A 45 degree back extension bench: hip pad, footplate, ankle roll."""
        a = np.radians(angle)
        up, n = np.array([0, -np.sin(a), np.cos(a)]), np.array([0, -np.cos(a), -np.sin(a)])      # headwards, and out of the body's front
        c = np.array([0, 0, .98]) + n * .14
        self.slab(c - up * .36, c - up * .1, .34, .08, -n)
        self.beam(c - up * .16 + n * .08, (0, -.12, .1), .07, .06)
        self.beam((0, -.4, .04), (0, .8, .04), .07, .06)
        self.foot_bar(-.4)
        self.foot_bar(.8)
        self.slab((0, .55, .145), (0, .77, .335), .4, .03, -up, "rubber")
        self.beam((0, .64, .3), (0, .64, .05), .06, .06)
        self.beam((0, -.12, .12), (0, .62, .28), .05, .05)
        f = np.array([0, .625, .352]) - n * .11 + up * .1
        self.roller(f + X * .24, f - X * .24, .042)
        self.beam(f + X * .25, (.25, .7, .3), .03, .03)
        self.beam(f - X * .25, (-.25, .7, .3), .03, .03)

    def sled_plates(self, at, x):
        with self.at(group="sled", free=("room",)):
            for s in (1, -1):
                self.rod((s * x, at[1], at[2]), (s * (x + .2), at[1], at[2]), .025, "steel", solid=False)
                with self.at(0, at[1], at[2]):
                    self.plate(s * (x + .02), .18, .045, s)
                    self.plate(s * (x + .067), .18, .045, s)

    def hack_squat(self, rail):
        r = np.asarray(rail)
        n = np.array([0, -r[2], r[1]])                     # out of the back pad
        hip = np.array([0, .03, 1.03])
        with self.at(group="sled", free=("room",)):
            b = hip - n * .128
            self.slab(b - r * .16, b + r * .72, .34, .07, n)
            sh = hip + r * .52 + n * .02
            for s in (1, -1):
                self.slab(sh + X * s * .125 - n * .1, sh + X * s * .125 + n * .06, .085, .07, -r)
                self.beam(sh + X * s * .16 - n * .15 + r * .05, sh + X * s * .16 + n * .1 + r * .05, .04, .03)
                g = np.array([s * .31, -.05, 1.40])
                self.rod(g - r * .07, g + r * .07, .015, "rubber", grip=True)
                self.rod(g + r * .07, sh + X * s * .16 + n * .1 + r * .05, .012, "steel", 14, solid=False)
                q = b - n * .1
                self.beam(q + X * s * .2 - r * .2, q + X * s * .2 + r * .7, .05, .05)
        self.sled_plates(tuple(b - n * .1 + r * .1), .24)
        q = b - n * .16
        for s in (1, -1):
            self.beam(q + X * s * .2 - r * .95, q + X * s * .2 + r * .85, .05, .05)
            self.beam(q + X * s * .2 + r * .8, (s * .2, q[1] + r[1] * .8 + .12, .05), .06, .06)
            self.beam((s * .2, -.72, .03), (s * .2, 1.0, .03), .06, .05)
        a = np.radians(30)
        d, u = np.array([0, -np.cos(a), np.sin(a)]), np.array([0, np.sin(a), np.cos(a)])
        p = np.array([0, -.43, .274]) - u * .077
        self.slab(p - d * .1, p + d * .3, .56, .03, u, "rubber")
        self.beam(p + d * .2 - u * .04, (0, -.68, .05), .06, .05)

    def shin_arm(self, pivot, length, front=True, along=(0, 0, -1), x=.26):
        """The turning arm of a leg machine, at zero: from the knee's axis to a roll in front of (or behind) the ankle."""
        p, d = np.asarray(pivot, float), np.asarray(along, float)
        side = np.cross(X, d)                               # towards the front of the shin
        with self.at(group="arm", free=("room",)):
            e = p + d * length + side * (.093 if front else -.098)
            for s in (1, -1):
                self.beam(p + X * s * x, e + X * s * x, .045, .03, up=X)
                self.lathe(p + X * s * (x - .02), X * s, [(0, .015), (0, .06), (.04, .06), (.04, .015)], "rim", 32)
            self.roller(e - X * (x - .02), e + X * (x - .02), .048)
            self.rod(e - X * (x + .02), e + X * (x + .02), .012, "steel", solid=False)

    def foot_rests(self, pivot, reach, z):
        for k, s in (("L", 1), ("R", -1)):
            with self.at(group="arm." + k, free=("room",)):
                x, y = pivot
                self.slab((s * x, y - reach + .06, z), (s * x, y - reach - .24, z), .12, .025, Z, "rubber")
                self.beam((s * (x + .075), y - reach, z - .03), (s * (x + .123), y - reach + .03, .32), .035, .035)

    def bar_pad(self):
        with self.at(group="bar"):
            self.rod((-.17, 0, 0), (.17, 0, 0), .036, "pad", 32, .015, solid=False)
            self._solid("rod", True, a=(-.17, 0, 0), b=(.17, 0, 0), r=.036)

    def calf_machine(self):
        """Shoulder pads on a rising yoke, and a block for the balls of the feet."""
        with self.at(group="yoke", free=("room",)):
            for s in (1, -1):
                self.slab((s * .155, -.13, .095), (s * .155, .1, .095), .1, .07, -Z)
                self.beam((s * .155, -.14, .14), (s * .155, .1, .14), .04, .03)
                self.beam((s * .155, -.14, .14), (s * .155, -.46, .14), .05, .04)
                g, u = np.array([s * .27, -.22, .02]), np.array([0, .25, 1]) / np.hypot(1, .25)
                self.rod(g - u * .07, g + u * .07, .015, "rubber", grip=True)
                self.rod(g + u * .07, (s * .155, -.2, .14), .012, "steel", 14, solid=False)
            self.beam((-.19, -.46, .14), (.19, -.46, .14), .05, .05)
        for s in (1, -1):
            self.rod((s * .16, -.46, .05), (s * .16, -.46, 1.95), .018, "steel")
            self.beam((s * .24, -.56, .03), (s * .24, -.56, 1.98), .06, .06)
            self.beam((s * .24, -.75, .03), (s * .24, .35, .03), .06, .05)
        self.beam((-.24, -.52, 1.98), (.24, -.52, 1.98), .08, .06)
        for i in range(12):
            self.box((0, -.56, .1 + i * .048), (.29, .1, .042), "rubber")
        self.box((0, -.165, .102), (.46, .2, .1), "rubber", bevel=.02)
        self.box((0, -.2, .05), (.46, .3, .06), "frame")

    def seated_calf(self):
        self.slab((0, -.16, .5), (0, .2, .5), .34)
        self.beam((0, .02, .41), (0, .02, .04), .06, .06)
        self.beam((0, .25, .04), (0, -1.0, .04), .07, .05)
        self.foot_bar(.25)
        self.foot_bar(-1.0)
        self.box((0, -.6, .1), (.42, .17, .08), "rubber", bevel=.02)
        self.beam((0, -.95, .05), (0, -.95, .57), .06, .06)
        with self.at(group="arm", free=("room",)):
            self.beam((0, -.95, .57), (0, -.52, .84), .05, .05)
            self.cushion((0, -.41, .79), (.42, .15, .07), about(X, 8))
            self.beam((0, -.52, .84), (0, -.36, .84), .05, .04)
            self.rod((-.24, -.44, .885), (.24, -.44, .885), .015, "rubber", grip=True)
            with self.at(0, -.95, .63):
                for s in (1, -1):
                    self.rod((0, 0, 0), (s * .24, 0, 0), .022, "steel", solid=False)
                    self.plate(s * .06, .16, .045, s)
                    self.plate(s * .11, .16, .045, s)

    def preacher(self, shoulder, slope=40):
        """Seat, post and the sloping pad the upper arms lie on, set to a shoulder at (y, z)."""
        self.slab((0, -.02, .46), (0, .36, .46), .34)
        self.beam((0, .16, .37), (0, .16, .04), .06, .06)
        self.beam((0, .38, .04), (0, -.6, .04), .07, .05)
        self.foot_bar(.38)
        self.foot_bar(-.6)
        a = np.radians(slope)
        d, n = np.array([0, -np.cos(a), -np.sin(a)]), np.array([0, -np.sin(a), np.cos(a)])
        p = np.array([0, *shoulder]) + d * .2 - n * .05
        self.slab(p, p + d * .3, .5, .07, n)
        q = p + d * .16 - n * .07
        self.beam(q, (0, q[1], .05), .07, .06)

    # ---- cardio ----
    def rower(self, y0=-1.05, y1=.85, z=.33):
        self.beam((0, y0 + .25, z - .04), (0, y1, z - .04), .06, .06)
        self.beam((0, y1 - .05, z - .06), (0, y1 - .05, .04))
        self.foot_bar(y1 - .05, .46)
        self.beam((0, y0, .1), (0, y0, .04))
        self.foot_bar(y0 - .1, .5)
        self.lathe((-.06, y0 - .1, .42), X, [(0, .05), (0, .25), (.012, .27), (.108, .27), (.12, .25), (.12, .05)], "rubber", 64)
        self.lathe((-.064, y0 - .1, .42), X, [(0, .04), (0, .1), (.128, .1), (.128, .04)], "rim", 40)
        self.beam((0, y0 - .1, .14), (0, y0 + .3, z - .06))
        with self.at(group="seat"):
            self.cushion((0, 0, z + .035), (.3, .24, .05))
            self.box((0, 0, z), (.12, .2, .03), "steel")

    def footplates(self, y, z, angle):
        """Angled plates for the feet on a rower or cable row: y, z where the ball of the foot presses."""
        a = np.radians(angle)
        d = np.array([0, -np.cos(a), np.sin(a)])
        n = np.array([0, np.sin(a), np.cos(a)])
        for s in (1, -1):
            p = np.array([s * .11, y, z])
            self.slab(p - n * .003 - d * .13, p - n * .003 + d * .13, .12, .02, n, "rubber")

    def bike(self, crank=(0, -.12, .36), saddle=(0, .16, .98), bars=(-.6, 1.12)):
        cy, cz = crank[1], crank[2]
        self.beam((0, saddle[1] + .06, saddle[2] - .12), (0, cy + .05, cz), .05, .05)
        self.beam((0, cy, cz), (0, bars[0] + .08, .5), .06, .06)
        self.beam((0, bars[0] + .08, .42), (0, bars[0] + .02, bars[1] - .04), .05, .05)
        self.lathe((-.03, bars[0] + .02, .33), X, [(0, .05), (0, .23), (.01, .25), (.05, .25), (.06, .23), (.06, .05)], "rubber", 64)
        self.lathe((-.034, bars[0] + .02, .33), X, [(0, .03), (0, .08), (.068, .08), (.068, .03)], "rim", 40)
        self.beam((0, bars[0] + .02, .05), (0, .42, .05), .06, .05)
        self.beam((0, cy, cz - .02), (0, cy, .06))
        self.foot_bar(bars[0] - .06, .5)
        self.foot_bar(.42, .5)
        self.slab((0, saddle[1] - .13, saddle[2] + .005), (0, saddle[1] + .13, saddle[2]), .15, .05)
        self.rod((-.27, bars[0], bars[1]), (.27, bars[0], bars[1]), .016, "rubber", grip=True)
        self.lathe((-.075, cy, cz), X, [(0, .02), (0, .05), (.15, .05), (.15, .02)], "rim", 32)
        with self.at(group="crank"):
            for s in (1, -1):
                self.beam((s * .09, cy, cz), (s * .09, cy, cz - s * .17), .02, .03, "steel", up=X)
        for k, s in (("L", 1), ("R", -1)):
            with self.at(group="pedal." + k):
                self.box((s * .15, 0, -.012), (.1, .09, .022), "rubber")

    def elliptical(self, flywheel=(0, .72, .3)):
        """Two decks going round with the flywheel behind, and two arms swinging from a shaft in front."""
        y, z = flywheel[1], flywheel[2]
        self.lathe((-.04, y, z), X, [(0, .05), (0, .22), (.01, .24), (.07, .24), (.08, .22), (.08, .05)], "rubber", 64)
        self.lathe((-.045, y, z), X, [(0, .03), (0, .09), (.09, .09), (.09, .03)], "rim", 40)
        self.beam((0, -.68, .06), (0, y + .22, .06), .08, .05)
        self.beam((0, -.68, .06), (0, -.74, 1.28), .06, .07, up=X)
        self.beam((0, y, .06), (0, y, z), .06, .06)
        self.foot_bar(-.68, .56)
        self.foot_bar(y + .2, .56)
        self.box((0, -.77, 1.34), (.26, .05, .16), "rubber", R=about(X, -20))
        self.rod((-.2, -.66, .72), (.2, -.66, .72), .022, "steel", solid=False)
        for s, side in ((1, "L"), (-1, "R")):
            with self.at(group="pedal." + side, free=("room",)):
                self.box((s * .14, 0, -.02), (.13, .36, .03), "rubber")
                self.beam((s * .14, .15, -.04), (s * .14, .42, -.02), .03, .03, "steel")
            with self.at(group="swing." + side, free=("room",)):
                self.beam((s * .23, -.66, .72), (s * .23, -.42, 1.22), .035, .035, up=X)
                self.rod((s * .23, -.38, 1.2), (s * .23, -.44, 1.4), .019, "rubber", grip=True)
                self.beam((s * .23, -.66, .72), (s * .23, -.55, .28), .03, .03, up=X)

    def treadmill(self, y0=-.85, y1=.8, z=.16):
        self.box((0, (y0 + y1) / 2, z - .05), (.5, y1 - y0, .08), "rubber")
        for s in (1, -1):
            self.box((s * .3, (y0 + y1) / 2, z - .045), (.1, y1 - y0 + .05, .1), "frame", bevel=.015)
            self.beam((s * .32, y0 + .08, .08), (s * .32, y0 - .06, 1.2), .05, .07, up=X)
            self.rod((s * .32, y0 - .03, 1.0), (s * .32, y0 + .33, .98), .018, "rubber")
        self.box((0, y0 - .06, 1.2), (.68, .06, .22), "rubber", R=about(X, -25))
        self.box((0, y0 + .02, .13), (.66, .3, .16), "frame", bevel=.03)
        with self.at(group="belt", free=("room",)):
            for y in np.arange(y0 + .2, y1 - .45, .3):
                self.parts.append(dict(group="belt", verts=np.array([[x, y + dy, z - .0095 + dz] for x in (-.24, .24) for dy in (0, .02) for dz in (0, .003)]),
                                       faces=[(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat="frame", bevel=0, smooth=False))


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
