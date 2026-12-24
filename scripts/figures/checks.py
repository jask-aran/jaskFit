"""What has to be true of every figure on every frame. Each check returns plain sentences; none means it passed."""

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from body import unit
from kit import depth

SOFT = .025                 # how far flesh may sink into a pad (a 7 cm pad can never measure more than 3.5)
HARD = .006                 # and into anything else
FLESH = .010                # and into other flesh
LIMITS = {"elbow": (0, 152), "roll": (-140, 95), "cock": (-35, 50), "bend": (-36, 36), "raise": (0, 185)}
LEGS = {"knee": (0, 150), "hip": (-1, 140), "ankle": (-55, 62)}
STEP = 26                   # most degrees a joint may turn between frames (1/15 s)
# pairs that never belong inside one another; neighbours on the same limb fold together and are left out
LOADS = ("bar", "bell.L", "bell.R")
PAIRS = [(a + s, b) for s in (".L", ".R") for a in ("hand", "forearm") for b in ("torso", "head", "neck", "thigh.L", "thigh.R", "shin.L", "shin.R")] + \
        [("hand.L", "hand.R"), ("hand.L", "forearm.R"), ("hand.R", "forearm.L"), ("forearm.L", "forearm.R"), ("thigh.L", "thigh.R"), ("shin.L", "shin.R"), ("foot.L", "foot.R"),
         ("upperarm.L", "head"), ("upperarm.R", "head"), ("hand.L", "upperarm.L"), ("hand.R", "upperarm.R")]


def local(P, G):
    return (P - G[:3, 3]) @ G[:3, :3]


def inside(P, tree):
    """Greatest depth of the points in a (nearly closed) piece of skin."""
    worst = 0
    for p in P:
        at, n, _, d = tree.find_nearest(Vector(p), .05)
        if at is not None and d > worst:
            off = Vector(p) - at
            if off.normalized() @ n < -.8:
                worst = d
    return worst


def run(ex, frames, skins, stage):
    """frames: what Exercise.frame gave for each frame, skins the vertices; stage already aimed."""
    body, kit, out = ex.body, ex.kit, {}

    def fail(what, amount, k):
        if what not in out or abs(amount) > abs(out[what][0]):
            out[what] = (amount, k)

    part = body.part
    tris = {p: [tuple(map(int, t)) for t in body.tri if (part[t] == p).all()] for p in set(part)}
    p = body.palm
    planted = ex.data.get("planted", "floor")     # "floor", "fixed" (to whatever carries them) or None
    sole = {s: np.nonzero(part == "foot" + s)[0] for s in (".L", ".R")}
    foot0 = {}
    moving = [q for q in kit.parts if q["group"] in LOADS]
    step = STEP * ex.data.get("quick", 1)
    before = None
    seen = {}
    for k, ((pose, info, groups), v) in enumerate(zip(frames, skins)):
        # 1. contacts
        for s in "LR":
            arm = info["arms"][s]
            R, w = pose["wrist." + s]
            if "hand" in arm:
                slip = info["arm" + s]["miss"]
            else:
                c = body.bar_in_hand(arm["radius"])
                c = c if s == "L" else c * [-1, 1, 1]
                slip = np.linalg.norm(w + R @ (c - body.head["wrist." + s]) - arm["at"])
            if slip > .01:
                fail(f"hand {s} is off its grip (cm)", slip * 100, k)
            if planted:
                w = v[sole["." + s]]
                if planted == "floor":
                    low = w[:, 2].min()
                    if abs(low) > .01:
                        fail(f"foot {s} is off the floor (cm)", low * 100, k)
                carrier = groups.get(ex.carrier(s), np.eye(4))
                w = local(w, carrier)
                toes = w[body.verts[sole["." + s], 1] < -.165]       # the ball and toes: the heel may rise on purpose
                foot0.setdefault(s, toes)
                drift = np.linalg.norm(toes - foot0[s], axis=1).max()
                if drift > .013:
                    fail(f"foot {s} slides (cm)", drift * 100, k)
            if info["leg" + s]["miss"] > .01:
                fail(f"leg {s} cannot reach its foot (cm)", info["leg" + s]["miss"] * 100, k)
        # 2. nothing passes through anything. Repeated frames (the pauses) are measured once.
        if info["s"] not in seen:
            seen[info["s"]] = 1
            for sol in kit.solids:
                if sol["group"] not in groups:
                    raise SystemExit(f"{ex.name}: nothing places the {sol['group']}")
                d = depth(sol, local(v, groups[sol["group"]]))
                if sol["grip"]:
                    d = np.where(np.char.startswith(part, "hand"), d - .01, d)
                i = d.argmax()
                if d[i] > (SOFT + (.01 if sol["kind"] == "rod" else 0) if sol["pad"] else ex.data.get("contact", HARD) if sol["group"] == "bar" else HARD):
                    fail(f"{part[i]} passes through the {sol['group']} {'pad' if sol['pad'] else sol['kind']} (cm)", d[i] * 100, k)
            for q in moving:
                w = q["verts"] @ groups[q["group"]][:3, :3].T + groups[q["group"]][:3, 3]
                for sol in kit.solids:
                    if sol["group"] != q["group"] and q["group"] not in sol["free"]:
                        d = depth(sol, local(w, groups[sol["group"]])).max()
                        if d > .004:
                            fail(f"the {q['group']} passes through the {sol['group']} {'pad' if sol['pad'] else sol['kind']} (cm)", d * 100, k)
                if w[:, 2].min() < -.002:
                    fail(f"the {q['group']} is under the floor (cm)", w[:, 2].min() * 100, k)
            whole = BVHTree.FromPolygons(v.tolist(), body.tri.tolist())
            for i in range(len(ex.data.get("cables", []))):
                G = groups[f"cable{i}"]
                a, d = G[:3, 3], G[:3, 0]
                L = np.linalg.norm(d)
                if L > .2 and whole.ray_cast(Vector(a), Vector(d / L), L - .13)[0] is not None:
                    fail(f"cable {i} runs through the body", 0, k)
            trees = {n: BVHTree.FromPolygons(v.tolist(), t) for n, t in tris.items() if t}
            for a, b in PAIRS:
                if trees[a].overlap(trees[b]):
                    d = max(inside(v[part == a], trees[b]), inside(v[part == b], trees[a]))
                    if d > FLESH:
                        fail(f"{a} passes through {b} (cm)", d * 100, k)
        # 3. joints
        now = {}
        for s in "LR":
            for limb, limits in (("arm", LIMITS), ("leg", LEGS)):
                j = info[limb + s]
                for n, (lo, hi) in limits.items():
                    if n == "cock":
                        lo, hi = ex.data.get("wrists", (lo, hi))
                    if n == "cock" and ("hand" in info["arms"][s]):
                        hi = 95                     # leaning on a flat hand
                    if n == "bend" and "bend" in ex.data:
                        lo, hi = -ex.data["bend"], ex.data["bend"]
                    if n == "bend" and "hand" in info["arms"][s]:
                        lo, hi = -42, 42
                    now[n, s] = j[n]
                    if not lo <= j[n] <= hi:
                        fail(f"{n} {s} bends to an impossible angle (deg)", j[n], k)
                if before is not None:
                    turn = np.degrees(np.arccos(np.clip(j["hinge"] @ before[1][limb + s]["hinge"], -1, 1)))
                    if turn > step:
                        fail(f"{'elbow' if limb == 'arm' else 'knee'} {s} flips (deg in a frame)", turn, k)
        if before is not None:
            for n, x in now.items():
                if abs(x - before[0][n]) > step:
                    fail(f"{n[0]} {n[1]} jumps (deg in a frame)", x - before[0][n], k)
        before = now, info
        # 6. framing
        px = [stage.project(v)] + [stage.project(q["verts"] @ groups[q["group"]][:3, :3].T + groups[q["group"]][:3, 3]) for q in moving]
        px = np.vstack(px)
        for x, lo, hi, what in ((px[:, 0], 76, 564, "leaves the safe width"), (px[:, 1], 4, 476, "leaves the frame")):
            over = max(lo - x.min(), x.max() - hi)
            if over > 1:
                fail(what + " (px)", over, k)
    # 4. the lift's own promises
    start, turn = frames[0], frames[ex.turn]
    for rule, *a in ex.data.get("expect", []):
        msg = RULES[rule](ex, frames, skins, start, turn, *a)
        if msg:
            fail(f"{rule}: {msg}", 0, -1)
    # 5. the loop
    steps = [np.linalg.norm(a - b, axis=1).max() for a, b in zip(skins, skins[1:] + skins[:1])]
    if steps[-1] > max(.003, 1.6 * max(steps[:-1])):
        fail("the loop jumps where it starts again (cm)", steps[-1] * 100, len(skins) - 1)
    return [f"{w}: {x:.1f} at frame {k}" if k >= 0 else w for w, (x, k) in sorted(out.items())]


def _grips(frames, side="L"):
    return np.array([f[1]["arms"][side]["at"] for f in frames])


def _touch(ex, frames, skins, start, turn, group, piece, reach):
    """At the turnaround the load meets the body without pressing in."""
    v = skins[ex.turn][ex.body.part == piece]
    d = max(depth(s, local(v, turn[2][s["group"]])).max() for s in ex.kit.solids if s["group"] == group)
    return None if d > -reach else f"the {group} stops {-d * 100:.1f} cm short of the {piece}"


def _over_shoulders(ex, frames, skins, start, turn, when, tol):
    f = start if when == "start" else turn
    off = f[1]["arms"]["L"]["at"][1] - f[1]["armL"]["shoulder"][1]
    return None if abs(off) < tol else f"the load is {off * 100:.1f} cm from over the shoulders"


def _still(ex, frames, skins, start, turn, joint, tol):
    p = np.array([f[1]["armL"][joint] for f in frames])
    m = np.linalg.norm(p - p[0], axis=1).max()
    return None if m < tol else f"{joint} wanders {m * 100:.1f} cm"


def _fixed_elbow(ex, frames, skins, start, turn, lo, hi, tol):
    e = np.array([f[1]["armL"]["elbow"] for f in frames])
    return None if e.min() > lo and e.max() < hi and np.ptp(e) < tol else f"the elbow goes from {e.min():.0f} to {e.max():.0f} degrees"


def _elbow_range(ex, frames, skins, start, turn, a, b):
    e = np.array([f[1]["armL"]["elbow"] for f in frames])
    return None if e.min() < a and e.max() > b else f"the elbow only goes from {e.min():.0f} to {e.max():.0f} degrees"


def _palms_in(ex, frames, skins, start, turn, tol):
    """Neutral grip: the palms look at each other the whole way."""
    worst = 0
    for pose, *_ in frames:
        n = pose["wrist.L"][0] @ ex.body.palm["n"]
        worst = max(worst, np.degrees(np.arccos(np.clip(unit(n) @ [-1, 0, 0], -1, 1))))
    return None if worst < tol else f"the palm turns {worst:.0f} degrees away from the other"


def _reach_height(ex, frames, skins, start, turn, joint, tol):
    """At the turnaround a joint is level with the shoulder joint."""
    d = turn[1]["armL"][joint][2] - turn[1]["armL"]["shoulder"][2]
    return None if abs(d) < tol else f"the {joint} ends {d * 100:.1f} cm from shoulder height"


def _leg_range(ex, frames, skins, start, turn, joint, a, b, side="R"):
    e = np.array([f[1]["leg" + side][joint] for f in frames])
    return None if e.min() < a and e.max() > b else f"the {joint} only goes from {e.min():.0f} to {e.max():.0f} degrees"


def _over_midfoot(ex, frames, skins, start, turn, tol):
    worst = 0
    foot = skins[0][ex.body.part == "foot.R"][:, 1]
    mid = (foot.min() + foot.max()) / 2
    for f in frames:
        d = f[2]["bar"][1, 3] - mid
        worst = d if abs(d) > abs(worst) else worst
    return None if abs(worst) < tol else f"the bar strays {worst * 100:.1f} cm from over mid-foot"


def _on_rails(ex, frames, skins, start, turn):
    y = np.array([f[2]["bar"][1, 3] for f in frames])
    return None if np.ptp(y) < .003 else f"the bar leaves its rails by {np.ptp(y) * 100:.1f} cm"


def _straight(ex, frames, skins, start, turn, tol, when="all"):
    """Shoulder, hip and ankle in one line."""
    worst = 0
    for f in frames if when == "all" else [start if when == "start" else turn]:
        a = f[1]["armR"]["shoulder"] - f[1]["legR"]["hip_at"]
        b = f[1]["legR"]["ankle_at"] - f[1]["legR"]["hip_at"]
        worst = max(worst, 180 - np.degrees(np.arccos(np.clip(unit(a * [0, 1, 1]) @ unit(b * [0, 1, 1]), -1, 1))))
    return None if worst < tol else f"the body bends {worst:.0f} degrees at the hip"


def _deep(ex, frames, skins, start, turn, tol):
    d = turn[1]["legR"]["hip_at"][2] - turn[1]["legR"]["knee_at"][2]
    return None if d < tol else f"the hips stop {d * 100:.1f} cm above the knees"


def _trunk_still(ex, frames, skins, start, turn, tol):
    up = [f[1]["chest"][:, 2] for f in frames]
    worst = max(np.degrees(np.arccos(np.clip(u @ up[0], -1, 1))) for u in up)
    return None if worst < tol else f"the trunk swings {worst:.0f} degrees"


def _lifts(ex, frames, skins, start, turn, who, dist):
    """The load, or a joint, travels at least this far."""
    get = {"hands": lambda f: f[1]["arms"]["R"]["at"], "shoulder": lambda f: f[1]["armR"]["shoulder"], "hips": lambda f: f[1]["legR"]["hip_at"],
           "ankle": lambda f: f[1]["legR"]["ankle_at"], "knee": lambda f: f[1]["legR"]["knee_at"]}[who]
    p = np.array([get(f) for f in frames])
    m = np.linalg.norm(p - p[0], axis=1).max()
    return None if m > dist else f"the {who} moves only {m * 100:.0f} cm"


def _chin_over(ex, frames, skins, start, turn, z):
    v = skins[ex.turn][ex.body.part == "head"]
    return None if v[:, 2].min() > z - .02 else f"the chin stops {(z - v[:, 2].min()) * 100:.1f} cm under the bar"


RULES = {"leg range": _leg_range, "over midfoot": _over_midfoot, "on rails": _on_rails, "straight": _straight, "deep": _deep, "trunk still": _trunk_still,
         "travels": _lifts, "chin over": _chin_over,
         "touch": _touch, "over shoulders": _over_shoulders, "still": _still, "fixed elbow": _fixed_elbow, "elbow range": _elbow_range, "palms in": _palms_in, "level": _reach_height}
