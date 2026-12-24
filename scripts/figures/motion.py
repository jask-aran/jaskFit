"""Turns one exercise's data (exercises.py) into frames: the pose of the body and the place of everything that moves."""

import math

import numpy as np

from body import MIRROR, Body, X, Y, Z, about, frame, unit
from kit import Kit

FPS = 15
LOWER, PAUSE, LIFT = 30, 6, 15          # 2 s, 0.4 s, 1 s, 0.4 s


class Move:
    """A value that travels from a (start of the rep) to b (turnaround), curving by way of `via` if given."""

    def __init__(self, a, b, via=None):
        self.a, self.b, self.via = (None if v is None else np.asarray(v, float) for v in (a, b, via))

    def at(self, s):
        if self.via is None:
            return self.a + (self.b - self.a) * s
        c = 2 * self.via - (self.a + self.b) / 2
        return (1 - s) ** 2 * self.a + 2 * s * (1 - s) * c + s * s * self.b


class Arc:
    """A point on a circle: centre, the two directions that span it, radius, and degrees from the first to the second."""

    def __init__(self, centre, u, v, radius, a, b):
        self.c, self.u, self.v, self.r, self.a, self.b = np.asarray(centre, float), unit(u), unit(v), radius, a, b

    def at(self, s):
        t = math.radians(self.a + (self.b - self.a) * s)
        return self.c + self.r * (math.cos(t) * self.u + math.sin(t) * self.v)


class Keys:
    """Passes smoothly through several values in turn; `loop` joins the last back to the first."""

    def __init__(self, *v, loop=False):
        self.v, self.loop = [np.asarray(x, float) for x in v], loop

    def at(self, s):
        n = len(self.v)
        x = s % 1 * n if self.loop else min(max(s, 0), 1) * (n - 1)
        i = int(x) if self.loop else min(int(x), n - 2)
        f = x - i
        g = (lambda k: self.v[k % n]) if self.loop else (lambda k: self.v[k] if 0 <= k < n else 2 * self.v[max(0, min(k, n - 1))] - self.v[1 if k < 0 else n - 2])
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)


def value(v, s):
    if isinstance(v, (Move, Arc, Keys)):
        return v.at(s)
    if callable(v):
        return v(s)
    if isinstance(v, dict):
        return {k: value(x, s) for k, x in v.items()}
    return v


def ease(t):
    """Rest to rest, no jerk at either end."""
    return t * t * t * (t * (6 * t - 15) + 10)


def rep(first, tempo=None):
    """Progress through the rep, frame by frame: 0 at the start pose, 1 at the turnaround. `first` is what the start leads into."""
    out, hold, back, rest = tempo or ((LOWER, PAUSE, LIFT, PAUSE) if first == "lower" else (LIFT, PAUSE, LOWER, PAUSE))
    return [ease(i / out) for i in range(out)] + [1.0] * (hold + 1) + [ease(1 - i / back) for i in range(1, back)] + [0.0] * rest


ARMS = ("clavicle", "shoulder01")
REGIONS = {"back": ("spine02", "spine01"), "seat": ("pelvis.L", "pelvis.R", "root", "spine05", "upperleg01.L", "upperleg01.R"),
           "front": ("spine02", "spine01", "spine03"), "belly": ("root", "pelvis.L", "pelvis.R", "spine05", "spine04"),
           "knees": ("lowerleg01.L", "lowerleg01.R", "upperleg02.L", "upperleg02.R")}
SIDES = (("L", np.eye(3)), ("R", MIRROR))


def rigid(R=np.eye(3), t=(0, 0, 0)):
    G = np.eye(4)
    G[:3, :3], G[:3, 3] = R, t
    return G


def put(G, p):
    return G[:3, :3] @ np.asarray(p, float) + G[:3, 3]


class Exercise:
    """data fields besides view, muscles, secondary, expect and `first`:

    kit      [(function of Kit, its options)]
    groups   {name: how it moves}: ("slide", vector) · ("turn", pivot, axis, degrees) · ("on", bone, point at rest, turns with it?)
             · ("toward", [groups], point, distance). A name ending in .* is made for the left and mirrored.
    body     hips, tilt (forward), yaw, roll, spine {lumbar, thoracic, side, twist}, neck {flex, side, twist}, protract, elevate, feet;
             and what holds it: rests [(region, point, normal, sink)], shoulders (y, z) to pin them, over (bone, point, y), leg (hip to ankle)
    hands    at, along (to the thumb), elbow, from (room, shoulder, shoulders or a group), radius, cock, on ("bar", "bells" or None);
             or fingers and palm directions for an open hand, `at` then being the wrist. "R": {...} changes the right.
    feet     at (x, y), lift, yaw, pitch (toes down), knee, from (a group, or "hips"); or ball (x, y, z), to stand on the ball of the foot.
             "L" and "R" may differ.
    cables   [((group, point), (group, point), radius)]
    still    which of the five moments is the still, if not the turnaround
    cycle    seconds, for movement that goes round instead of there and back
    """

    def __init__(self, name, data, body=None):
        self.name, self.data, self.body = name, data, body or Body()
        self.kit = Kit()
        for piece, options in data["kit"]:
            options = dict(options)
            with self.kit.at(**options.pop("place", {})):
                getattr(self.kit, piece)(**options)
        for i, (_, _, r) in enumerate(data.get("cables", [])):
            self.kit.cable(f"cable{i}", r)
        if "cycle" in data:
            n = round(data["cycle"] * FPS)
            self.progress = [i / n for i in range(n)]
            self.moments = [round(n * k) for k in data.get("moments", (0, .2, .4, .6, .8))]
        else:
            self.progress = rep(data.get("first", "lower"), data.get("tempo"))
            top = self.progress.index(1.0)
            self.moments = [min(range(top + 1), key=lambda i: abs(self.progress[i] - q)) for q in (0, .25, .5, .75)] + [top]
        self.turn = self.moments[data.get("telling", 2 if "cycle" in data else 4)]     # the moment the rules and the still use
        self._rest = {}

    def machine(self, s):
        """Groups that move by themselves."""
        out = {"room": np.eye(4)}
        for name, spec in self.data.get("groups", {}).items():
            if spec[0] == "slide":
                G = rigid(t=value(spec[1], s))
            elif spec[0] == "turn":
                R, p = about(spec[2], float(value(spec[3], s))), np.asarray(spec[1], float)
                G = rigid(R, p - R @ p)
            else:
                continue
            if name.endswith(".*"):
                out[name[:-1] + "L"] = G
                out[name[:-1] + "R"] = rigid(MIRROR @ G[:3, :3] @ MIRROR, MIRROR @ G[:3, 3])
            else:
                out[name] = G
        return out

    def torso(self, s, groups):
        """Root, spine and hips at progress s, resting on whatever pads the exercise names."""
        d = value(self.data["body"], s)
        key = repr((d, [g.round(5).tolist() for g in groups.values()]))
        if key in self._rest:
            return self._rest[key]
        b = self.body
        st = dict(spine=d.get("spine", {}), neck=d.get("neck", {}), hips=np.array(d["hips"], float),
                  root=about(Z, d.get("yaw", 0)) @ about(Y, d.get("roll", 0)) @ about(X, d.get("tilt", 0)))
        arm = dict(pole=[0, 1, 0], along=[1, 0, 0], elevate=d.get("elevate", 0), protract=d.get("protract", 0), close=0)
        st["arms"] = {k: dict(arm, at=np.array([.3 * m, 0, 1])) for k, m in (("L", 1), ("R", -1))}
        st["legs"] = self.legs(d, groups, st["hips"])
        rests = d.get("rests", [])
        near = [self._region(r) for r, *_ in rests]
        for _ in range(16 if rests or {"shoulders", "over", "leg"} & set(d) else 0):
            st["legs"] = self.legs(d, groups, st["hips"])
            pose, info = b.solve(st)
            err = 0

            def shift(v):
                nonlocal err
                st["hips"] = st["hips"] + v
                err = max(err, np.abs(v).max())

            if rests:
                v = b.skin(pose)
                gap = [((v[i] - p) @ unit(n)).min() + sink for i, (_, p, n, sink) in zip(near, rests)]
                if len(rests) == 2 and unit(rests[0][2]) @ unit(rests[1][2]) > .99:      # one flat pad: tip until both touch
                    n = unit(rests[0][2])
                    lo = [v[i][((v[i] - p) @ n).argmin()] for i, (_, p, _, _) in zip(near, rests)]
                    turn = np.clip(np.degrees((gap[1] - gap[0]) / (np.cross(X, lo[0] - lo[1]) @ n)), -5, 5)
                    st["root"] = about(X, turn) @ st["root"]
                    shift(-n * gap[1])
                    err = max(map(abs, gap))
                else:
                    for g, (_, _, n, _) in zip(gap, rests):
                        shift(-unit(n) * g)
            if "shoulders" in d:
                at = (info["armL"]["shoulder"] + info["armR"]["shoulder"]) / 2
                shift(np.array([0, d["shoulders"][0] - at[1], d["shoulders"][1] - at[2]]))
            if "over" in d:
                bone, p, y = d["over"]
                shift(np.array([0, y - self.on(pose, bone, p)[1], 0]))
            if "leg" in d:
                a, h = st["legs"]["L"]["at"], info["legL"]["hip_at"]
                shift(np.array([0, 0, a[2] + math.sqrt(max(0, d["leg"] ** 2 - ((a - h)[:2] ** 2).sum())) - h[2]]))
            if err < 2e-4:
                break
        st["body"] = d
        self._rest[key] = st
        return st

    def carrier(self, side):
        """The group a foot stands on."""
        f = value(self.data["body"], 0.0)["feet"]
        g = f.get(side, f).get("from", "room") if isinstance(f, dict) else "room"
        return g[:-1] + side if g.endswith(".*") else g

    def _region(self, name):
        if not hasattr(self.body, "_dense"):
            self.body._dense = self.body.W.toarray()
        return np.nonzero(self.body._dense[:, [self.body.index[b] for b in REGIONS[name]]].sum(1) > .85)[0]

    def on(self, pose, bone, p):
        R, o = pose[bone]
        return o + R @ (np.asarray(p, float) - self.body.head[bone])

    def legs(self, d, groups, hips=None):
        out = {}
        rest, ball = self.body.head["foot.L"], self.body.head["toes.L"]
        for k, M in SIDES:
            f = d["feet"]
            f = f.get(k, f)
            pitch = float(f.get("pitch", 0))
            turn = about(Z, f.get("yaw", 0)) @ about(X, pitch)
            toes = f.get("toes", 0)
            if "ball" in f:             # the ball of the foot stays put with the toes flat, the heel goes where pitch says
                at = np.asarray(f["ball"], float) + [0, 0, ball[2]] - turn @ (ball - rest)
                toes = f.get("toes", np.clip(pitch, -30, 78))
            else:
                at = np.array([f["at"][0], f["at"][1], rest[2] + f.get("lift", 0)], float)
            pole = np.array(f.get("knee", [math.sin(math.radians(f.get("yaw", 0))), -1, .4]), float)
            turn, at, pole = M @ turn @ M, M @ at, M @ pole
            if "from" in f:
                g = f["from"]
                G = rigid(t=hips) if g == "hips" else groups[g[:-1] + k if g.endswith(".*") else g]
                turn, at, pole = G[:3, :3] @ turn, put(G, at), G[:3, :3] @ pole
            out[k] = dict(at=at, foot=turn, pole=pole, toes=toes)
        return out

    def frame(self, s):
        """(pose, joint report, {group: 4x4}) at progress s."""
        groups = self.machine(s)
        st = self.torso(s, groups)
        d = st["body"]
        bare, where = self.body.solve(st)
        specs = self.data.get("groups", {})
        for name, spec in specs.items():
            if spec[0] == "on":
                R = bare[spec[1]][0] if len(spec) > 3 and spec[3] else np.eye(3)
                groups[name] = rigid(R, self.on(bare, spec[1], spec[2]))
        h = value(self.data["hands"], s)
        mid = (where["armL"]["shoulder"] + where["armR"]["shoulder"]) / 2
        arms = {}
        for k, M in SIDES:
            q = dict(h, **h.get("R", {})) if k == "R" else h
            src = q.get("from", "room")
            at, along, pole = (None if v is None else M @ np.asarray(v, float) for v in (q["at"], q.get("along"), q["elbow"]))
            G = np.eye(4)
            if src == "shoulder":
                G = rigid(t=where["arm" + k]["shoulder"])
            elif src == "shoulders":
                G = rigid(t=mid * [0, 1, 1])
            elif src != "room":
                G = groups[src[:-1] + k if src.endswith(".*") else src]
            if q.get("carried"):            # the elbow's direction turns with what the hand holds on to
                pole = G[:3, :3] @ pole
            a = dict(at=put(G, at), pole=pole, radius=q.get("radius", .014), cock=q.get("cock", 12), close=q.get("close", 1.0),
                     elevate=d.get("elevate", 0), protract=d.get("protract", 0))
            if q.get("fingers") is not None:
                p = self.body.palm
                f, n = unit(q["fingers"]), np.asarray(q["palm"], float)
                n = unit(n - f * (f @ n))
                sign = np.sign(np.cross(p["f"], p["a"]) @ p["n"])
                L = np.stack([f, sign * np.cross(n, f), n], 1) @ np.stack([p["f"], p["a"], p["n"]], 1).T
                a.update(hand=G[:3, :3] @ M @ L @ M, close=q.get("close", .12), radius=.03)
            else:
                a["along"] = G[:3, :3] @ along
            if "along" in a and (q.get("on") == "bells" or q.get("loose")):     # a loose handle turns to suit the wrist
                for _ in range(4):
                    got = self.body.solve(dict(st, arms={**{x: dict(a, close=0) for x in "LR"}, k: dict(a, close=0)}))[1]["arm" + k]
                    f = unit(got["wrist_at"] - got["elbow_at"])
                    lean = f @ unit(a["along"])
                    keep = np.clip(lean, -.17, .17)
                    a["along"] = unit(unit(a["along"]) - f * (lean - keep))
            a["settle"] = "along" in a and not q.get("pinned") and not a["close"] == 0
            arms[k] = a
            if q.get("on") == "bells":
                up = M @ np.asarray(q.get("up", [0, 0, 1]), float)
                x = unit(a["along"])
                groups["bell." + k] = rigid(frame(x, up if abs(unit(up) @ x) < .95 else Y), a["at"])
        if h.get("on") == "bar":
            turn = about(X, float(h.get("turn", 0)))
            o = (arms["L"]["at"] + arms["R"]["at"]) / 2 * ([0, 1, 1] if not h.get("free") else [1, 1, 1])
            if "lead" in h:             # cupped between the palms, that far past the wrists
                R = groups[h["from"]][:3, :3] if h["from"] in groups else np.eye(3)
                o = o + R @ unit(np.asarray(h["fingers"], float) * [0, 1, 1]) * h["lead"]
                turn = R @ turn
            groups["bar"] = rigid(turn, o)
        for name, spec in specs.items():
            if spec[0] == "toward":
                o = np.mean([groups[g][:3, 3] for g in spec[1]], 0)
                groups[name] = rigid(t=o + unit(np.asarray(spec[2], float) - o) * spec[3])
        pull = 0
        for i, (a, b, _) in enumerate(self.data.get("cables", [])):
            p, q = put(groups[a[0]], a[1]), put(groups[b[0]], b[1])
            groups[f"cable{i}"] = rigid(frame(q - p, Z if abs(unit(q - p) @ Z) < .9 else X) @ np.diag([np.linalg.norm(q - p), 1, 1]), p)
            if i == 0:
                pull = np.linalg.norm(q - p)
        if any(q["group"] == "stack" for q in self.kit.parts):          # the weights rise by what the cable gives
            if not hasattr(self, "slack"):
                self.slack = 0
                self.slack = min(self.frame(x)[2]["stack"][2, 3] for x in set(self.progress))
            groups["stack"] = rigid(t=(0, 0, pull - self.slack))
        pose, info = self.body.solve(dict(st, arms=arms))
        info["arms"], info["s"], info["chest"] = arms, s, pose["spine01"][0]
        return pose, info, groups
