"""The character: skeleton, inverse kinematics, gripping hands and skin. Plain numpy, no Blender.

World axes: +X is the person's left, -Y the way they face, +Z up. Rotations are 3x3 matrices away from the rest pose.
Arms and legs are solved for the left; the right side is the same solve through a mirror, so the two can never differ.
"""

from functools import lru_cache
from pathlib import Path

import numpy as np
import scipy.sparse as sp
from scipy.optimize import minimize

import muscles

HERE = Path(__file__).parent
MIRROR = np.diag([-1.0, 1.0, 1.0])
X, Y, Z = np.eye(3)
FINGER = .0095                 # half the thickness of a finger, joint to pad


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-9)


def about(axis, deg):
    a, (x, y, z) = np.radians(deg), unit(axis)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def frame(d, h):
    """Orthonormal basis with first axis d and the second as near h as it can be."""
    d = unit(d)
    h = unit(h - d * (d @ h))
    return np.stack([d, h, np.cross(d, h)], 1)


def signed(a, b, axis):
    """Degrees from a to b, looking along axis."""
    a, b = a - axis * (a @ axis), b - axis * (b @ axis)
    return np.degrees(np.arctan2(np.cross(a, b) @ axis, a @ b))


def between(a, b):
    return np.degrees(np.arccos(np.clip(unit(a) @ unit(b), -1, 1)))


def swing(a, b):
    """The shortest rotation taking direction a to b."""
    a, b = unit(a), unit(b)
    c = np.cross(a, b)
    n = np.linalg.norm(c)
    return np.eye(3) if n < 1e-8 else about(c / n, np.degrees(np.arctan2(n, a @ b)))


def twist_of(R, axis):
    """The part of R that turns about axis, in degrees."""
    q = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]])
    w = 1 + np.trace(R)
    return (np.degrees(2 * np.arctan2(q @ axis, w)) + 180) % 360 - 180


class Body:
    def __init__(self):
        d = np.load(HERE / "body.npz")
        self.verts, self.faces = d["verts"].astype(float), d["faces"]
        self.bones = [str(b) for b in d["bones"]]
        self.index = {b: i for i, b in enumerate(self.bones)}
        self.parent = {b: str(p) for b, p in zip(self.bones, d["parents"])}
        self.head = {b: h.astype(float) for b, h in zip(self.bones, d["heads"])}
        self.tail = {b: h.astype(float) for b, h in zip(self.bones, d["tails"])}
        for b in self.bones:                      # exactly symmetric joints
            if b.endswith(".R"):
                self.head[b], self.tail[b] = MIRROR @ self.head[b[:-1] + "L"], MIRROR @ self.tail[b[:-1] + "L"]
        self.W = sp.csr_matrix((d["ww"], (d["wi"], d["wb"])), (len(self.verts), len(self.bones)))
        self.hips = (self.head["upperleg01.L"] + self.head["upperleg01.R"]) / 2
        W = self.W.toarray()
        part = {"spine": "torso", "root": "torso", "pelvis": "torso", "clavicle": "torso", "shoulder": "torso", "neck": "neck", "head": "head",
                "upperarm": "upperarm", "lowerarm": "forearm", "wrist": "hand", "finger": "hand", "upperleg": "thigh", "lowerleg": "shin", "foot": "foot", "toes": "foot"}
        name = {b: next(v for k, v in part.items() if b.startswith(k)) for b in self.bones}
        label = [name[b] + (b[-2:] if b[-2] == "." and name[b] not in ("torso", "neck", "head") else "") for b in self.bones]
        self.part = np.array(label)[W.argmax(1)]  # which body part each vertex belongs to
        # delta mush: remember how the skin sits on its own smoothed self, and put that back after every pose
        n, f = len(self.verts), self.faces
        e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]])
        e = e[e[:, 0] != e[:, 1]]
        A = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
        A = ((A + A.T) > 0).astype(float)
        A = sp.diags(1 / np.asarray(A.sum(1)).ravel()) @ A
        self.smooth = (.5 * sp.eye(n) + .5 * A).tocsr()
        hand = np.array([p.startswith(("hand", "foot", "head")) for p in self.part]).astype(float)
        for _ in range(4):
            hand = self.smooth @ hand
        self.mush = 1 - np.clip(hand * 1.5, 0, 1)        # fingers and toes are too fine to smooth
        self.tri = np.vstack([f[:, :3], f[f[:, 2] != f[:, 3]][:, [0, 2, 3]]])
        s = self._relax(self.verts)
        self.delta = np.einsum("nji,nj->ni", self._tangent(s), self.verts - s)
        self._hand()

    # ---- muscles ----
    def flesh(self):
        """Puts the muscles and bones on; only needed to draw."""
        self.refine, self.fine, core, self.muscles, self.bone, self.grain = muscles.build(self.verts, self.faces, self.head)
        # hands, feet and head are plain and keep their own surface
        bare = self.refine @ np.array([p.startswith(("hand", "foot", "head")) for p in self.part]).astype(float)
        self.core = core * np.clip(1.3 - 1.6 * bare, 0, 1)
        self.plain = np.clip(bare * 1.6 - .3, 0, 1)
        self.fine_tri = np.vstack([self.fine[:, :3], self.fine[:, [0, 2, 3]]])
        u, k = muscles.U, muscles.K
        faces, at = [], 0
        for _ in self.muscles:
            faces.append(muscles.grid_faces(u, 2 * k - 2) + at)
            at += u * (2 * k - 2)
        self.belly_faces = np.vstack(faces)
        for m, b in self.muscles.items():
            b["rest"] = self._length(b, self.refine @ self.verts)

    def _length(self, b, v):
        G = (b["tie"] @ v).reshape(muscles.U, muscles.K, 3)[:, muscles.K // 2]
        return np.linalg.norm(np.diff(G, axis=0), axis=1).sum()

    def flex(self, skins):
        """{muscle: swell per frame}: a muscle thickens as its ends come together and thins as it is stretched."""
        fine = [self.refine @ v for v in skins]
        return {m: np.clip((np.array([self._length(b, v) for v in fine]) / b["rest"]) ** -1.7, .65, 1.8) for m, b in self.muscles.items()}

    def looks(self, primary, secondary, sides="LR"):
        """Fixed per-vertex fields of the muscles for the painter."""
        lit = {k: {m + s for g in gs for m in muscles.GROUPS[g] for s in (".L", ".R") if s[1] in sides} for k, gs in (("primary", primary), ("secondary", secondary))}
        ring = self._ring()
        out = {k: [] for k in ("primary", "secondary", "across", "along", "pale")}
        for i, (m, b) in enumerate(self.muscles.items()):
            for k in ("primary", "secondary"):
                out[k].append(np.full(b["shape"].size // muscles.K * len(ring), float(m in lit[k])))
            out["across"].append((b["across"][:, ring] + i * 37.0).ravel())
            out["along"].append(b["along"][:, ring].ravel())
            out["pale"].append(b["pale"][:, ring].ravel())
        return {k: np.concatenate(v) for k, v in out.items()}

    @staticmethod
    def _ring():
        k = muscles.K
        return np.concatenate([np.arange(k), np.arange(k - 2, 0, -1)])

    def anatomy(self, v, swell, k):
        """Frame k of the posed skin v taken apart: the frame's surface, every muscle's, and lines along the bones."""
        f = self.refine @ v
        t = self.fine_tri
        c = np.cross(f[t[:, 1]] - f[t[:, 0]], f[t[:, 2]] - f[t[:, 0]])
        n = np.stack([np.bincount(t.ravel(), np.repeat(c[:, a], 3), len(f)) for a in range(3)], 1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        ring, K = self._ring(), muscles.K
        top = np.arange(len(ring)) < K
        parts = []
        for m, b in self.muscles.items():
            P, N, D = b["tie"] @ f, b["tie"] @ n, b["tie"] @ self.core
            N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
            out = -D + (D * .9 + b["rise"] * swell[m][k]) * b["shape"].ravel() - .001      # from the frame up to a full belly
            under = -D - .005
            P, N, out, under = (x.reshape(muscles.U, K, -1)[:, ring] for x in (P, N, out, under))
            parts.append((P + N * np.where(top[None, :, None], out, under)).reshape(-1, 3))
        lines = [(b["tie"] @ (f - n * self.core[:, None]) + (b["tie"] @ n) * b["r"] * .35, b["r"]) for b in self.bone.values()]
        return f - n * self.core[:, None], np.vstack(parts), lines

    # ---- skin ----
    def _relax(self, v, n=8):
        for _ in range(n):
            v = self.smooth @ v
        return v

    def normals(self, v):
        t = self.tri
        c = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        n = np.stack([np.bincount(t.ravel(), np.repeat(c[:, k], 3), len(v)) for k in range(3)], 1)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

    def _tangent(self, v):
        n = self.normals(v)
        if not hasattr(self, "_edge"):
            self._edge = np.zeros(len(v), int)
            f = self.faces
            self._edge[f[:, 0]], self._edge[f[:, 1]], self._edge[f[:, 2]], self._edge[f[:, 3]] = f[:, 1], f[:, 2], f[:, 0], f[:, 0]
        t = v[self._edge] - v
        t -= n * (t * n).sum(1, keepdims=True)
        t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-12)
        return np.stack([t, n, np.cross(t, n)], 2)

    def skin(self, pose):
        """Vertices for a solved pose {bone: (R, joint position)}: dual quaternions, so twisted limbs keep their girth."""
        q0, q1 = np.zeros((len(self.bones), 4)), np.zeros((len(self.bones), 4))
        for i, b in enumerate(self.bones):
            R, p = pose[b]
            t = p - R @ self.head[b]
            q0[i] = quat(R)
            q1[i] = .5 * qmul(np.array([0, *t]), q0[i])
        W = self.W
        # one hemisphere per vertex, taken from its strongest bone
        if not hasattr(self, "_pivot"):
            self._pivot = np.asarray(W.argmax(1)).ravel()
            c = W.tocoo()
            self._coo = c.row, c.col, c.data
        r, c, w = self._coo
        s = np.sign((q0[self._pivot[r]] * q0[c]).sum(1))
        s[s == 0] = 1
        M = sp.csr_matrix((w * s, (r, c)), W.shape)
        a, b = M @ q0, M @ q1
        n = np.linalg.norm(a, axis=1, keepdims=True)
        a, b = a / n, b / n
        b -= a * (a * b).sum(1, keepdims=True)
        v = self.verts
        w0, u = a[:, :1], a[:, 1:]
        x = v + 2 * np.cross(u, np.cross(u, v) + w0 * v)
        x = x + 2 * (w0 * b[:, 1:] - b[:, :1] * u + np.cross(u, b[:, 1:]))
        sm = self._relax(x)
        y = sm + np.einsum("nij,nj->ni", self._tangent(sm), self.delta)
        return x + (y - x) * self.mush[:, None]

    # ---- hand ----
    def _hand(self):
        h = self.head
        w = h["wrist.L"]
        k = [h[f"finger{i}-1.L"] for i in range(2, 6)]
        f = unit(np.mean(k, 0) - w)
        a = k[0] - k[3]
        a = unit(a - f * (a @ f))                 # across the palm, little finger to index
        n = np.cross(f, a)
        curl = self.tail["finger3-3.L"] - h["finger3-1.L"]
        if curl @ n < 0:
            n = -n                                # out of the palm
        self.palm = dict(w=w, k=np.mean(k, 0), f=f, a=a, n=n)

    def bar_in_hand(self, r):
        """Where the middle of a bar of radius r lies in the rest hand."""
        p = self.palm
        return p["k"] - p["f"] * .016 + p["n"] * (.0165 + r)

    @lru_cache(maxsize=None)
    def fist(self, r, close=1.0):
        """The closed hand round a bar of radius r, in the rest hand's space: {bone: (turn, joint position)}. Each finger
        joint closes until its bone meets the bar; the thumb then locks over the first two fingers without touching them."""
        p, h, t = self.palm, self.head, self.tail
        c, a, n, f = self.bar_in_hand(r), p["a"], p["n"], p["f"]
        away = lambda q: np.linalg.norm((q - c) - np.outer((q - c) @ a, a), axis=1)
        out, bones = {}, []
        flex = np.cross(f, n)
        mid = (h["finger3-1.L"] + h["finger4-1.L"]) @ a / 2
        for i in range(2, 6):
            # knuckles close up and fingers lie side by side, not fanned as they are at rest
            pos = h[f"finger{i}-1.L"].copy()
            pos += a * (mid - pos @ a) * .2 * close
            lie = h[f"finger{i}-2.L"] - h[f"finger{i}-1.L"]
            R = about(n, close * signed(lie, unit(f + a * (mid - pos @ a) * 3.2), n))
            for j in range(1, 4):
                b = f"finger{i}-{j}.L"
                seg = (t[b] if j == 3 else h[f"finger{i}-{j + 1}.L"]) - h[b]
                for ang in np.arange(0, 100, 1.5):
                    T = about(flex, ang) @ R
                    q = pos + np.outer(np.linspace(.45, 1, 5), T @ seg)
                    if away(q).min() <= r + FINGER:
                        break
                R = about(flex, ang * close) @ R
                out[b] = (R, pos)
                bones.append(pos + np.outer(np.linspace(0, 1, 6), R @ seg))
                pos = pos + R @ seg
        fingers = np.vstack(bones)
        index, second = bones[1], bones[4]
        b1, b2, b3 = (f"finger1-{j}.L" for j in (1, 2, 3))

        def chain(x):
            R1 = about(f, x[0]) @ about(a, x[1]) @ about(n, x[2])
            axis = unit(R1 @ np.cross(t[b3] - h[b1], n))
            R2 = about(axis, x[3]) @ R1
            R3 = about(axis, x[4]) @ R2
            p1 = h[b1]
            p2 = p1 + R1 @ (h[b2] - h[b1])
            p3 = p2 + R2 @ (h[b3] - h[b2])
            return (R1, R2, R3), (p1, p2, p3, p3 + R3 @ (t[b3] - h[b3]))

        goal = (index.mean(0) + second.mean(0)) / 2
        goal = goal + unit(goal - c - a * ((goal - c) @ a)) * .019

        def cost(x):
            _, q = chain(x)
            pts = np.vstack([q[1] + np.outer(np.linspace(.2, 1, 6), q[2] - q[1]), q[2] + np.outer(np.linspace(.15, 1, 6), q[3] - q[2])])
            hit = np.maximum(.0185 - np.linalg.norm(pts[:, None] - fingers[None], axis=2).min(1), 0)
            bar = np.maximum(r + .0105 - away(pts), 0)
            loose = np.maximum(away(pts[-4:]) - (r + .029), 0)
            return ((hit ** 2).sum() * 3 + (bar ** 2).sum() * 3 + (loose ** 2).sum()) * 4e4 + ((q[3] - goal) ** 2).sum() * 6e3 + (np.array(x) ** 2).sum() * 1.5e-4

        box = [(-80, 80), (-55, 55), (-55, 55), (-10, 60), (-5, 80)]
        best = min((minimize(cost, x0, method="Powell", bounds=box) for x0 in ([0, 0, 0, 20, 20], [40, 10, 10, 30, 40], [-40, -10, -10, 30, 40], [0, 30, -30, 30, 30])),
                   key=lambda m: m.fun)
        R, q = chain(best.x)
        for b, k, o in zip((b1, b2, b3), R, q):
            out[b] = (k, o)
        return out

    # ---- solving ----
    def solve(self, s):
        """s: hips (3), root (3x3), spine {lumbar, thoracic, side, twist}, neck {flex, side, twist}, and per side
        arm / leg dictionaries as `reach` and `step` take them. Returns the pose and what the joints are doing."""
        h, pose, info = self.head, {}, {}
        R0 = s["root"]
        at = lambda b: s["hips"] + R0 @ (h[b] - self.hips)
        for b in ("root", "pelvis.L", "pelvis.R", "spine05"):
            pose[b] = [R0, at(b)]
        sp_ = s.get("spine", {})

        def follow(b, local):
            P, p = pose[self.parent[b]]
            pose[b] = [P @ local, p + P @ (h[b] - h[self.parent[b]])]

        for b, k, share in (("spine05", "lumbar", .3), ("spine04", "lumbar", .35), ("spine03", "lumbar", .35), ("spine02", "thoracic", .55), ("spine01", "thoracic", .45)):
            follow(b, about(Z, sp_.get("twist", 0) * .2) @ about(Y, sp_.get("side", 0) * .2) @ about(X, sp_.get(k, 0) * share))
        nk = s.get("neck", {})
        for b in ("neck01", "neck02", "neck03", "head"):
            follow(b, about(Z, nk.get("twist", 0) / 4) @ about(Y, nk.get("side", 0) / 4) @ about(X, nk.get("flex", 0) / 4))
        for side in "LR":
            arm = s["arms"][side]
            # shoulder blade follows the arm overhead, on top of what the lift asks of it
            lift = arm.get("elevate", 0)
            for _ in range(3):
                self._girdle(pose, side, lift, arm.get("protract", 0))
                got = self._reach(pose, side, arm)
                want = arm.get("elevate", 0) + max(0, got["raise"] - 70) * .28
                if abs(want - lift) < .05:
                    break
                lift = want
            if arm.get("settle"):
                got = self._reach(pose, side, self._settled(pose, side, arm))
            info["arm" + side] = got
            info["leg" + side] = self._step(pose, side, s["legs"][side])
        return pose, info

    def _girdle(self, pose, side, up, forward):
        m = 1 if side == "L" else -1
        local = about(Z, -forward * m) @ about(Y, -up * m)
        for b, share in (("clavicle.", .75), ("shoulder01.", .25)):
            b += side
            p = self.parent[b]
            P, o = pose[p]
            k = {1: local}.get(share, about(Z, -forward * m * share) @ about(Y, -up * m * share))
            pose[b] = [P @ k, o + P @ (self.head[b] - self.head[p])]

    def _settled(self, pose, side, arm):
        """On a fixed handle the elbow swings a little, as far as it takes to keep the wrist straight. A weighted mean over
        nearby elbow positions, so it moves smoothly from frame to frame."""
        w0, S = self._reach(pose, side, dict(arm, close=0)), None
        axis = unit(w0["wrist_at"] - w0["shoulder"])
        pole = np.asarray(arm["pole"], float)
        turns, cost = np.arange(-70, 71, 14), []
        for t in turns:
            g = self._reach(pose, side, dict(arm, pole=about(axis, t) @ pole, close=0, quick=True))
            cost.append((max(0, abs(g["bend"]) - 10) / 9) ** 2 + (max(0, g["roll"] - 75, -95 - g["roll"]) / 10) ** 2 + (t / 32) ** 2)
        w = np.exp(-(np.array(cost) - min(cost)) * 1.2)
        return dict(arm, pole=about(axis, float(w @ turns / w.sum())) @ pole)

    def _reach(self, pose, side, arm):
        """Puts a hand on its grip. arm: grip point `at`, handle direction `along` (towards the thumb), `radius`, elbow
        direction `pole`, wrist `cock` (degrees the hand is bent back), or a whole hand turn `hand` with the wrist `at`."""
        M = MIRROR if side == "R" else np.eye(3)
        h = self.head
        Rg, pg = pose["shoulder01." + side]
        Rg = M @ Rg @ M
        S = M @ pg + Rg @ (h["upperarm01.L"] - h["shoulder01.L"])
        a, b = h["lowerarm01.L"] - h["upperarm01.L"], h["wrist.L"] - h["lowerarm01.L"]
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        hinge = unit(np.cross(a, b))
        pole = M @ unit(arm["pole"])
        p, r = self.palm, arm.get("radius", .014)
        fold = arm.get("close", 1.0)

        def bend(W):
            d = W - S
            n = np.linalg.norm(d)
            miss = max(0, n - (la + lb) * .9995)
            n = min(n, (la + lb) * .9995)
            d = unit(d)
            c = (la * la + n * n - lb * lb) / (2 * la * n)
            k = unit(pole - d * (d @ pole))
            E = S + d * la * c + k * la * np.sqrt(max(0, 1 - c * c))
            return E, S + d * n, unit(np.cross(k, d)), miss

        if "hand" in arm:
            Rh = M @ arm["hand"] @ M
            E, W, hx, miss = bend(M @ np.asarray(arm["at"], float))
        else:
            G, u = M @ np.asarray(arm["at"], float), M @ unit(arm["along"])
            base = np.stack([p["f"], p["a"], p["n"]], 1)
            c0 = self.bar_in_hand(r)
            sign = np.sign(np.cross(p["f"], p["a"]) @ p["n"])
            f = unit(G - S - u * ((G - S) @ u))
            e = np.radians(arm.get("cock", 12))
            for _ in range(9 if arm.get("quick") else 30):
                n = sign * np.cross(f, u)
                Rh = np.stack([f, u, n], 1) @ base.T
                E, W, hx, miss = bend(G + Rh @ (p["w"] - c0))
                g = unit(W - E - u * ((W - E) @ u))
                # the open side of the hand is where the wrist can bend back from
                new = unit(np.cos(e) * g - np.sin(e) * sign * np.cross(g, u))
                f = unit(f * .4 + new * .6)
        Ru = frame(E - S, hx) @ frame(a, hinge).T
        Rf = frame(W - E, hx) @ frame(b, hinge).T
        swung = swing(Rg @ a, E - S) @ Rg
        tw = twist_of(Ru @ swung.T, unit(E - S))
        roll = twist_of(Rh @ Rf.T, unit(W - E))
        put = {"upperarm01": (about(E - S, tw * .5) @ swung, S), "upperarm02": (Ru, S),
               "lowerarm01": (about(W - E, roll * .3) @ Rf, E), "lowerarm02": (about(W - E, roll * .75) @ Rf, E)}
        root = {"upperarm01": "upperarm01.L", "upperarm02": "upperarm01.L", "lowerarm01": "lowerarm01.L", "lowerarm02": "lowerarm01.L"}
        for k, (R, o) in put.items():
            pose[k + "." + side] = [M @ R @ M, M @ (o + R @ (h[k + ".L"] - h[root[k]]))]
        pose["wrist." + side] = [M @ Rh @ M, M @ W]
        turns = self.fist(round(r, 4), fold) if fold else {}
        for i in range(1, 6):
            for j in range(1, 4):
                n = f"finger{i}-{j}.L"
                R, o = turns.get(n, (np.eye(3), h[n]))
                pose[n[:-1] + side] = [M @ Rh @ R @ M, M @ (W + Rh @ (o - p["w"]))]
        chest = M @ pose["spine01"][0] @ M
        fw, ax = Rh @ p["f"], Rh @ p["a"]
        return {"shoulder": M @ S, "elbow_at": M @ E, "wrist_at": M @ W, "miss": miss, "elbow": between(E - S, W - E),
                "raise": between(chest.T @ (E - S), -Z), "roll": roll, "hinge": M @ hx,
                "cock": 90 - between(W - E, Rh @ p["n"]), "bend": 90 - between(unit(W - E), ax)}

    def _step(self, pose, side, leg):
        """Puts a foot down. leg: ankle `at`, foot turn `foot` (3x3), knee direction `pole`, `toes` (degrees bent up)."""
        M = MIRROR if side == "R" else np.eye(3)
        h = self.head
        P, o = pose["pelvis." + side]
        P = M @ P @ M
        S = M @ o + P @ (h["upperleg01.L"] - h["pelvis.L"])
        a, b = h["lowerleg01.L"] - h["upperleg01.L"], h["foot.L"] - h["lowerleg01.L"]
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        d = M @ np.asarray(leg["at"], float) - S
        n = np.linalg.norm(d)
        miss = max(0, n - (la + lb) * .9995)
        n = min(n, (la + lb) * .9995)
        d = unit(d)
        c = (la * la + n * n - lb * lb) / (2 * la * n)
        pole = M @ unit(leg["pole"])
        k = unit(pole - d * (d @ pole))
        E = S + d * la * c + k * la * np.sqrt(max(0, 1 - c * c))
        A = S + d * n
        hx = unit(np.cross(k, d))
        Ru, Rl = frame(E - S, hx) @ frame(a, X).T, frame(A - E, hx) @ frame(b, X).T
        Rt = M @ leg["foot"] @ M
        swung = swing(P @ a, E - S) @ P
        tw = twist_of(Ru @ swung.T, unit(E - S))
        roll = twist_of(Rt @ Rl.T, unit(A - E))
        put = {"upperleg01": (about(E - S, tw * .5) @ swung, S, "upperleg01.L"), "upperleg02": (Ru, S, "upperleg01.L"),
               "lowerleg01": (Rl, E, "lowerleg01.L"), "lowerleg02": (about(A - E, roll * .5) @ Rl, E, "lowerleg01.L")}
        for q, (R, o, root) in put.items():
            pose[q + "." + side] = [M @ R @ M, M @ (o + R @ (h[q + ".L"] - h[root]))]
        pose["foot." + side] = [M @ Rt @ M, M @ A]
        pose["toes." + side] = [M @ Rt @ about(X, -leg.get("toes", 0)) @ M, M @ (A + Rt @ (h["toes.L"] - h["foot.L"]))]
        return {"hip_at": M @ S, "knee_at": M @ E, "ankle_at": M @ A, "miss": miss, "knee": between(E - S, A - E),
                "hip": between(P.T @ (E - S), -Z), "ankle": 90 - between(A - E, Rt @ -Y), "hinge": M @ hx}


def quat(R):
    w = np.sqrt(max(0, 1 + R[0, 0] + R[1, 1] + R[2, 2])) / 2
    x = np.sqrt(max(0, 1 + R[0, 0] - R[1, 1] - R[2, 2])) / 2
    y = np.sqrt(max(0, 1 - R[0, 0] + R[1, 1] - R[2, 2])) / 2
    z = np.sqrt(max(0, 1 - R[0, 0] - R[1, 1] + R[2, 2])) / 2
    m = max(w, x, y, z)
    if m == w:
        q = [w, (R[2, 1] - R[1, 2]) / (4 * w), (R[0, 2] - R[2, 0]) / (4 * w), (R[1, 0] - R[0, 1]) / (4 * w)]
    elif m == x:
        q = [(R[2, 1] - R[1, 2]) / (4 * x), x, (R[0, 1] + R[1, 0]) / (4 * x), (R[0, 2] + R[2, 0]) / (4 * x)]
    elif m == y:
        q = [(R[0, 2] - R[2, 0]) / (4 * y), (R[0, 1] + R[1, 0]) / (4 * y), y, (R[1, 2] + R[2, 1]) / (4 * y)]
    else:
        q = [(R[1, 0] - R[0, 1]) / (4 * z), (R[0, 2] + R[2, 0]) / (4 * z), (R[1, 2] + R[2, 1]) / (4 * z), z]
    return np.array(q)


def qmul(a, b):
    return np.array([a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
                     a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]])
