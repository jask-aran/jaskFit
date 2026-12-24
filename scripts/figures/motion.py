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


def value(v, s):
    if isinstance(v, (Move, Arc)):
        return v.at(s)
    if isinstance(v, dict):
        return {k: value(x, s) for k, x in v.items()}
    return v


def ease(t):
    """Rest to rest, no jerk at either end."""
    return t * t * t * (t * (6 * t - 15) + 10)


def rep(first):
    """Progress through the rep, frame by frame: 0 at the start pose, 1 at the turnaround. `first` is what the start leads into."""
    out, back = (LOWER, LIFT) if first == "lower" else (LIFT, LOWER)
    return [ease(i / out) for i in range(out)] + [1.0] * (PAUSE + 1) + [ease(1 - i / back) for i in range(1, back)] + [0.0] * PAUSE


REGIONS = {"back": ("spine02", "spine01"), "seat": ("pelvis.L", "pelvis.R", "root", "spine05", "upperleg01.L", "upperleg01.R"), "chest": ("spine02", "spine01")}


class Exercise:
    def __init__(self, name, data, body=None):
        self.name, self.data, self.body = name, data, body or Body()
        self.kit = Kit()
        for piece, options in data["kit"]:
            getattr(self.kit, piece)(**options)
        self.progress = rep(data.get("first", "lower"))
        self._rest = {}

    def torso(self, s):
        """Root, spine and hips at progress s, resting on whatever pads the exercise names."""
        d = value(self.data["body"], s)
        key = repr(d)
        if key in self._rest:
            return self._rest[key]
        st = dict(spine=d.get("spine", {}), neck=d.get("neck", {}), root=about(X, d.get("tilt", 0)), hips=np.array(d["hips"], float))
        arm = dict(at=[.3, -.3, 1], along=[1, 0, 0], pole=[0, 1, 0], elevate=d.get("elevate", 0), protract=d.get("protract", 0), close=0)
        st["arms"] = {k: dict(arm, at=np.array([.3 * m, 0, 1])) for k, m in (("L", 1), ("R", -1))}
        st["legs"] = self.legs(d)
        rests = d.get("rests", [])
        if rests:
            W = self.body.W.toarray()
            near = [np.nonzero(W[:, [self.body.index[b] for b in REGIONS[r]]].sum(1) > .85)[0] for r, *_ in rests]
            for _ in range(12):
                v = self.body.skin(self.body.solve(st)[0])
                gap = [((v[i] - p) @ unit(n)).min() + sink for i, (_, p, n, sink) in zip(near, rests)]
                n = unit(rests[0][2])
                if len(rests) == 2:      # tip about X until both touch
                    lo = [v[i][((v[i] - p) @ unit(m)).argmin()] for i, (_, p, m, _) in zip(near, rests)]
                    arm_ = np.cross(X, lo[0] - lo[1]) @ n
                    turn = np.clip(np.degrees((gap[1] - gap[0]) / arm_), -5, 5)
                    st["root"] = about(X, turn) @ st["root"]
                    st["hips"] = st["hips"] - n * gap[1]
                    if max(map(abs, gap)) < 2e-4:
                        break
                else:
                    st["hips"] = st["hips"] - n * gap[0]
                    if abs(gap[0]) < 2e-4:
                        break
        st["body"] = d
        self._rest[key] = st
        return st

    def legs(self, d):
        out = {}
        for k, m in (("L", 1), ("R", -1)):
            f = d["feet"]
            f = f.get(k, f)
            turn = about(Z, f.get("yaw", 0)) @ about(X, f.get("pitch", 0))
            at = np.array([f["at"][0], f["at"][1], self.body.head["foot.L"][2] + f.get("lift", 0)])
            pole = np.array(f.get("knee", [math.sin(math.radians(f.get("yaw", 0))), -1, .4]), float)
            if m < 0:
                turn, at, pole = MIRROR @ turn @ MIRROR, MIRROR @ at, MIRROR @ pole
            out[k] = dict(at=at, foot=turn, pole=pole, toes=f.get("toes", 0))
        return out

    def frame(self, s):
        """(pose, joint report, {group: 4x4}) at progress s."""
        st = self.torso(s)
        d = st["body"]
        h = value(self.data["hands"], s)
        where = self.body.solve(st)[1] if h.get("from", "room") != "room" or not hasattr(self, "shoulder") else None
        if where:
            self.shoulder = where["armL"]["shoulder"]
        origin = {"room": np.zeros(3), "shoulder": self.shoulder, "shoulders": self.shoulder * [0, 1, 1]}[h.get("from", "room")]
        at, along = origin + np.asarray(h["at"], float), unit(h["along"])
        arms, groups = {}, {"room": np.eye(4)}
        for k, M in (("L", np.eye(3)), ("R", MIRROR)):
            arms[k] = dict(at=M @ at, along=M @ along, pole=M @ np.asarray(h["elbow"], float), radius=h.get("radius", .014),
                           cock=h.get("cock", 12), elevate=d.get("elevate", 0), protract=d.get("protract", 0))
            if h["on"] == "bells":
                G = np.eye(4)
                up = M @ np.asarray(h.get("up", [0, 0, 1]), float)
                G[:3, :3], G[:3, 3] = frame(M @ along, up if abs(unit(up) @ (M @ along)) < .95 else Y), M @ at
                groups["bell." + k] = G
        if h["on"] == "bar":
            G = np.eye(4)
            G[:3, 3] = at * [0, 1, 1]
            groups["bar"] = G
        pose, info = self.body.solve(dict(st, arms=arms))
        info["arms"], info["s"] = arms, s
        return pose, info, groups
