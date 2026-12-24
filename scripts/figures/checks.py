"""What has to be true of every figure on every frame. Each check returns plain sentences; none means it passed."""

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from body import unit
from kit import depth

SOFT = .025                 # how far flesh may sink into a pad (a 7 cm pad can never measure more than 3.5)
HARD = .006                 # and into anything else
FLESH = .010                # and into other flesh
LIMITS = {"elbow": (0, 150), "roll": (-105, 85), "cock": (-35, 50), "bend": (-32, 32), "raise": (0, 185)}
LEGS = {"knee": (0, 150), "hip": (-1, 135), "ankle": (-40, 60)}
STEP = 26                   # most degrees a joint may turn between frames (1/15 s)
# pairs that never belong inside one another; neighbours on the same limb fold together and are left out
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
    planted = ex.data.get("planted", True)
    sole = {s: np.nonzero(part == "foot" + s)[0] for s in (".L", ".R")}
    foot0 = {s: skins[0][i] for s, i in sole.items()}
    moving = [q for q in kit.parts if q["group"] != "room"]
    before = None
    seen = {}
    for k, ((pose, info, groups), v) in enumerate(zip(frames, skins)):
        # 1. contacts
        for s in "LR":
            arm = info["arms"][s]
            R, w = pose["wrist." + s]
            c = body.bar_in_hand(arm["radius"])
            c = c if s == "L" else c * [-1, 1, 1]
            w0 = body.head["wrist." + s]
            slip = np.linalg.norm(w + R @ (c - w0) - arm["at"])
            if slip > .01:
                fail(f"hand {s} is off its grip (cm)", slip * 100, k)
            if planted:
                low, drift = v[sole["." + s]][:, 2].min(), np.linalg.norm(v[sole["." + s]] - foot0["." + s], axis=1).max()
                if abs(low) > .01:
                    fail(f"foot {s} is off the floor (cm)", low * 100, k)
                if drift > .01:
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
                    d = np.where(np.char.startswith(part, "hand"), d - .004, d)
                i = d.argmax()
                if d[i] > (SOFT if sol["pad"] else HARD):
                    fail(f"{part[i]} passes through the {sol['group']} {'pad' if sol['pad'] else sol['kind']} (cm)", d[i] * 100, k)
            for q in moving:
                w = q["verts"] @ groups[q["group"]][:3, :3].T + groups[q["group"]][:3, 3]
                for sol in kit.solids:
                    if sol["group"] != q["group"]:
                        d = depth(sol, local(w, groups[sol["group"]])).max()
                        if d > .004:
                            fail(f"the {q['group']} passes through the {sol['group']} {'pad' if sol['pad'] else sol['kind']} (cm)", d * 100, k)
                if w[:, 2].min() < -.002:
                    fail(f"the {q['group']} is under the floor (cm)", w[:, 2].min() * 100, k)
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
                    now[n, s] = j[n]
                    if not lo <= j[n] <= hi:
                        fail(f"{n} {s} bends to an impossible angle (deg)", j[n], k)
                if before is not None:
                    turn = np.degrees(np.arccos(np.clip(j["hinge"] @ before[1][limb + s]["hinge"], -1, 1)))
                    if turn > STEP:
                        fail(f"{'elbow' if limb == 'arm' else 'knee'} {s} flips (deg in a frame)", turn, k)
        if before is not None:
            for n, x in now.items():
                if abs(x - before[0][n]) > STEP:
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
    start, turn = frames[0], frames[ex.progress.index(1.0)]
    for rule, *a in ex.data.get("expect", []):
        msg = RULES[rule](ex, frames, skins, start, turn, *a)
        if msg:
            fail(f"{rule}: {msg}", 0, -1)
    # 5. the loop
    steps = [np.linalg.norm(a - b, axis=1).max() for a, b in zip(skins, skins[1:] + skins[:1])]
    if steps[-1] > .003:
        fail("the loop jumps where it starts again (cm)", steps[-1] * 100, len(skins) - 1)
    return [f"{w}: {x:.1f} at frame {k}" if k >= 0 else w for w, (x, k) in sorted(out.items())]


def _grips(frames, side="L"):
    return np.array([f[1]["arms"][side]["at"] for f in frames])


def _touch(ex, frames, skins, start, turn, group, piece, reach):
    """At the turnaround the load meets the body without pressing in."""
    v = skins[ex.progress.index(1.0)][ex.body.part == piece]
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


RULES = {"touch": _touch, "over shoulders": _over_shoulders, "still": _still, "fixed elbow": _fixed_elbow, "elbow range": _elbow_range, "palms in": _palms_in, "level": _reach_height}
