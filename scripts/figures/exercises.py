"""The exercises, as data. motion.py explains the fields; README.md how to add or change one.

Distances are metres, angles degrees; +X the person's left, -Y ahead of them, +Z up. Hands and feet are given for the
left and mirrored to the right. Move(start, turnaround, via) is a value that changes over the rep.
"""

import math

import numpy as np

from body import X, about
from motion import Arc, Keys, Move

PAD = .45                       # height of a bench
IN, OUT, AHEAD, UP = (-1, 0, 0), (1, 0, 0), (0, -1, 0), (0, 0, 1)      # which way the left thumb points along the handle
HANG = .628                     # shoulder to the middle of a grip, arm straight


def turned(tilt, *p):
    """A direction or offset of the upright body, after the body is tipped forward by tilt."""
    return tuple(about(X, tilt) @ np.array(p, float))


def lying(**more):
    """On a flat bench: shoulder blades back and down, seat and upper back on the pad, a natural arch, feet flat."""
    return dict(dict(hips=(0, -.47, PAD + .1), tilt=-90, spine=dict(lumbar=-16, thoracic=-10), neck=dict(flex=5), protract=-14, elevate=-3,
                     rests=[("back", (0, 0, PAD), UP, .014), ("seat", (0, 0, PAD), UP, .018)],
                     feet=dict(at=(.29, -.86), yaw=18, knee=(.35, -1, .9))), **more)


def standing(**more):
    """Tall, feet under the hips, knees soft."""
    return dict(dict(hips=(0, 0, .95), tilt=0, spine=dict(lumbar=-2, thoracic=0), neck=dict(flex=4), protract=-4, elevate=-2,
                     feet=dict(at=(.135, .01), yaw=9)), **more)


def inclined(angle=30, **more):
    """On an incline bench."""
    a = math.radians(angle)
    return dict(dict(hips=(0, -.1, PAD + .12), tilt=angle - 90, spine=dict(lumbar=-10, thoracic=-6), neck=dict(flex=6), protract=-14, elevate=-3,
                     rests=[("back", (0, .02, PAD + .01), (0, -math.sin(a), math.cos(a)), .016), ("seat", (0, 0, PAD), UP, .018)],
                     feet=dict(at=(.27, -.56), yaw=18, knee=(.35, -1, .9))), **more)


def seated(seat=.5, back=88, **more):
    """In a machine: seat on the pad, back against its rest."""
    a = math.radians(back)
    return dict(dict(hips=(0, -.12, seat + .1), tilt=back - 90, spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=4), protract=-6, elevate=-2,
                     rests=[("back", (0, 0, seat + .04), (0, -math.sin(a), math.cos(a)), .012), ("seat", (0, 0, seat), UP, .018)],
                     feet=dict(at=(.19, -.58), yaw=12, knee=(.2, -1, .8))), **more)


def on_stool(seat=.48, tilt=0, hips=0, **more):
    """Sitting free on a flat seat."""
    return dict(dict(hips=(0, hips, seat + .1), tilt=tilt, spine=dict(lumbar=0, thoracic=0), neck=dict(flex=2), protract=-4, elevate=-2,
                     rests=[("seat", (0, 0, seat), UP, .018)], feet=dict(at=(.2, hips - .45), yaw=12, knee=(.2, -1, .8))), **more)


def tucked(back=.42, down=-.43, pitch=72):
    """Knees bent, shins behind, moving with the hips."""
    return {"from": "hips", "at": (.1, back), "lift": down - .074, "pitch": pitch, "knee": (.05, -1, -.6)}


def bar(at, elbow, along=IN, frm="shoulders", **k):
    return dict({"on": "bar", "from": frm, "at": at, "along": along, "elbow": elbow, "radius": .014, "cock": 8}, **k)


def bells(at, elbow, along, frm="shoulder", **k):
    return dict({"on": "bells", "from": frm, "at": at, "along": along, "elbow": elbow, "radius": .016, "cock": 4}, **k)


def grips(at, elbow, along, frm="room", **k):
    return dict({"on": None, "from": frm, "at": at, "along": along, "elbow": elbow, "radius": .016, "cock": 6}, **k)


def holding(y, z, x=.23):
    """Hands on the grips beside a seat."""
    return grips((x, y, z), (.5, 1, .1), AHEAD, radius=.015, cock=0)


TWO_BELLS = [("dumbbell", dict(group="bell.L")), ("dumbbell", dict(group="bell.R"))]
wave = lambda s, a=1.0, phase=0.0: a * math.sin(2 * math.pi * (s + phase))


# ---- lifts whose geometry is easier to work out than to type ----
def plank_line(ankle, slope, length=.878):
    """Hips of a body held straight from the ankles, rising headwards at `slope` degrees; the head points ahead."""
    a = math.radians(slope)
    return (0, ankle[0] - length * math.cos(a), ankle[1] + length * math.sin(a))


ASSIST = (0, -.0, 1.0)
RAIL = np.array([0, -math.sin(math.radians(45)), math.cos(math.radians(45))])       # leg press
HACK = np.array([0, math.sin(math.radians(28)), math.cos(math.radians(28))])


def leg_press():
    hip = np.array([0, 0, .5])
    a = math.radians(40)
    n = np.array([0, -math.sin(a), math.cos(a)])        # out of the back pad
    foot = hip + RAIL * .5
    plate = foot + RAIL * .082
    side = np.array([0, RAIL[2], -RAIL[1]])             # up along the footplate
    d = np.array([0, math.cos(a), math.sin(a)])
    back0 = hip - n * .115
    return dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        groups={"sled": ("slide", Move(RAIL * .355, RAIL * .10))},
        kit=[("slabs", dict(pads=[(back0 + d * .06, back0 + d * .86, .36, .08, n), (hip - n * .115 + np.array([0, -.2, .03]), hip - n * .115 + d * .05, .36, .08, (0, -.2, 1))])),
             ("posts", dict(ends=[((s * .3, hip[1] + .12, .1), tuple(np.array([s * .3, 0, .1]) + RAIL * 1.62)) for s in (1, -1)] +
                                 [((s * .3, .15, .03), (s * .3, -1.15, .03)) for s in (1, -1)] + [((s * .3, -1.1, .03), (s * .3, -1.1, 1.18)) for s in (1, -1)] +
                                 [((-.3, -1.1, .05), (.3, -1.1, .05)), ((-.3, .12, .06), (.3, .12, .06)), ((0, .12, .06), tuple(back0 + d * .45 - n * .1)), ((-.3, -1.1, 1.18), (.3, -1.1, 1.18))])),
             ("slabs", dict(pads=[(plate - side * .2, plate + side * .28, .56, .03, -RAIL)], group="sled", mat="rubber")),
             ("moving", dict(group="sled", ends=[((s * .24, *(plate + RAIL * .05)[1:]), (s * .24, *(plate + RAIL * .05 - side * .36)[1:])) for s in (1, -1)])),
             ("sled_plates", dict(at=tuple(plate + RAIL * .12 - side * .05), x=.31)),
             ("side_grips", dict(y=.02, z=.4, x=.3))],
        body=dict(hips=tuple(hip), tilt=-50, spine=dict(lumbar=0, thoracic=4), neck=dict(flex=16), protract=-4,
                  rests=[("back", tuple(back0), tuple(n), .012)],
                  feet={"from": "sled", "at": (.16, foot[1]), "lift": foot[2] - .074, "pitch": -135, "yaw": 8, "knee": (.25, .6, .8)}),
        hands=holding(.02, .4, .3), planted="fixed",
        expect=[("leg range", "knee", 30, 85), ("trunk still", 2)])


def bike(s):
    """Where the left pedal is at phase s: forward over the top."""
    a = 2 * math.pi * s
    return np.array([0, -.12 - .17 * math.sin(a), .36 + .17 * math.cos(a)])


def pedal_foot(s):
    y, z = bike(s)[1:]
    return dict(at=(.15, y + .128), lift=float(z) + .002 + .09 * math.sin(math.radians(12)) * 1.0, pitch=10 + 8 * math.sin(2 * math.pi * s - .6), yaw=2, knee=(.05, -1, .5))


def stride(s, step, lift, stance=.6, lean=0.0):
    """Ankle of one foot through a gait cycle that begins as it lands: back along the floor, then through the air."""
    s %= 1
    if s < stance:
        t = s / stance
        y, up = -step + 2 * step * t, 0
        pitch = max(0, (t - .62) / .38) ** 1.4 * 46 - max(0, 1 - t / .14) * 14
    else:
        t = (s - stance) / (1 - stance)
        e = t * t * (3 - 2 * t)
        y, up = step - 2 * step * e, lift * math.sin(math.pi * t) ** 1.2 * (1.25 - .5 * t)
        pitch = 46 * (1 - t) ** 1.3 - 14 * t ** 3
    return y, up, pitch


def gait_foot(s, step, lift, stance, floor=0.0, x=.1, shift=0.0, foot=.14):
    y, up, pitch = stride(s, step, lift, stance)
    p = math.radians(pitch)
    # turned about the ball going up on the toes, about the heel when landing
    rise = foot * math.sin(p) if p > 0 else .055 * math.sin(-p)
    return dict(at=(x, y + shift - (foot * (1 - math.cos(p)) if p > 0 else 0)), lift=floor + up + rise, pitch=pitch, yaw=5, toes=min(max(pitch, 0), 40) if up < .01 else 0, knee=(.08, -1, .3))


def lunge(s):
    """One step with each leg: 0 standing, 1/4 down with the left in front, 1/2 standing, 3/4 down with the right."""
    half = (s % .5) * 2
    down = math.sin(math.pi * half) ** 2
    go = lambda t: t * t * (3 - 2 * t)
    front = -.44 * (go(min(1, half / .4)) if half < .5 else go(min(1, (1 - half) / .5)))
    rear = .42 * (go(min(1, half / .5)) if half < .5 else go(min(1, (1 - half) / .4)))
    air_f = .1 * math.sin(math.pi * min(1, half / .4)) if half < .4 else 0
    air_r = .1 * math.sin(math.pi * min(1, (1 - half) / .4)) if half > .6 else 0
    lead = dict(at=(.12, front), lift=air_f, yaw=4, knee=(.06, -1, .2))
    p = 58 * min(1, rear / .3)
    trail = dict(ball=(.12, rear - .14, air_r), pitch=p, yaw=2, knee=(.05, -1, -.3))
    left_leads = s % 1 < .5
    return dict(hips=(0, 0, .945 - .405 * down), tilt=3 + 5 * down, spine=dict(lumbar=-2), neck=dict(flex=0), protract=-4, elevate=-2,
                feet={"L": lead if left_leads else trail, "R": trail if left_leads else lead})


def run(s):
    left, right = gait_foot(s, .27, .2, .4, .16, .08, -.02), gait_foot(s + .5, .27, .2, .4, .16, .08, -.02)
    for f, q in ((left, s), (right, s + .5)):
        q %= 1
        if q > .4:                      # heel comes up behind as the thigh swings through
            t = (q - .4) / .6
            f["lift"] += .2 * math.sin(math.pi * t) ** 2 * (1 - t) * 1.6
            f["pitch"] += 45 * math.sin(math.pi * t) * (1 - t)
    return dict(hips=(0, 0, 1.055 + .022 * math.cos(4 * math.pi * (s - .42))), tilt=9, yaw=wave(s, 5, .2), spine=dict(lumbar=0, twist=-wave(s, 12, .2)), neck=dict(flex=-4, twist=wave(s, 6, .2)),
                protract=0, elevate=0, feet={"L": left, "R": right})


def running_arm(s, phase):
    w = math.sin(2 * math.pi * (s + phase))
    return (.0 - .05 * w, -.13 - .2 * w, -.25 + .12 * w)


def row_stroke(s):
    """The rowing stroke: 0 at the catch. Legs drive, then the back swings, then the arms pull; and the reverse."""
    def ramp(a, b):
        t = min(1, max(0, (s - a) / (b - a)))
        return t * t * (3 - 2 * t)
    return ramp(0, .26) - ramp(.62, .98), ramp(.12, .34) - ramp(.5, .72), ramp(.22, .42) - ramp(.46, .62)


ROW_TILT = lambda s: 26 - 44 * row_stroke(s)[1]
ROW_HIP = lambda s: (0, -.24 + .5 * row_stroke(s)[0], .475)


def row_hands(s):
    legs, back, arms = row_stroke(s)
    t = math.radians(ROW_TILT(s))
    sh = np.array(ROW_HIP(s)) + [0, -.46 * math.sin(t), .45 * math.cos(t)]
    reach = np.array([.2, sh[1] - .575, .72 - .03 * legs])
    ribs = np.array([.2, sh[1] - .13, .75])
    return reach + (ribs - reach) * arms


def twist_hands(s):
    a = math.radians(wave(s, 52))
    return (.0, .0, .0), a


EXERCISES = {
    # ---- pressing on a bench ----
    "Bench press, barbell": dict(
        view="front34", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower",
        kit=[("flat_bench", {}), ("press_rack", dict(y=.17)), ("barbell", dict(plates=((.19, .045),)))],
        body=lying(),
        # thumbs in, palms to the feet; from over the shoulders down and forward to mid-chest
        hands=bar(Move((.39, .0, .6), (.39, -.125, .194), via=(.39, -.09, .4)), Move((.75, -.55, -.5), (.62, -.42, -1)), cock=14),
        expect=[("touch", "bar", "torso", .015), ("over shoulders", "start", .05), ("elbow range", 25, 85)]),
    "Bench press, dumbbell": dict(
        view="front34", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower",
        kit=[("flat_bench", {}), *TWO_BELLS], body=lying(),
        hands=bells(Move((-.04, .0, .61), (.2, -.09, .15), via=(.13, -.07, .41)), Move((.75, -.5, -.5), (.7, -.4, -1)), IN, cock=12),
        expect=[("over shoulders", "start", .05), ("elbow range", 25, 95)]),
    "Incline bench press, barbell": dict(
        view="front34", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower",
        kit=[("angled_bench", dict(angle=30)), ("press_rack", dict(y=.62, hook=1.25, tall=1.4)), ("barbell", dict(plates=((.19, .045),)))],
        body=inclined(),
        hands=bar(Move((.39, .0, .6), (.39, -.165, .15), via=(.39, -.11, .38)), Move((.75, -.4, -.6), (.6, .1, -1)), cock=14),
        expect=[("touch", "bar", "torso", .02), ("over shoulders", "start", .05), ("elbow range", 25, 85)]),
    "Incline bench press, dumbbell": dict(
        view="front34", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower",
        kit=[("angled_bench", dict(angle=30)), *TWO_BELLS], body=inclined(),
        hands=bells(Move((-.04, .0, .61), (.2, -.12, .12), via=(.13, -.08, .4)), Move((.75, -.4, -.5), (.65, .1, -1)), IN, cock=12),
        expect=[("over shoulders", "start", .05), ("elbow range", 25, 95)]),
    "Incline bench press, Smith": dict(
        view="side", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower",
        kit=[("angled_bench", dict(angle=30)), ("smith", dict(y=.12)), ("smith_bar", {})], body=inclined(),
        hands=bar(Move((.38, .12, 1.39), (.38, .12, .945)), Move((.75, -.2, -.6), (.6, .15, -1)), frm="room", cock=14),
        expect=[("touch", "bar", "torso", .025), ("on rails",), ("elbow range", 30, 85)]),
    "Decline bench press, barbell": dict(
        view="side", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower",
        kit=[("decline_bench", {}), ("press_rack", dict(y=.62, hook=.86, tall=1.0)), ("barbell", dict(plates=((.17, .045),)))],
        body=lying(tilt=-107, hips=(0, .0, .78), spine=dict(lumbar=-12, thoracic=-8), neck=dict(flex=4),
                   rests=[("back", (0, 0, .66), (0, math.sin(math.radians(17)), math.cos(math.radians(17))), .014), ("seat", (0, 0, .66), (0, math.sin(math.radians(17)), math.cos(math.radians(17))), .018)],
                   feet=dict(at=(.12, -.545), lift=.3, pitch=38, yaw=4, knee=(.1, -1, .9))),
        hands=bar(Move((.39, .0, .6), (.39, -.1, .2), via=(.39, -.075, .4)), Move((.75, -.55, -.5), (.62, -.42, -1)), cock=14), planted="fixed",
        expect=[("touch", "bar", "torso", .02), ("over shoulders", "start", .05), ("elbow range", 25, 85)]),
    "Close-grip bench press": dict(
        view="front34", muscles=["triceps"], secondary=["pectorals", "delts"], first="lower",
        kit=[("flat_bench", {}), ("press_rack", dict(y=.17)), ("barbell", dict(plates=((.19, .045),)))], body=lying(),
        hands=bar(Move((.2, .0, .615), (.2, -.15, .194), via=(.2, -.11, .41)), Move((.45, -1, -.5), (.25, -.8, -1)), cock=14),
        expect=[("touch", "bar", "torso", .015), ("over shoulders", "start", .05), ("elbow range", 25, 85)]),
    "Skull crusher, EZ bar": dict(
        view="side", muscles=["triceps"], secondary=[], first="lower",
        kit=[("flat_bench", {}), ("ez_bar", {})], body=lying(),
        hands=bar(Move((.14, .06, .605), (.14, .245, .265), via=(.14, .27, .47)), (.02, .035, .26), radius=.013, cock=6),
        expect=[("still", "elbow_at", .05), ("elbow range", 30, 85)]),
    "Chest fly, dumbbell": dict(
        view="front34", muscles=["pectorals"], secondary=[], first="lower",
        kit=[("flat_bench", {}), *TWO_BELLS], body=lying(),
        # one wide arc about the shoulder; the elbow keeps the soft bend it starts with
        hands=bells(Arc((0, -.03, 0), UP, OUT, .605, -7, 90), Move((1, -.25, -.1), (0, -.25, -1)), (0, 1, 0), cock=8),
        expect=[("fixed elbow", 15, 45, 6), ("level", "elbow_at", .09)]),
    "Pullover, dumbbell": dict(
        view="side", muscles=["lats"], secondary=[], first="lower",
        kit=[("flat_bench", dict(head=.12)), ("upright_bell", {})], body=lying(),
        # palms against the upper head of one bell, arms long, from over the chest to behind the head
        hands={"on": "bar", "free": True, "from": "shoulders", "at": Arc((.098, 0, .0), UP, (0, 1, 0), .485, -6, 74), "turn": Move(0, -80),
               "fingers": Arc((0, 0, 0), UP, (0, 1, 0), 1, -6, 74), "palm": IN, "elbow": Move((1, -.4, 0), (1, 0, .4)), "close": .25, "lead": .1},
        expect=[("fixed elbow", 8, 60, 12)]),
    # ---- chest and shoulder machines, cables ----
    "Chest press, machine": dict(
        view="front34", muscles=["pectorals"], secondary=["delts", "triceps"], first="lift",
        groups={"arm": ("turn", (0, -.1, 1.75), X, Move(0, -27))},
        kit=[("seat", dict(z=.5, back=86)), ("weights", dict(y=.62, tall=1.78)), ("posts", dict(ends=[((s * .43, .62, .03), (s * .43, .62, 1.75)) for s in (1, -1)] + [((s * .43, .62, 1.75), (s * .43, -.1, 1.75)) for s in (1, -1)] + [((-.43, .62, 1.75), (.43, .62, 1.75)), ((-.43, .62, .05), (.43, .62, .05))])),
             ("lever", dict(group="arm", pivot=(0, -.1, 1.75), hand=(0, -.27, .97), grip=(.2, .38)))],
        body=seated(back=86),
        hands=grips((.29, -.27, .97), Move((1, .7, -.75), (1, .3, -.7)), IN, "arm", cock=10),
        expect=[("elbow range", 40, 90), ("trunk still", 2)]),
    "Pec deck": dict(
        view="front", muscles=["pectorals"], secondary=[], first="lift",
        groups={"arm.*": ("turn", (.2, -.1, 0), UP, Move(4, -103))},
        kit=[("seat", dict(z=.5, back=88)), ("weights", dict(y=.55, tall=1.6)), ("posts", dict(ends=[((s * .2, .55, 1.6), (s * .2, -.1, 1.6)) for s in (1, -1)])), ("fly_arms", dict(pivot=(.2, -.1, 0), reach=.56, hand_z=1.04, high=1.53))],
        body=seated(),
        hands=grips((.76, -.1, 1.04), Move((.6, 1, -.35), (1, .0, -.35)), UP, "arm.*", radius=.017, cock=6),
        expect=[("fixed elbow", 8, 50, 14), ("trunk still", 2)]),
    "Cable crossover": dict(
        view="front", muscles=["pectorals"], secondary=[], first="lift",
        kit=[("tower", dict(x=1.2, y=.1, yaw=-90, pulley=1.98)), ("tower", dict(x=-1.2, y=.1, yaw=90, pulley=1.98)), ("d_handles", {})],
        groups={"knot.L": ("toward", ["bell.L"], (1.0, .1, 1.98), .12), "knot.R": ("toward", ["bell.R"], (-1.0, .1, 1.98), .12)},
        cables=[(("room", (1.0, .1, 1.98)), ("knot.L", (0, 0, 0)), .004), (("room", (-1.0, .1, 1.98)), ("knot.R", (0, 0, 0)), .004),
                *[((f"knot.{k}", (0, 0, 0)), (f"bell.{k}", (x, 0, 0)), .004) for k in "LR" for x in (.055, -.055)]],
        body=standing(tilt=13, hips=(0, .09, .935), feet={"L": dict(at=(.12, -.14), yaw=6), "R": dict(at=(.12, .2), yaw=8, pitch=0)}, neck=dict(flex=0)),
        hands=bells(Move((.56, -.13, .1), (-.135, -.36, -.42), via=(.42, -.33, -.24)), Move((.5, 1, -.1), (1, .5, .2)), Move((0, -1, .3), (0, -1, .35)), radius=.015),
        expect=[("fixed elbow", 8, 50, 22), ("trunk still", 2)]),
    "Shoulder press, machine": dict(
        view="front34", muscles=["delts"], secondary=["triceps"], first="lift",
        groups={"arm": ("turn", (0, .52, 1.2), X, Move(12, -34))},
        kit=[("seat", dict(z=.5, back=86, height=.62)), ("weights", dict(y=.72, tall=1.5)), ("posts", dict(ends=[((s * .44, .52, .03), (s * .44, .52, 1.26)) for s in (1, -1)] + [((-.44, .52, .05), (.44, .52, .05)), ((-.44, .56, 1.0), (.44, .56, 1.0))])),
             ("lever", dict(group="arm", pivot=(0, .52, 1.2), hand=(0, -.16, 1.27), x=.42, grip=(.24, .42)))],
        body=seated(back=86, protract=0),
        hands=grips((.33, -.16, 1.27), Move((1, -.35, -1), (1, -.3, -.5)), IN, "arm", cock=10),
        expect=[("elbow range", 45, 100), ("trunk still", 2)]),
    "Overhead press, barbell": dict(
        view="front34", muscles=["delts"], secondary=["triceps"], first="lift",
        kit=[("barbell", dict(plates=((.17, .045),)))],
        # the head tucks back to let the bar by, then comes through under it
        body=standing(hips=Move((0, -.03, .948), (0, 0, .95)), tilt=Move(-7, 0), neck=Move(0, 0) and dict(flex=Move(-10, 8)), elevate=0, protract=0, feet=dict(at=(.16, .01), yaw=10)),
        hands=bar(Move((.29, -.158, .09), (.29, .0, .6), via=(.29, -.15, .38)), Move((.5, -.35, -1), (1, -.3, -.6)), cock=14),
        expect=[("over shoulders", "turn", .05), ("elbow range", 35, 110)]),
    "Shoulder press, dumbbell": dict(
        view="front", muscles=["delts"], secondary=["triceps"], first="lift",
        kit=[("seat", dict(z=PAD, back=82, post=True)), *TWO_BELLS], body=seated(seat=PAD, back=82, protract=0),
        hands=bells(Move((.26, -.05, .17), (-.03, -.02, .605), via=(.2, -.05, .43)), Move((1, -.25, -1), (1, -.2, -.4)), IN, cock=8),
        expect=[("elbow range", 40, 95), ("trunk still", 2)]),
    "Lateral raise, dumbbell": dict(
        view="front", muscles=["delts"], secondary=[], first="lift", kit=TWO_BELLS, body=standing(),
        hands=bells(Arc((0, -.02, 0), (0, 0, -1), OUT, .61, 9, 91), Move((.2, 1, -.2), (.1, 1, -.35)), Move((0, -1, 0), (0, -1, 0)), cock=0),
        expect=[("fixed elbow", 8, 45, 10), ("level", "elbow_at", .05), ("trunk still", 2)]),
    "Lateral raise, cable": dict(
        view="front", muscles=["delts"], secondary=[], first="lift",
        kit=[("tower", dict(x=1.0, y=-.12, yaw=-90, pulley=.22)), ("d_handles", dict(sides="R"))],
        groups={"knot": ("toward", ["bell.R"], (.8, -.12, .22), .12)},
        cables=[(("room", (.8, -.12, .22)), ("knot", (0, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.R", (.055, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.R", (-.055, 0, 0)), .004)],
        # the cable crosses in front of the body from the far side; the other hand rests on the hip
        body=standing(),
        hands={"on": None, "from": "room", "at": (.235, -.035, 1.0), "fingers": (-.55, -.7, -.45), "palm": (-.8, .45, .1), "elbow": (1, .5, .1), "close": .35,
               "R": {"on": "bells", "from": "shoulder", "fingers": None, "palm": None, "at": Arc((0, -.09, 0), (-.27, -.35, -1), OUT, .6, 6, 88), "along": (0, -1, 0), "elbow": Move((.3, 1, -.2), (.1, 1, -.35)), "radius": .015, "cock": 0, "close": 1.0}},
        expect=[("trunk still", 2), ("travels", "hands", .6)]),
    "Reverse fly, dumbbell": dict(
        view="front34", muscles=["delts"], secondary=["upper back"], first="lift", kit=TWO_BELLS,
        body=standing(hips=(0, .2, .87), tilt=68, spine=dict(lumbar=-4, thoracic=-2), neck=dict(flex=-18), protract=Move(4, -14), feet=dict(at=(.15, .02), yaw=8)),
        hands=bells(Arc((0, -.03, 0), (0, 0, -1), OUT, .6, 0, 86), Move((1, .35, .2), (.0, .4, 1)), (0, -1, 0), cock=0),
        expect=[("fixed elbow", 8, 50, 12), ("trunk still", 2), ("level", "elbow_at", .07)]),
    "Face pull, cable": dict(
        view="side", muscles=["delts"], secondary=["upper back"], first="lift",
        kit=[("tower", dict(y=-1.25, yaw=180, pulley=1.62)), ("rope_ends", {})],
        groups={"knot": ("toward", ["bell.L", "bell.R"], (0, -1.05, 1.62), .17)},
        cables=[(("room", (0, -1.05, 1.62)), ("knot", (0, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.L", (.02, 0, 0)), .011), (("knot", (0, 0, 0)), ("bell.R", (.02, 0, 0)), .011)],
        body=standing(hips=(0, .1, .945), tilt=-3, protract=Move(10, -14), feet={"L": dict(at=(.13, -.07), yaw=6), "R": dict(at=(.13, .16), yaw=10)}),
        # hands finish beside the ears, elbows high and wide
        hands=bells(Move((.05, -.6, 1.6), (.23, -.09, 1.65), via=(.15, -.36, 1.62)), Move((1, .0, -.35), (1, .35, -.3)), Move((-.35, .8, .3), (-.75, .15, .55)), frm="room", radius=.013, cock=0),
        expect=[("elbow range", 45, 100), ("trunk still", 2)]),
    "Upright row, cable": dict(
        view="front", muscles=["delts"], secondary=["traps"], first="lift",
        kit=[("tower", dict(y=-.75, yaw=180, pulley=.2, tall=.95)), ("cable_bar", dict(half=.24))],
        cables=[(("room", (0, -.55, .2)), ("bar", (0, 0, 0)), .004)],
        body=standing(elevate=Move(-2, 14)),
        hands=bar(Move((.15, -.19, .82), (.15, -.2, 1.33)), Move((1, .15, .3), (1, .05, .55)), frm="room", cock=-4),
        expect=[("level", "elbow_at", .09), ("elbow range", 40, 100), ("trunk still", 2)]),
    "Shrug, dumbbell": dict(
        view="front", muscles=["traps"], secondary=[], first="lift", kit=TWO_BELLS,
        body=standing(elevate=Move(-6, 30), protract=0, neck=dict(flex=2)),
        hands=bells((.045, -.03, -.622), (.4, 1, 0), AHEAD, cock=0),
        expect=[("travels", "shoulder", .075), ("elbow range", 25, 5), ("trunk still", 2)]),
    # ---- body weight ----
    "Push-up": dict(
        view="side", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower", kit=[],
        body=dict(hips=Move(plank_line((.72, .15), 18.0), plank_line((.72, .15), 3.6)), tilt=Move(72, 86.4), spine=dict(lumbar=0, thoracic=0), neck=dict(flex=-14), protract=Move(8, -12),
                  feet=dict(ball=(.09, .70, 0), pitch=Move(72, 86), toes=57, knee=(0, -.2, -1))),
        hands={"on": None, "from": "room", "at": (.27, -.50, .045), "fingers": (-.08, -1, 0), "palm": (0, 0, -1), "elbow": Move((.6, 1, .1), (.75, 1, .5)), "close": 0},
        expect=[("straight", 6), ("elbow range", 30, 85)]),
    "Plank (seconds as reps)": dict(
        view="side", muscles=["abs"], secondary=[], cycle=4, kit=[],
        body=dict(hips=lambda s: (0, plank_line((.72, .15), 7.0)[1], plank_line((.72, .15), 7.0)[2] + wave(s, .004)), tilt=83, spine=lambda s: dict(lumbar=0, thoracic=wave(s, 1.5)), neck=dict(flex=-12), protract=6,
                  feet=dict(ball=(.09, .70, 0), pitch=83, toes=57, knee=(0, -.2, -1))),
        # forearms flat, elbows under the shoulders
        hands={"on": None, "from": "room", "at": (.15, -.80, .055), "fingers": (-.12, -1, 0), "palm": (-1, 0, -.12), "elbow": (.3, .4, -1), "close": .8},
        expect=[("straight", 6)]),
    "Dip": dict(
        view="side", muscles=["pectorals"], secondary=["triceps", "delts"], first="lower", kit=[("dip_bars", dict(z=1.12))],
        body=dict(hips=Move((0, .09, 1.285), (0, .17, 1.03)), tilt=Move(9, 27), spine=dict(lumbar=2, thoracic=4), neck=dict(flex=-8), elevate=Move(-8, 6), protract=4, feet=tucked()),
        hands=grips((.27, 0, 1.12), Move((.35, 1, .1), (.3, 1, .35)), AHEAD, radius=.019, cock=10), planted=None,
        expect=[("elbow range", 20, 85), ("travels", "shoulder", .22)]),
    "Dip, assisted": dict(
        view="side", muscles=["pectorals"], secondary=["triceps", "delts"], first="lower",
        groups={"pad": ("slide", Move((0, 0, 0), (0, 0, -.255)))},
        kit=[("dip_bars", dict(z=1.12, front=-.3)), ("tower", dict(y=-.62, yaw=180, pulley=1.9, tall=2.0, arm=.12)), ("knee_pad", dict(y=.16, z=.80, size=(.4, .36)))],
        body=dict(hips=Move((0, .09, 1.285), (0, .17, 1.03)), tilt=Move(9, 27), spine=dict(lumbar=2, thoracic=4), neck=dict(flex=-8), elevate=Move(-8, 6), protract=4, feet=tucked(.44, -.37, 80)),
        hands=grips((.27, 0, 1.12), Move((.35, 1, .1), (.3, 1, .35)), AHEAD, radius=.019, cock=10), planted=None,
        expect=[("elbow range", 20, 85), ("travels", "shoulder", .22)]),
    "Pull-up": dict(
        view="rear34", muscles=["lats"], secondary=["upper back", "biceps"], first="lift", kit=[("pullup_rig", dict(z=2.1))],
        body=dict(hips=(0, 0, 1), shoulders=Move((.04, 1.5), (.155, 1.955)), tilt=Move(-2, -14), spine=dict(lumbar=-6, thoracic=-4), neck=dict(flex=-4), elevate=Move(14, -6), protract=Move(4, -12), feet=tucked(.3, -.66, 60)),
        hands=grips((.35, 0, 2.1), Move((1, .1, -.5), (1, .15, -1)), IN, radius=.016, cock=0), planted=None,
        expect=[("chin over", 2.1), ("elbow range", 25, 110)]),
    "Pull-up, assisted": dict(
        view="rear34", muscles=["lats"], secondary=["upper back", "biceps"], first="lift",
        groups={"pad": ("slide", Move((0, 0, 0), (0, .1, .45)))},
        kit=[("pullup_rig", dict(z=2.1)), ("tower", dict(y=-.6, yaw=180, pulley=1.9, tall=2.02, arm=.12)), ("knee_pad", dict(y=.16, z=.545, size=(.4, .36)))],
        body=dict(hips=(0, 0, 1), shoulders=Move((.04, 1.5), (.155, 1.955)), tilt=Move(-2, -10), spine=dict(lumbar=-6, thoracic=-4), neck=dict(flex=-4), elevate=Move(14, -6), protract=Move(4, -12), feet=tucked(.44, -.37, 80)),
        hands=grips((.35, 0, 2.1), Move((1, .1, -.5), (1, .15, -1)), IN, radius=.016, cock=0), planted=None,
        expect=[("chin over", 2.1), ("elbow range", 25, 110)]),
    "Pull-up, weighted": dict(
        view="rear34", muscles=["lats"], secondary=["upper back", "biceps"], first="lift",
        groups={"belt": ("on", "root", (0, -.15, .99))}, kit=[("pullup_rig", dict(z=2.1)), ("belt_plate", {})],
        body=dict(hips=(0, 0, 1), shoulders=Move((.04, 1.5), (.155, 1.955)), tilt=Move(-2, -14), spine=dict(lumbar=-6, thoracic=-4), neck=dict(flex=-4), elevate=Move(14, -6), protract=Move(4, -12), feet=tucked(.3, -.66, 60)),
        hands=grips((.35, 0, 2.1), Move((1, .1, -.5), (1, .15, -1)), IN, radius=.016, cock=0), planted=None,
        expect=[("chin over", 2.1), ("elbow range", 25, 110)]),
    "Chin-up": dict(
        view="front34", muscles=["lats"], secondary=["biceps"], first="lift", kit=[("pullup_rig", dict(z=2.1))],
        body=dict(hips=(0, 0, 1), shoulders=Move((.04, 1.485), (.185, 1.955)), tilt=Move(-2, -14), spine=dict(lumbar=-6, thoracic=-4), neck=dict(flex=-4), elevate=Move(14, -6), protract=Move(4, -10), feet=tucked(.3, -.66, 60)),
        hands=grips((.2, 0, 2.1), Move((.3, -1, -.4), (.35, -1, -1)), OUT, radius=.016, cock=0), planted=None,
        expect=[("chin over", 2.1), ("elbow range", 25, 110)]),
    "Hanging leg raise": dict(
        view="side", muscles=["abs"], secondary=[], first="lift", kit=[("pullup_rig", dict(z=2.1))],
        body=dict(hips=(0, 0, 1), shoulders=Move((.02, 1.49), (.06, 1.49)), tilt=Move(0, -16), spine=dict(lumbar=Move(-4, 22), thoracic=Move(-2, 6)), neck=dict(flex=Move(0, 10)), elevate=14, protract=0,
                  feet={"from": "hips", "at": Move((.08, -.04), (.08, -.86), via=(.08, -.61)), "lift": Move(-.884 - .074, .1 - .074, via=-.62 - .074), "pitch": Move(35, -65), "knee": Move((0, -1, .2), (0, 0, 1))}),
        hands=grips((.27, 0, 2.1), (1, .3, -.5), IN, radius=.016, cock=0), planted=None,
        expect=[("leg range", "hip", 15, 80), ("travels", "ankle", .8)]),
    "Ab wheel rollout": dict(
        view="side", muscles=["abs"], secondary=[], first="lower", kit=[("wheel", {})],
        body=dict(hips=Move((0, .12, .49), (0, -.36, .285), via=(0, -.13, .43)), tilt=Move(66, 81), spine=dict(lumbar=Move(16, -2), thoracic=Move(14, 0)), neck=dict(flex=Move(4, -10)), protract=Move(6, 0), elevate=Move(0, 6),
                  feet=dict(at=(.1, .56), lift=.0, pitch=82, knee=(0, -.3, -1))),
        hands=bar(Move((.115, -.42, .095), (.115, -1.31, .095)), Move((.7, .4, .4), (.8, 0, .6)), frm="room", cock=-4), planted="fixed",
        expect=[("travels", "hands", .7), ("travels", "hips", .4)]),
    "Russian twist": dict(
        view="front34", muscles=["abs"], secondary=[], cycle=3, telling=1, kit=[("upright_bell", dict(r=.062, head=.055, grip=.045))],
        groups={"chest": ("on", "spine01", (0, 0, 1.42), True)},
        # leaning back, feet off the floor, hips still while shoulders and bell go from side to side
        body=lambda s: dict(hips=(0, .1, .11), tilt=-38, spine=dict(lumbar=16, thoracic=12, twist=wave(s, 48)), neck=dict(flex=8, twist=-wave(s, 26)), protract=8, elevate=0,
                            rests=[("seat", (0, 0, 0), UP, .012)], feet=dict(at=(.08, -.66), lift=.16, pitch=-12, yaw=4, knee=(.12, -.3, 1))),
        hands={"on": "bar", "free": True, "from": "chest", "at": lambda s: (.085, -.36, -.27), "fingers": (-.1, -.55, .8), "palm": IN, "elbow": lambda s: (1, .5 - .0 * s, -.9), "close": .25, "lead": .1},
        planted="fixed", expect=[]),
    # ---- deadlifts and rows ----
    "Deadlift, barbell": dict(
        view="side", muscles=["glutes"], secondary=["hamstrings", "spine"], first="lift", kit=[("barbell", dict(plates=((.225, .05), (.225, .05))))],
        body=dict(hips=(0, .2, .6), shoulders=Move((-.205, .862), (-.045, 1.435), via=(-.215, 1.16)), tilt=Move(57, 0, via=43), spine=dict(lumbar=Move(-2, -4), thoracic=Move(2, -2)), neck=dict(flex=Move(-22, 2)), protract=Move(6, -4), elevate=-2,
                  feet=dict(at=(.115, .015), yaw=10)),
        hands=bar(Move((.25, -.135, .226), (.25, -.155, .835), via=(.25, -.14, .54)), (.7, 1, 0), frm="room", cock=0),
        expect=[("over midfoot", .09), ("elbow range", 25, 0), ("leg range", "knee", 20, 80)]),
    "Romanian deadlift, barbell": dict(
        view="side", muscles=["hamstrings"], secondary=["glutes", "spine"], first="lower", kit=[("barbell", dict(plates=((.19, .045),)))],
        body=dict(hips=(0, .2, .9), shoulders=Move((-.045, 1.435), (-.225, 1.055), via=(-.165, 1.31)), tilt=Move(0, 72, via=34), spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=Move(2, -24)), protract=Move(-4, 5), elevate=-2,
                  feet=dict(at=(.115, .015), yaw=8)),
        hands=bar(Move((.25, -.155, .835), (.25, -.165, .425), via=(.25, -.165, .69)), (.7, 1, 0), frm="room", cock=0),
        expect=[("over midfoot", .11), ("elbow range", 25, 0), ("leg range", "hip", 15, 70)]),
    "Romanian deadlift, dumbbell": dict(
        view="side", muscles=["hamstrings"], secondary=["glutes", "spine"], first="lower", kit=TWO_BELLS,
        body=dict(hips=(0, .2, .9), shoulders=Move((-.045, 1.435), (-.225, 1.04), via=(-.165, 1.31)), tilt=Move(0, 74, via=34), spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=Move(2, -24)), protract=Move(-4, 5), elevate=-2,
                  feet=dict(at=(.115, .015), yaw=8)),
        hands=bells(Move((.17, -.2, .825), (.17, -.215, .42), via=(.17, -.215, .69)), (.7, 1, 0), IN, frm="room", cock=0),
        expect=[("elbow range", 25, 0), ("leg range", "hip", 15, 70)]),
    "Bent-over row, barbell": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], first="lift", kit=[("barbell", dict(plates=((.19, .045),)))],
        body=standing(hips=(0, .17, .86), tilt=48, spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-16), protract=Move(8, -14), feet=dict(at=(.135, .01), yaw=9)),
        hands=bar(Move((.3, .02, -.615), (.3, .095, -.31), via=(.3, .035, -.46)), Move((.6, 1, .3), (.45, 1, .6)), cock=0),
        expect=[("touch", "bar", "torso", .035), ("trunk still", 2), ("elbow range", 30, 85), ("over midfoot", .12)]),
    "One-arm row, dumbbell": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], first="lift",
        kit=[("flat_bench", dict(place=dict(x=.17, y=.18), head=.42, foot=-.72, width=.27)), ("dumbbell", dict(group="bell.R"))],
        # left knee and hand on the bench, the right arm rows
        body=dict(hips=(0, .24, .905), tilt=76, spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-18), elevate=0, protract=0,
                  feet={"L": dict(at=(.15, .55), lift=.455, pitch=84, knee=(0, -.6, -1)), "R": dict(at=(.19, .42), yaw=12)}),
        hands={"on": None, "from": "room", "at": (.17, -.29, .492), "fingers": (0, -1, 0), "palm": (0, 0, -1), "elbow": (.8, 1, 0), "close": 0,
               "R": {"on": "bells", "from": "shoulder", "fingers": None, "palm": None, "at": Move((.03, -.01, -.62), (.02, .22, -.27), via=(.03, .06, -.47)), "along": AHEAD, "elbow": Move((.4, 1, 0), (.12, 1, .75)), "radius": .016, "cock": 0, "close": 1.0}},
        planted="fixed", expect=[("trunk still", 2), ("travels", "hands", .35)]),
    "Seated row, cable": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], first="lift",
        kit=[("tower", dict(y=-1.2, yaw=180, pulley=.78, tall=1.5)), ("slabs", dict(pads=[((0, -.2, .4), (0, .28, .4), .32, .07, UP)])), ("posts", dict(ends=[((0, .04, .3), (0, .04, .03)), ((0, .25, .04), (0, -1.2, .04))])),
             ("footplates", dict(y=-.77, z=.3, angle=62)), ("close_handle", dict(upright=True))],
        cables=[(("room", (0, -1.0, .78)), ("bar", (0, -.13, 0)), .004)],
        body=on_stool(.4, tilt=Move(5, -3), hips=.04, protract=Move(12, -16), spine=dict(lumbar=0, thoracic=Move(4, -4)),
                      feet=dict(at=(.115, -.715), lift=.17, pitch=-28, yaw=3, knee=(.12, -.2, 1))),
        hands=bar(Move((.075, -.555, .84), (.075, -.18, .75)), Move((.4, .6, -1), (.3, 1, -.25)), UP, "room", cock=0), planted="fixed",
        expect=[("elbow range", 30, 85), ("trunk still", 14)]),
    "Row, machine": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], first="lift",
        groups={"arm": ("turn", (0, -.62, .32), X, Move(16, -14))},
        kit=[("slabs", dict(pads=[((0, -.18, .5), (0, .2, .5), .34, .07, UP), ((0, -.225, .82), (0, -.225, 1.16), .24, .07, (0, 1, 0))])), ("weights", dict(y=-1.0, tall=1.5)),
             ("posts", dict(ends=[((0, .0, .4), (0, .0, .03)), ((0, .2, .04), (0, -1.0, .04)), ((0, -.33, .99), (0, -.62, .99)), ((0, -.62, .99), (0, -.62, .04)), ((-.35, -.62, .32), (.35, -.62, .32))])),
             ("lever", dict(group="arm", pivot=(0, -.62, .32), hand=(0, -.44, .96), x=.33, grip=(.24, .33), along="y"))],
        body=on_stool(.5, tilt=4, hips=.03, spine=dict(lumbar=-4, thoracic=2), protract=Move(14, -16), rests=[("seat", (0, 0, .5), UP, .018), ("front", (0, -.225, 1), (0, 1, 0), .012)], feet=dict(at=(.22, -.36), yaw=14, knee=(.3, -1, .8))),
        hands=grips((.24, -.44, .96), Move((.5, .5, -1), (.4, 1, -.35)), AHEAD, "arm", cock=0),
        expect=[("elbow range", 45, 85), ("trunk still", 3)]),
    "T-bar row": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], first="lift",
        groups={"bar": ("turn", (0, .98, .04), X, Move(14.5, 28.5))}, kit=[("tbar", dict(pivot=(0, .98, .04), grip_y=-.27, plates_y=-.62))],
        body=standing(hips=(0, .2, .82), tilt=46, spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-16), protract=Move(8, -14), feet=dict(at=(.2, .02), yaw=14, knee=(.35, -1, .3))),
        hands=dict(grips((.07, -.27, .075), Move((.4, .9, .3), (.35, 1, .6)), AHEAD, "bar", radius=.014, cock=0)),
        expect=[("trunk still", 2), ("elbow range", 45, 85)]),
    "Lat pulldown, close grip": dict(
        view="side", muscles=["lats"], secondary=["upper back", "biceps"], first="lift",
        kit=[("tower", dict(y=-.75, yaw=180, pulley=2.05, arm=.42)), ("slabs", dict(pads=[((0, -.2, .48), (0, .2, .48), .34, .07, UP)])), ("posts", dict(ends=[((0, 0, .38), (0, 0, .03)), ((0, .2, .04), (0, -.75, .04)), ((0, -.75, .62), (0, -.3, .62)), ((0, -.3, .62), (0, -.3, .04))])),
             ("rollers", dict(group="room", ends=[((-.27, -.3, .745), (.27, -.3, .745), .05)])), ("close_handle", {})],
        cables=[(("room", (0, -.33, 2.05)), ("bar", (0, 0, .13)), .004)],
        body=on_stool(hips=.03, tilt=Move(-3, -13), elevate=Move(12, -6), protract=Move(4, -14), spine=dict(lumbar=-4, thoracic=Move(0, -6))),
        hands=bar(Move((.075, -.19, 1.655), (.075, -.17, 1.12)), Move((.6, -.8, -.5), (.35, .15, -1)), (0, 1, 0), "room", cock=0),
        expect=[("elbow range", 35, 100), ("trunk still", 18)]),
    "Lat pulldown, cable": dict(
        view="rear34", muscles=["lats"], secondary=["upper back", "biceps"], first="lift",
        kit=[("tower", dict(y=-.75, yaw=180, pulley=2.05, arm=.42)), ("slabs", dict(pads=[((0, -.2, .48), (0, .2, .48), .34, .07, UP)])), ("posts", dict(ends=[((0, 0, .38), (0, 0, .03)), ((0, .2, .04), (0, -.75, .04)), ((0, -.75, .62), (0, -.3, .62)), ((0, -.3, .62), (0, -.3, .04))])),
             ("rollers", dict(group="room", ends=[((-.27, -.3, .745), (.27, -.3, .745), .05)])), ("cable_bar", dict(half=.56, bend=.44, drop=.08))],
        cables=[(("room", (0, -.33, 2.05)), ("bar", (0, 0, .05)), .004)],
        body=on_stool(hips=.03, tilt=Move(-3, -12), elevate=Move(14, -6), protract=Move(4, -14), spine=dict(lumbar=-4, thoracic=Move(0, -6))),
        hands=bar(Move((.37, -.15, 1.61), (.37, -.155, 1.135)), Move((1, .1, -.5), (1, .25, -1)), IN, "room", cock=0),
        expect=[("elbow range", 35, 95), ("trunk still", 18)]),
    "Back extension": dict(
        view="side", muscles=["spine"], secondary=["glutes"], first="lower", kit=[("roman_chair", {})],
        body=dict(hips=(0, 0, .98), tilt=Move(47, 122), spine=dict(lumbar=Move(-4, 14), thoracic=Move(0, 10)), neck=dict(flex=Move(-4, 6)), protract=4, elevate=0,
                  feet=dict(at=(.1, .625), lift=.352 - .074, pitch=42, yaw=6, knee=(0, -1, -1))),
        # arms folded over the chest
        groups={"chest": ("on", "spine01", (0, 0, 1.42), True)},
        hands={"on": None, "from": "chest", "at": (-.085, -.225, -.1), "fingers": (-1, .22, .32), "palm": (.2, 1, .1), "elbow": (.6, -.5, -1), "close": .1, "R": {"at": (-.085, -.262, -.155)}},
        planted="fixed", expect=[("leg range", "hip", 20, 60), ("straight", 14, "start")]),
    # ---- squats and leg machines ----
    "Back squat, barbell": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        groups={"bar": ("on", "spine01", (0, .098, 1.475))}, kit=[("press_rack", dict(y=-.62, hook=1.36, tall=1.75, x=.52)), ("barbell", dict(plates=((.19, .045),)))],
        body=dict(hips=Move((0, 0, .945), (0, .1, .43)), over=("spine01", (0, .098, 1.475), -.075), tilt=Move(5, 38), spine=dict(lumbar=-6, thoracic=-4), neck=dict(flex=Move(0, -20)), protract=-14, elevate=2,
                  feet=dict(at=(.18, .01), yaw=20, knee=(.42, -1, .4))),
        hands=grips((.4, 0, 0), (.5, .7, -1), IN, "bar", radius=.014, cock=10),
        expect=[("over midfoot", .02), ("deep", .02), ("leg range", "knee", 20, 105)]),
    "Back squat, Smith": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        groups={"bar": ("on", "spine01", (0, .098, 1.475))}, kit=[("smith", dict(y=.1)), ("smith_bar", {})],
        body=dict(hips=Move((0, .05, .93), (0, .1, .45)), over=("spine01", (0, .098, 1.475), .1), tilt=Move(1, 21), spine=dict(lumbar=-5, thoracic=-4), neck=dict(flex=Move(0, -12)), protract=-14, elevate=2,
                  feet=dict(at=(.17, -.17), yaw=16, knee=(.36, -1, .4))),
        hands=grips((.4, 0, 0), (.5, .7, -1), IN, "bar", radius=.014, cock=10),
        expect=[("on rails",), ("deep", .05), ("leg range", "knee", 25, 95)]),
    "Front squat, barbell": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        groups={"bar": ("on", "spine01", (0, -.128, 1.492))}, kit=[("press_rack", dict(y=-.72, hook=1.36, tall=1.75, x=.52)), ("barbell", dict(plates=((.19, .045),)))],
        body=dict(hips=Move((0, 0, .945), (0, .08, .42)), over=("spine01", (0, -.128, 1.492), -.085), tilt=Move(0, 20), spine=dict(lumbar=-5, thoracic=-5), neck=dict(flex=Move(0, -8)), protract=10, elevate=8,
                  feet=dict(at=(.18, .01), yaw=20, knee=(.42, -1, .4))),
        hands=grips((.29, 0, 0), (.1, -1, .05), IN, "bar", radius=.014, cock=58, close=.55), wrists=(-35, 88),
        expect=[("over midfoot", .02), ("deep", .02), ("leg range", "knee", 20, 105)]),
    "Goblet squat": dict(
        view="front34", muscles=["quads"], secondary=["glutes"], first="lower", kit=[("upright_bell", {})],
        body=dict(hips=Move((0, .0, .945), (0, .17, .41)), tilt=Move(1, 24), spine=dict(lumbar=-5, thoracic=-2), neck=dict(flex=Move(0, -10)), protract=6, elevate=0,
                  feet=dict(at=(.2, .01), yaw=26, knee=(.62, -1, .4))),
        # palms cup the upper head, held against the chest
        hands={"on": "bar", "free": True, "from": "shoulders", "at": (.098, -.2, -.13), "fingers": (-.05, -.25, 1), "palm": IN, "elbow": (.5, -.1, -1), "close": .25, "lead": .085},
        expect=[("deep", .02), ("leg range", "knee", 20, 105)]),
    "Leg press": leg_press(),
    "Hack squat, machine": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        groups={"sled": ("slide", Move((0, 0, 0), HACK * -.43))}, kit=[("hack_squat", dict(rail=tuple(HACK)))],
        body=dict(hips=Move((0, .03, 1.03), np.array([0, .03, 1.03]) - HACK * .43), tilt=-28, spine=dict(lumbar=0, thoracic=0), neck=dict(flex=10), protract=-4, elevate=0,
                  feet=dict(at=(.16, -.36), lift=.2, pitch=-22, yaw=10, knee=(.25, -1, .5))),
        hands=grips((.25, -.155, 1.50), (.7, .5, -1), tuple(-HACK), "sled", radius=.015, cock=0), planted="fixed",
        expect=[("leg range", "knee", 30, 95), ("trunk still", 1)]),
    "Leg extension": dict(
        view="side", muscles=["quads"], secondary=[], first="lift",
        groups={"arm": ("turn", (0, -.535, .605), X, Move(8, -80))},
        kit=[("seat", dict(z=.5, back=80, depth=.44)), ("weights", dict(y=.62, tall=1.35)), ("side_grips", dict(y=-.12, z=.5)), ("shin_arm", dict(pivot=(0, -.535, .605), length=.4, front=True))],
        body=seated(back=80, feet={"from": "arm", "at": (.15, -.535), "lift": .605 - .453 - .074, "pitch": 0, "yaw": 2, "knee": (0, -1, 1)}),
        hands=holding(-.12, .5), planted="fixed", expect=[("leg range", "knee", 15, 80), ("still", "elbow_at", .02), ("travels", "ankle", .5)]),
    "Seated leg curl": dict(
        view="side", muscles=["hamstrings"], secondary=[], first="lift",
        groups={"arm": ("turn", (0, -.535, .605), X, Move(-78, 14))},
        kit=[("seat", dict(z=.5, back=80, depth=.42)), ("weights", dict(y=.62, tall=1.35)), ("side_grips", dict(y=-.12, z=.5)), ("shin_arm", dict(pivot=(0, -.535, .605), length=.4, front=False)),
             ("rollers", dict(group="room", ends=[((-.25, -.4, .765), (.25, -.4, .765), .05)])), ("posts", dict(ends=[((s * .27, -.4, .765), (s * .27, -.4, .4)) for s in (1, -1)] + [((s * .27, -.4, .4), (0, -.3, .4)) for s in (1, -1)]))],
        body=seated(back=80, feet={"from": "arm", "at": (.15, -.535), "lift": .605 - .453 - .074, "pitch": -4, "yaw": 2, "knee": (0, -1, 1)}),
        hands=holding(-.12, .5), planted="fixed", expect=[("leg range", "knee", 20, 95), ("travels", "ankle", .5)]),
    "Lying leg curl": dict(
        view="side", muscles=["hamstrings"], secondary=[], first="lift",
        groups={"arm": ("turn", (0, .29, .665), X, Move(2, 112))},
        kit=[("slabs", dict(pads=[((0, -.72, .55), (0, .2, .55), .36, .08, UP)])), ("posts", dict(ends=[((0, -.55, .46), (0, -.55, .03)), ((0, .12, .46), (0, .12, .03)), ((0, -.7, .04), (0, .75, .04)), ((-.24, -.55, .04), (.24, -.55, .04)), ((-.24, .7, .04), (.24, .7, .04)), ((-.24, .29, .06), (-.24, .29, .665)), ((.24, .29, .06), (.24, .29, .665)), ((-.24, .29, .06), (.24, .29, .06))])),
             ("shin_arm", dict(pivot=(0, .29, .665), length=.4, front=False, along=(0, 1, 0), x=.24)), ("side_grips", dict(y=-.66, z=.5, x=.22))],
        body=dict(hips=(0, -.14, .66), tilt=88, spine=dict(lumbar=-2, thoracic=-2), neck=dict(flex=-10), protract=4, elevate=8,
                  rests=[("front", (0, 0, .55), UP, .012), ("belly", (0, 0, .55), UP, .012)],
                  feet={"from": "arm", "at": (.13, .29 + .453), "lift": .665 - .074, "pitch": 82, "yaw": 0, "knee": (0, 0, -1)}),
        hands=grips((.22, -.66, .5), (1, .3, -.1), AHEAD, radius=.015, cock=0), planted="fixed",
        expect=[("leg range", "knee", 15, 95), ("trunk still", 1)]),
    "Hip abduction, machine": dict(
        view="front", muscles=["abductors"], secondary=[], first="lift",
        groups={"arm.*": ("turn", (.112, -.12, 0), UP, Move(-3, 40))},
        kit=[("seat", dict(z=.5, back=82, depth=.42)), ("weights", dict(y=.62, tall=1.35)), ("side_grips", dict(y=-.1, z=.5, x=.24)), ("knee_arms", dict(pivot=(.235, -.12, 0), reach=.42, z=.62)), ("foot_rests", dict(pivot=(.112, -.12), reach=.45, z=.17))],
        body=seated(back=82, feet={"from": "arm.*", "at": (.115, -.57), "lift": .172, "pitch": -4, "yaw": 2, "knee": (0, -1, 1)}),
        hands=holding(-.1, .5, .24), planted="fixed", expect=[("travels", "knee", .28), ("trunk still", 1)]),
    "Hip thrust, barbell": dict(
        view="side", muscles=["glutes"], secondary=["hamstrings"], first="lift",
        groups={"bar": ("on", "root", (0, -.168, .965))},
        kit=[("flat_bench", dict(place=dict(yaw=90, y=.3), head=.55, foot=-.55, top=.4, width=.32)), ("barbell", dict(plates=((.19, .045),))), ("bar_pad", {})],
        body=dict(hips=(0, -.4, .3), shoulders=Move((.13, .53), (.165, .5)), tilt=Move(-49, -88), spine=dict(lumbar=Move(2, -2), thoracic=Move(6, 4)), neck=dict(flex=Move(18, 26)), protract=-4, elevate=0,
                  feet=dict(at=(.17, -.755), yaw=12, knee=(.2, -1, 1))),
        hands=grips((.33, 0, 0), (1, .5, -.5), IN, "bar", radius=.014, cock=0),
        expect=[("travels", "hips", .17), ("leg range", "hip", 20, 50)]),
    "Standing calf raise": dict(
        view="side", muscles=["calves"], secondary=[], first="lift",
        groups={"yoke": ("on", "spine01", (0, 0, 1.42))}, kit=[("calf_machine", {})],
        body=dict(hips=(0, 0, 1.1), leg=.884, tilt=0, spine=dict(lumbar=-3, thoracic=0), neck=dict(flex=2), protract=0, elevate=0,
                  feet=dict(ball=(.12, -.1, .16), pitch=Move(-16, 38), toes=Move(-14, 38), yaw=4)),
        hands=grips((.27, -.22, .02), (.6, .5, -1), (0, .25, 1), "yoke", radius=.015, cock=0), planted="fixed",
        expect=[("travels", "ankle", .1), ("leg range", "knee", 15, 0)]),
    "Seated calf raise": dict(
        view="side", muscles=["calves"], secondary=[], first="lift",
        groups={"arm": ("turn", (0, -.95, .5), X, Move(-1.5, -17.5))}, kit=[("seated_calf", {})],
        body=on_stool(.5, hips=.04, spine=dict(lumbar=-3, thoracic=2), feet=dict(ball=(.12, -.53, .14), pitch=Move(-14, 34), toes=Move(-12, 34), yaw=3, knee=(0, -1, 1))),
        hands=grips((.14, -.48, .80), (.8, .6, -.6), IN, "arm", radius=.015, cock=0), planted="fixed",
        expect=[("travels", "ankle", .09), ("trunk still", 1)]),
    "Bulgarian split squat": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        kit=[("flat_bench", dict(place=dict(yaw=90, y=.78), head=.45, foot=-.45, top=.43, width=.29)), *TWO_BELLS],
        # the right leg works, the left foot rests on the bench behind
        body=dict(hips=Move((0, .08, .92), (0, .16, .53)), tilt=Move(5, 15), spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=Move(2, -6)), protract=-4, elevate=-2,
                  feet={"R": dict(at=(.09, -.04), yaw=5), "L": dict(at=(.1, .73), lift=.44, pitch=Move(78, 88), yaw=0, knee=(.05, -1, -.6))}),
        hands=bells((.05, -.0, -.62), (.4, 1, 0), AHEAD, cock=0), planted="fixed",
        expect=[("leg range", "knee", 30, 90), ("elbow range", 25, 5)]),
    "Walking lunge, dumbbell": dict(
        view="side", muscles=["quads"], secondary=["glutes"], cycle=4, telling=1, kit=TWO_BELLS, body=lunge,
        hands=bells((.06, .0, -.62), (.4, 1, 0), AHEAD, cock=0), planted=None, moments=(0, .125, .25, .5, .75),
        expect=[("leg range", "knee", 20, 80), ("elbow range", 25, 5)]),
    "Kettlebell swing": dict(
        view="side", muscles=["glutes"], secondary=["hamstrings"], first="lift", tempo=(11, 0, 13, 0), kit=[("kettlebell", {})],
        # the hips throw the bell; the arms only guide it
        body=dict(hips=Move((0, .25, .80), (0, .0, .95), via=(0, .03, .935)), tilt=Move(62, -2, via=12), spine=dict(lumbar=-4, thoracic=Move(3, -2)), neck=dict(flex=Move(-26, 2)), protract=Move(6, 8), elevate=-2,
                  feet=dict(at=(.2, .01), yaw=16, knee=(.35, -1, .3))),
        hands=bar(Arc((.028, -.0, .0), (0, 0, -1), (0, -1, 0), .615, -28, 86), (.9, .3, -.3), IN, turn=Move(28, -86), free=True, radius=.015, cock=-4),
        expect=[("elbow range", 30, 3), ("travels", "hands", .7)]),
    "Farmer's carry": dict(
        view="front34", muscles=["forearms"], secondary=["traps"], cycle=1.07, kit=[("dumbbell", dict(group="bell.L", r=.085, head=.1)), ("dumbbell", dict(group="bell.R", r=.085, head=.1))],
        body=lambda s: dict(hips=(wave(s, .012, .0), 0, .932 + .012 * math.cos(4 * math.pi * (s - .3))), tilt=2, yaw=wave(s, 4, .25), spine=dict(lumbar=-3, twist=-wave(s, 6, .25)), neck=dict(flex=0), protract=-6, elevate=2,
                            feet={"L": gait_foot(s, .21, .07, .6), "R": gait_foot(s + .5, .21, .07, .6)}),
        hands=bells((.085, -.01, -.618), (.4, 1, 0), AHEAD, cock=0), planted=None, expect=[("elbow range", 25, 0)]),
    # ---- arms ----
    "Bicep curl, barbell": dict(
        view="front34", muscles=["biceps"], secondary=[], first="lift", kit=[("barbell", dict(plates=((.15, .045),), length=1.9))], body=standing(),
        hands=bar(Arc((.25, -.02, -.25), (0, 0, -1), AHEAD, .355, 14, 128), (.02, .015, -.25), OUT, cock=0),
        expect=[("still", "elbow_at", .05), ("elbow range", 35, 115)]),
    "Bicep curl, dumbbell": dict(
        view="front34", muscles=["biceps"], secondary=[], first="lift", kit=TWO_BELLS, body=standing(),
        # thumbs ahead at the bottom, palms up by half way
        hands=bells(Arc((.055, .015, -.25), (0, 0, -1), AHEAD, .358, 7, 128), (.075, .012, -.25), Move((.05, -1, 0), (1, -.1, .1), via=(1, -.55, .1)), cock=0),
        expect=[("still", "elbow_at", .05), ("elbow range", 32, 115)]),
    "Hammer curl, dumbbell": dict(
        view="front34", muscles=["biceps"], secondary=["forearms"], first="lift", kit=TWO_BELLS, body=standing(),
        # thumbs lead all the way up, palms facing each other, elbows pinned to the ribs
        hands=bells(Arc((.055, .015, -.25), (0, 0, -1), AHEAD, .358, 6, 132), (.075, .012, -.25), Arc((0, 0, 0), AHEAD, UP, 1, 6, 132), cock=0),
        expect=[("palms in", 20), ("still", "elbow_at", .035), ("elbow range", 30, 120)]),
    "Preacher curl": dict(
        view="side", muscles=["biceps"], secondary=[], first="lower", kit=[("preacher", {}), ("ez_bar", {})],
        body=on_stool(.46, tilt=14, hips=.12, spine=dict(lumbar=2, thoracic=6), protract=12, elevate=4, neck=dict(flex=4), feet=dict(at=(.24, -.12), yaw=14, knee=(.5, -1, .8))),
        hands=bar(Move((.15, -.235, 1.165), (.15, -.525, .64), via=(.15, -.52, .985)), (.0, -.6, -1), OUT, "room", radius=.013, cock=0),
        expect=[("still", "elbow_at", .05), ("elbow range", 35, 105)]),
    "Bicep curl, cable": dict(
        view="side", muscles=["biceps"], secondary=[], first="lift",
        kit=[("tower", dict(y=-1.0, yaw=180, pulley=.2)), ("cable_bar", dict(half=.25))], cables=[(("room", (0, -.8, .2)), ("bar", (0, 0, 0)), .004)],
        body=standing(tilt=-2, hips=(0, -.01, .95)),
        hands=bar(Arc((.19, -.02, -.25), (0, 0, -1), AHEAD, .355, 16, 128), (.02, .015, -.25), OUT, cock=0),
        expect=[("still", "elbow_at", .05), ("elbow range", 35, 115)]),
    "Triceps pushdown, cable": dict(
        view="side", muscles=["triceps"], secondary=[], first="lift",
        kit=[("tower", dict(y=-.82, yaw=180, pulley=1.98)), ("cable_bar", dict(half=.22))], cables=[(("room", (0, -.62, 1.98)), ("bar", (0, 0, .05)), .004)],
        body=standing(tilt=9, hips=(0, .05, .945), feet=dict(at=(.12, .02), yaw=8)),
        hands=bar(Arc((.17, -.03, -.245), AHEAD, (0, 0, -1), .355, -30, 70), (.02, -.0, -.25), IN, cock=0),
        expect=[("still", "elbow_at", .05), ("elbow range", 35, 90), ("trunk still", 1)]),
    "Overhead triceps extension, cable": dict(
        view="side", muscles=["triceps"], secondary=[], first="lift",
        kit=[("tower", dict(y=.95, yaw=0, pulley=1.35)), ("rope_ends", {})], groups={"knot": ("toward", ["bell.L", "bell.R"], (0, .75, 1.35), .16)},
        cables=[(("room", (0, .75, 1.35)), ("knot", (0, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.L", (.02, 0, 0)), .011), (("knot", (0, 0, 0)), ("bell.R", (.02, 0, 0)), .011)],
        # facing away, one foot forward, elbows high and still by the ears
        body=standing(tilt=20, hips=(0, .1, .9), spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-8), feet={"L": dict(at=(.12, -.24), yaw=4), "R": dict(at=(.12, .3), pitch=0, yaw=10)}),
        hands=bells(Move((-.11, .13, .27), (-.06, -.36, .5), via=(-.085, -.07, .56)), (.03, -.13, .22), Move((.1, -.8, -.6), (-.1, .5, -1), via=(.0, -.2, -1)), radius=.013, cock=0),
        expect=[("still", "elbow_at", .07), ("elbow range", 40, 95), ("trunk still", 1)]),
    # ---- trunk ----
    "Cable crunch": dict(
        view="side", muscles=["abs"], secondary=[], first="lift",
        kit=[("tower", dict(y=-.95, yaw=180, pulley=1.9)), ("rope_ends", {})], groups={"skull": ("on", "head", (0, -.05, 1.68), True), "knot": ("toward", ["bell.L", "bell.R"], (0, -.75, 1.9), .16)},
        cables=[(("room", (0, -.75, 1.9)), ("knot", (0, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.L", (.02, 0, 0)), .011), (("knot", (0, 0, 0)), ("bell.R", (.02, 0, 0)), .011)],
        # hips stay where they are; the ribs curl down towards them
        body=dict(hips=(0, .08, .5), tilt=Move(16, 30), spine=dict(lumbar=Move(-4, 44), thoracic=Move(2, 40)), neck=dict(flex=Move(6, 24)), protract=8, elevate=6,
                  feet=dict(at=(.1, .5), lift=-.0, pitch=84, knee=(0, -.6, -1))),
        hands=bells((.115, -.13, .03), (.35, -1, -.5), (.05, .1, 1), frm="skull", radius=.013, cock=0), planted="fixed",
        expect=[("travels", "shoulder", .25)]),
    # ---- cardio ----
    "Rowing machine": dict(
        view="side", muscles=[], secondary=[], cycle=2.4, telling=2, kit=[("rower", {}), ("footplates", dict(y=-.70, z=.26, angle=50)), ("cable_bar", dict(half=.27))],
        groups={"seat": ("slide", lambda s: (0, ROW_HIP(s)[1], 0))}, cables=[(("room", (0, -1.0, .6)), ("bar", (0, 0, 0)), .004)],
        body=lambda s: dict(hips=ROW_HIP(s), tilt=ROW_TILT(s), spine=dict(lumbar=8 - 8 * row_stroke(s)[1], thoracic=8 - 10 * row_stroke(s)[1]), neck=dict(flex=-8 + 10 * row_stroke(s)[1]), protract=10 - 22 * row_stroke(s)[2], elevate=0,
                            rests=[("seat", (0, 0, .39), UP, .015)], feet=dict(at=(.11, -.645), lift=.145, pitch=-40, yaw=3, knee=(.1, -.2, 1))),
        hands=bar(row_hands, lambda s: (.55, .4 + .6 * row_stroke(s)[2], -.9 + .3 * row_stroke(s)[2]), IN, "room", cock=0), planted="fixed",
        expect=[("leg range", "knee", 35, 100), ("elbow range", 30, 80)]),
    "Exercise bike": dict(
        view="side", muscles=[], secondary=[], cycle=1.0, kit=[("bike", {})],
        groups={"crank": ("turn", (0, -.12, .36), X, lambda s: 180 + 360 * s), "pedal.L": ("slide", bike), "pedal.R": ("slide", lambda s: bike(s + .5))},
        body=lambda s: dict(hips=(wave(s, .006), .13, 1.06), tilt=36, spine=dict(lumbar=10, thoracic=10), neck=dict(flex=-26), protract=6, elevate=2,
                            rests=[("seat", (0, 0, .98), UP, .02)], feet={"L": pedal_foot(s), "R": pedal_foot(s + .5)}),
        hands=grips((.2, -.68, 1.135), (.5, .3, -1), (0, -.98, .18), radius=.016, cock=6), planted=None,
        expect=[("leg range", "knee", 45, 95), ("trunk still", 2)]),
    "Treadmill": dict(
        view="side", muscles=[], secondary=[], cycle=.734, kit=[("treadmill", {})], groups={"belt": ("slide", lambda s: (0, .3 * ((s * 4.5 + .0) % 1), 0))},
        body=run, hands={"on": None, "from": "shoulder", "at": lambda s: running_arm(s, .55), "fingers": lambda s: (-.35, -.8, .5), "palm": (-1, .3, 0), "elbow": (.35, 1, -.4), "close": .55,
                         "R": {"at": lambda s: running_arm(s, .05)}},
        planted=None, expect=[("leg range", "knee", 25, 70)]),
}
