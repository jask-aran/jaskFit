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
    return dict(dict(hips=(0, -.1, PAD + .12), tilt=angle - 90, spine=dict(lumbar=-10, thoracic=-6), neck=dict(flex=26), protract=-14, elevate=-3,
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


def holding(y, z, x=.23, tilt=40):
    """Hands on the grips beside a seat."""
    a = math.radians(tilt)
    return grips((x, y, z), (.5, 1, .1), (0, -math.cos(a), math.sin(a)), radius=.015, cock=0)


def plates(y, lift, pitch):
    """Footplates right under feet placed with this at, lift and pitch."""
    p = np.array([0, y, .074 + lift]) + about(X, pitch) @ np.array([0, -.09, -.076])
    return ("footplates", dict(y=p[1], z=p[2], angle=-pitch))


TWO_BELLS = [("dumbbell", dict(group="bell.L")), ("dumbbell", dict(group="bell.R"))]
wave = lambda s, a=1.0, phase=0.0: a * math.sin(2 * math.pi * (s + phase))


# ---- lifts whose geometry is easier to work out than to type ----
def plank_line(ball, pitch, slope, length=.884):
    """Hips of a body held straight from the ball of the foot at y = ball, rising headwards at `slope` degrees."""
    a, p = math.radians(slope), math.radians(pitch)
    ankle = ball + .14 * math.cos(p) - .045 * math.sin(p), .029 + .14 * math.sin(p) + .045 * math.cos(p)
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
        groups={"sled": ("slide", Move(RAIL * .335, RAIL * .10))},
        kit=[("slabs", dict(pads=[(back0 + d * .06, back0 + d * .86, .36, .08, n), (hip - n * .115 + np.array([0, -.04, .0]), hip - n * .115 + d * .05, .36, .08, (0, -.2, 1))])),
             ("posts", dict(ends=[((s * .3, hip[1] + .12, .1), tuple(np.array([s * .3, 0, .1]) + RAIL * 1.62)) for s in (1, -1)] +
                                 [((s * .3, .15, .03), (s * .3, -1.15, .03)) for s in (1, -1)] + [((s * .3, -1.1, .03), (s * .3, -1.1, 1.18)) for s in (1, -1)] +
                                 [((-.3, -1.1, .05), (.3, -1.1, .05)), ((-.3, .12, .06), (.3, .12, .06)), ((0, .12, .06), tuple(back0 + d * .45 - n * .1)), ((-.3, -1.1, 1.18), (.3, -1.1, 1.18))])),
             ("slabs", dict(pads=[(plate - side * .2, plate + side * .28, .56, .03, -RAIL)], group="sled", mat="rubber")),
             ("moving", dict(group="sled", ends=[((s * .24, *(plate + RAIL * .05)[1:]), (s * .24, *(plate + RAIL * .05 - side * .36)[1:])) for s in (1, -1)])),
             ("sled_plates", dict(at=tuple(plate + RAIL * .12 - side * .05), x=.31)),
             ("side_grips", dict(y=.02, z=.4, x=.3, tilt=45))],
        body=dict(hips=tuple(hip), tilt=-50, spine=dict(lumbar=0, thoracic=4), neck=dict(flex=16), protract=-4,
                  rests=[("back", tuple(back0), tuple(n), .012)],
                  feet={"from": "sled", "at": (.16, foot[1]), "lift": foot[2] - .074, "pitch": -135, "yaw": 8, "knee": (.25, .6, .8)}),
        hands=holding(.02, .4, .3, 45), planted="fixed",
        expect=[("leg range", "knee", 30, 85), ("trunk still", 2)])


def bike(s):
    """Where the left pedal is at phase s: forward over the top."""
    a = 2 * math.pi * s
    return np.array([0, -.12 - .17 * math.sin(a), .36 + .17 * math.cos(a)])


def pedal_foot(s):
    y, z = bike(s)[1:]
    return dict(at=(.15, y + .128), lift=float(z) + .028 + .09 * math.sin(math.radians(12)) * 1.0, pitch=10 + 8 * math.sin(2 * math.pi * s - .6), yaw=2, knee=(.05, -1, .5))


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


ROW_TILT = lambda s: 19 - 36 * row_stroke(s)[1]
ROW_HIP = lambda s: (0, -.17 + .355 * row_stroke(s)[0], .475)


def row_hands(s):
    legs, back, arms = row_stroke(s)
    t = math.radians(ROW_TILT(s))
    sh = np.array(ROW_HIP(s)) + [0, -.46 * math.sin(t), .45 * math.cos(t)]
    reach = np.array([.2, sh[1] - .66, .72 - .03 * legs])
    ribs = np.array([.2, sh[1] - .215, .75])
    return reach + (ribs - reach) * arms


def twist_hands(s):
    a = math.radians(wave(s, 52))
    return (.0, .0, .0), a


def oval(s):
    """How far an elliptical's deck has gone round from the middle: forward over the top."""
    a = 2 * math.pi * s
    return np.array([0, -.2 * math.sin(a), .065 * math.cos(a) + .065])


def oval_foot(s):
    _, y, z = oval(s)
    return dict(at=(.14, .02 + float(y)), lift=.14 + float(z), pitch=10 + 9 * math.sin(2 * math.pi * s - 1.9), yaw=3, knee=(.05, -1, .3))


def reaching(x, radius, a, b):
    """An arc about the shoulder whose radius eases from one to the other by half way: the shoulder gives as the arm
    goes up, and a straight arm has to reach further."""
    return lambda s: Arc((x, 0, 0), AHEAD, (0, 0, -1), radius[0] + (radius[1] - radius[0]) * min(1, 2 * s), a, b).at(s)


swing_arm = lambda s: 13 * math.sin(2 * math.pi * (s + .5))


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
        hands=bells(Move((-.04, .0, .628), (.2, -.09, .15), via=(.13, -.07, .41)), Move((.75, -.5, -.5), (.7, -.4, -1)), IN, cock=12),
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
        hands=bells(Move((-.04, .0, .628), (.2, -.12, .12), via=(.13, -.08, .4)), Move((.75, -.4, -.5), (.65, .1, -1)), IN, cock=12),
        expect=[("over shoulders", "start", .05), ("elbow range", 25, 95)]),
    "Incline bench press, Smith": dict(
        view="side", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower",
        kit=[("angled_bench", dict(angle=30)), ("smith", dict(y=.105)), ("smith_bar", {})], body=inclined(),
        hands=bar(Move((.38, .105, 1.25), (.38, .105, .825)), Move((.75, -.2, -.6), (.6, .15, -1)), frm="room", cock=14),
        expect=[("touch", "bar", "torso", .025), ("on rails",), ("elbow range", 30, 85)]),
    "Decline bench press, barbell": dict(
        view="side", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower",
        kit=[("decline_bench", {}), ("press_rack", dict(y=.62, hook=.86, tall=1.0)), ("barbell", dict(plates=((.17, .045),)))],
        body=lying(tilt=-107, hips=(0, .0, .78), spine=dict(lumbar=-12, thoracic=-8), neck=dict(flex=4),
                   rests=[("back", (0, 0, .66), (0, math.sin(math.radians(17)), math.cos(math.radians(17))), .014), ("seat", (0, 0, .66), (0, math.sin(math.radians(17)), math.cos(math.radians(17))), .018)],
                   feet=dict(at=(.12, -.545), lift=.3, pitch=38, yaw=4, knee=(.1, -1, .9))),
        hands=bar(Move((.39, .0, .6), (.39, -.1, .212), via=(.39, -.075, .4)), Move((.75, -.55, -.5), (.62, -.42, -1)), cock=14), planted="fixed",
        expect=[("touch", "bar", "torso", .02), ("over shoulders", "start", .05), ("elbow range", 25, 85)]),
    "Close-grip bench press": dict(
        view="front34", muscles=["triceps"], secondary=["pectorals", "delts"], first="lower",
        kit=[("flat_bench", {}), ("press_rack", dict(y=.17)), ("barbell", dict(plates=((.19, .045),)))], body=lying(),
        hands=bar(Move((.2, .0, .628), (.2, -.15, .194), via=(.2, -.11, .41)), Move((.45, -1, -.5), (.25, -.8, -1)), cock=14),
        expect=[("touch", "bar", "torso", .015), ("over shoulders", "start", .05), ("elbow range", 25, 85)]),
    "Skull crusher, EZ bar": dict(
        view="side", muscles=["triceps"], secondary=[], first="lower",
        kit=[("flat_bench", {}), ("ez_bar", {})], body=lying(),
        hands=bar(Arc((.18, .035, .255), UP, (0, 1, 0), .352, 8, 98), (.02, .035, .26), radius=.013, cock=6, pinned=True),
        expect=[("still", "elbow_at", .07), ("elbow range", 40, 85)]),
    "Chest fly, dumbbell": dict(
        view="front34", muscles=["pectorals"], secondary=[], first="lower",
        kit=[("flat_bench", {}), *TWO_BELLS], body=lying(),
        # one wide arc about the shoulder; the elbow keeps the soft bend it starts with
        hands=bells(Arc((0, -.03, 0), UP, OUT, .605, -7, 90), Move((1, -.25, -.1), (0, -.25, -1)), (0, 1, 0), cock=8),
        expect=[("fixed elbow", 15, 45, 6), ("level", "elbow_at", .09)]),
    "Pullover, dumbbell": dict(
        view="side", muscles=["lats"], secondary=[], first="lower",
        kit=[("flat_bench", dict(head=.12)), ("upright_bell", dict(r=.085, head=.08))], body=lying(),
        # palms against the upper head of one bell, arms long, from over the chest to behind the head
        hands={"on": "bar", "free": True, "from": "shoulders", "at": Arc((.11, 0, .0), UP, (0, 1, 0), .485, -6, 74), "turn": Move(0, -80),
               "fingers": Arc((0, 0, 0), UP, (0, 1, 0), 1, -6, 74), "palm": IN, "elbow": Move((1, -.4, 0), (1, 0, .4)), "close": .1, "lead": .1},
        expect=[("fixed elbow", 8, 60, 12)]),
    # ---- chest and shoulder machines, cables ----
    "Chest press, machine": dict(
        view="front34", muscles=["pectorals"], secondary=["delts", "triceps"], first="lift",
        groups={"arm": ("turn", (0, -.1, 1.75), X, Move(0, -31))},
        kit=[("seat", dict(z=.5, back=86)), ("weights", dict(y=.62, tall=1.78)), ("posts", dict(ends=[((s * .43, .62, .03), (s * .43, .62, 1.75)) for s in (1, -1)] + [((s * .43, .62, 1.75), (s * .43, -.1, 1.75)) for s in (1, -1)] + [((-.43, .62, 1.75), (.43, .62, 1.75)), ((-.43, .62, .05), (.43, .62, .05))])),
             ("lever", dict(group="arm", pivot=(0, -.1, 1.75), hand=(0, -.27, .97), grip=(.2, .38)))],
        body=seated(back=86),
        hands=grips((.29, -.27, .97), Move((1, .7, -.75), (1, .3, -.7)), IN, "arm", cock=10),
        expect=[("elbow range", 40, 90), ("trunk still", 2)]),
    "Pec deck": dict(
        view="front", muscles=["pectorals"], secondary=[], first="lift",
        groups={"arm.*": ("turn", (.2, -.05, 0), UP, Move(4, -103))},
        kit=[("seat", dict(z=.5, back=88)), ("weights", dict(y=.55, tall=1.6)), ("posts", dict(ends=[((s * .2, .55, 1.6), (s * .2, -.05, 1.6)) for s in (1, -1)])), ("fly_arms", dict(pivot=(.2, -.05, 0), reach=.56, hand_z=1.04, high=1.53))],
        body=seated(),
        hands=grips((.76, -.05, 1.04), Move((.6, 1, -.35), (1, .0, -.35)), UP, "arm.*", radius=.017, cock=6),
        expect=[("fixed elbow", 8, 60, 20), ("trunk still", 2)]),
    "Cable crossover": dict(
        view="front", muscles=["pectorals"], secondary=[], first="lift",
        kit=[("tower", dict(x=1.2, y=-.45, yaw=-90, pulley=1.98)), ("tower", dict(x=-1.2, y=-.45, yaw=90, pulley=1.98)), ("d_handles", {})],
        groups={"knot.L": ("toward", ["bell.L"], (1.0, -.45, 1.98), .12), "knot.R": ("toward", ["bell.R"], (-1.0, -.45, 1.98), .12)},
        cables=[(("room", (1.0, -.45, 1.98)), ("knot.L", (0, 0, 0)), .004), (("room", (-1.0, -.45, 1.98)), ("knot.R", (0, 0, 0)), .004),
                *[((f"knot.{k}", (0, 0, 0)), (f"bell.{k}", (x, 0, 0)), .004) for k in "LR" for x in (.055, -.055)]],
        body=standing(tilt=13, hips=(0, .09, .935), feet={"L": dict(at=(.12, -.14), yaw=6), "R": dict(at=(.12, .2), yaw=8, pitch=0)}, neck=dict(flex=0)),
        hands=bells(Move((.56, -.13, .1), (-.135, -.36, -.42), via=(.42, -.33, -.24)), Move((.5, 1, -.1), (1, .5, .2)), Move((0, -1, .3), (0, -1, .35)), radius=.015),
        expect=[("fixed elbow", 8, 66, 30), ("trunk still", 2)]),
    "Shoulder press, machine": dict(
        view="front34", muscles=["delts"], secondary=["triceps"], first="lift",
        groups={"arm": ("turn", (0, .52, 1.2), X, Move(8, -43))},
        kit=[("seat", dict(z=.5, back=86, height=.62)), ("weights", dict(y=.72, tall=1.5)), ("posts", dict(ends=[((s * .44, .52, .03), (s * .44, .52, 1.26)) for s in (1, -1)] + [((-.44, .52, .05), (.44, .52, .05)), ((-.44, .56, 1.0), (.44, .56, 1.0))])),
             ("lever", dict(group="arm", pivot=(0, .52, 1.2), hand=(0, -.16, 1.27), x=.42, grip=(.24, .42)))],
        body=seated(back=86, protract=0),
        hands=grips((.33, -.16, 1.27), Move((1, -.35, -1), (1, -.3, -.5)), IN, "arm", cock=10),
        expect=[("elbow range", 45, 100), ("trunk still", 2)]),
    "Overhead press, barbell": dict(
        view="front34", muscles=["delts"], secondary=["triceps"], first="lift",
        kit=[("barbell", dict(plates=((.17, .045),)))],
        # the head tucks back to let the bar by, then comes through under it
        body=standing(hips=Move((0, -.03, .948), (0, 0, .95)), tilt=Move(-7, 0), neck=dict(flex=Move(-10, 8)), elevate=0, protract=0, feet=dict(at=(.16, .01), yaw=10)),
        hands=bar(Move((.28, -.158, .12), (.28, .0, .655), via=(.28, -.15, .41)), Move((.5, -.35, -1), (1, -.3, -.6)), cock=14),
        expect=[("over shoulders", "turn", .05), ("elbow range", 48, 110)]),
    "Shoulder press, dumbbell": dict(
        view="front", muscles=["delts"], secondary=["triceps"], first="lift",
        kit=[("seat", dict(z=PAD, back=82, post=True)), *TWO_BELLS], body=seated(seat=PAD, back=82, protract=0),
        hands=bells(Move((.26, -.05, .17), (-.03, -.02, .655), via=(.2, -.05, .43)), Move((1, -.25, -1), (1, -.2, -.4)), IN, cock=8),
        expect=[("elbow range", 45, 95), ("trunk still", 2)]),
    "Lateral raise, dumbbell": dict(
        view="front", muscles=["delts"], secondary=[], first="lift", kit=TWO_BELLS, body=standing(),
        hands=bells(Arc((0, -.02, 0), (0, 0, -1), OUT, .61, 9, 91), Move((.2, 1, -.2), (.1, 1, -.35)), Move((0, -1, 0), (0, -1, 0)), cock=0),
        expect=[("fixed elbow", 8, 45, 10), ("level", "elbow_at", .05), ("trunk still", 2)]),
    "Lateral raise, cable": dict(
        view="front", muscles=["delts"], secondary=[], sides="R", first="lift",
        kit=[("tower", dict(x=1.0, y=-.35, yaw=-90, pulley=.22)), ("d_handles", dict(sides="R"))],
        groups={"knot": ("toward", ["bell.R"], (.8, -.35, .22), .12)},
        cables=[(("room", (.8, -.35, .22)), ("knot", (0, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.R", (.055, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.R", (-.055, 0, 0)), .004)],
        # the cable crosses in front of the body from the far side; the other hand rests on the hip
        body=standing(),
        hands={"on": None, "from": "room", "at": (.305, -.02, .915), "fingers": (-.05, -.12, -1), "palm": (-1, 0, 0), "elbow": (.4, 1, 0), "close": .4,
               "R": {"on": "bells", "from": "shoulder", "fingers": None, "palm": None, "at": Arc((0, -.13, 0), (-.27, -.35, -1), OUT, .6, 6, 88), "along": (0, -1, 0), "elbow": Move((.3, 1, -.2), (.1, 1, -.35)), "radius": .015, "cock": 0, "close": 1.0}},
        expect=[("trunk still", 2), ("travels", "hands", .6)]),
    "Reverse fly, dumbbell": dict(
        view="front34", muscles=["delts"], secondary=["upper back"], first="lift", kit=TWO_BELLS,
        body=standing(hips=(0, .2, .87), tilt=68, spine=dict(lumbar=-4, thoracic=-2), neck=dict(flex=-18), protract=Move(4, -14), feet=dict(at=(.15, .02), yaw=8)),
        hands=bells(Arc((0, -.03, 0), (0, 0, -1), OUT, .6, 0, 86), Move((1, .35, .2), (.0, .4, 1)), (0, -1, 0), cock=0),
        expect=[("fixed elbow", 8, 50, 12), ("trunk still", 2), ("level", "elbow_at", .095)]),
    "Face pull, cable": dict(
        view="rear34", muscles=["delts"], secondary=["upper back"], first="lift",
        kit=[("tower", dict(y=-1.25, yaw=180, pulley=1.62)), ("rope_ends", {})],
        groups={"knot": ("toward", ["bell.L", "bell.R"], (0, -1.05, 1.62), .17)},
        cables=[(("room", (0, -1.05, 1.62)), ("knot", (0, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.L", (.02, 0, 0)), .011), (("knot", (0, 0, 0)), ("bell.R", (.02, 0, 0)), .011)],
        body=standing(hips=(0, .1, .945), tilt=-3, protract=Move(10, -14), feet={"L": dict(at=(.13, -.07), yaw=6), "R": dict(at=(.13, .16), yaw=10)}),
        # hands finish beside the ears, elbows high and wide
        hands=bells(Move((.05, -.45, 1.575), (.23, -.09, 1.65), via=(.17, -.3, 1.62)), Move((1, .0, -.35), (1, .35, -.3)), Move((-.35, .8, .3), (-.75, .15, .55)), frm="room", radius=.013, cock=0),
        expect=[("elbow range", 50, 100), ("trunk still", 2)]),
    "Upright row, cable": dict(
        view="front", muscles=["delts"], secondary=["traps"], first="lift",
        kit=[("tower", dict(y=-.75, yaw=180, pulley=.2, tall=.26, stack=False)), ("cable_bar", dict(half=.32))],
        cables=[(("room", (0, -.55, .2)), ("bar", (0, 0, 0)), .004)],
        body=standing(elevate=Move(-2, 14)),
        hands=bar(Move((.26, -.19, .81), (.26, -.2, 1.26)), Move((1, .15, .1), (1, -.05, .3)), frm="room", cock=-4, pinned=True), bend=48,
        expect=[("level", "elbow_at", .14), ("elbow range", 40, 100), ("trunk still", 2)]),
    "Shrug, dumbbell": dict(
        view="front", muscles=["traps"], secondary=[], first="lift", kit=TWO_BELLS,
        body=standing(elevate=Move(-6, 30), protract=0, neck=dict(flex=2)),
        hands=bells((.045, -.03, -.622), (.4, 1, 0), AHEAD, cock=0),
        expect=[("travels", "shoulder", .075), ("elbow range", 25, 5), ("trunk still", 2)]),
    # ---- body weight ----
    "Push-up": dict(
        view="side", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower", kit=[],
        body=dict(hips=Move(plank_line(.70, 58, 19.5), plank_line(.70, 70, 4)), tilt=Move(70.5, 86), spine=dict(lumbar=0, thoracic=0), neck=dict(flex=-14), protract=Move(8, -12),
                  feet=dict(ball=(.09, .70, 0), pitch=Move(58, 70), knee=(0, -.2, -1))),
        hands={"on": None, "from": "room", "at": (.27, -.50, .045), "fingers": (-.08, -1, 0), "palm": (0, 0, -1), "elbow": Move((.6, 1, .1), (.75, 1, .5)), "close": 0},
        expect=[("straight", 6), ("elbow range", 30, 85)]),
    "Plank (seconds as reps)": dict(
        view="side", muscles=["abs"], secondary=[], cycle=4, kit=[],
        body=dict(hips=lambda s: (0, plank_line(.70, 68, 5)[1], plank_line(.70, 68, 5)[2] + wave(s, .004)), tilt=85, spine=lambda s: dict(lumbar=0, thoracic=wave(s, 1.5)), neck=dict(flex=-12), protract=6,
                  feet=dict(ball=(.09, .70, 0), pitch=68, knee=(0, -.2, -1))),
        # forearms flat, elbows under the shoulders
        hands={"on": None, "from": "room", "at": (.15, -.80, .055), "fingers": (-.12, -1, 0), "palm": (-1, 0, -.12), "elbow": (.3, .4, -1), "close": .8},
        expect=[("straight", 8)]),
    "Dip": dict(
        view="side", muscles=["pectorals"], secondary=["triceps", "delts"], first="lower", kit=[("dip_bars", dict(z=1.12))],
        body=dict(hips=Move((0, .09, 1.315), (0, .17, 1.03)), tilt=Move(9, 27), spine=dict(lumbar=2, thoracic=4), neck=dict(flex=-8), elevate=Move(-8, 6), protract=4, feet=tucked()),
        hands=grips((.27, 0, 1.12), Move((.35, 1, .1), (.3, 1, .35)), AHEAD, radius=.019, cock=10), planted=None,
        expect=[("elbow range", 30, 85), ("travels", "shoulder", .22)]),
    "Dip, assisted": dict(
        view="side", muscles=["pectorals"], secondary=["triceps", "delts"], first="lower",
        groups={"pad": ("slide", Move((0, 0, 0), (0, 0, -.285)))},
        kit=[("dip_bars", dict(z=1.12, front=-.3)), ("tower", dict(y=-.62, yaw=180, pulley=1.9, tall=2.0, arm=.12)), ("knee_pad", dict(y=.16, z=.83, size=(.4, .36)))],
        body=dict(hips=Move((0, .09, 1.315), (0, .17, 1.03)), tilt=Move(9, 27), spine=dict(lumbar=2, thoracic=4), neck=dict(flex=-8), elevate=Move(-8, 6), protract=4, feet=tucked(.44, -.37, 80)),
        hands=grips((.27, 0, 1.12), Move((.35, 1, .1), (.3, 1, .35)), AHEAD, radius=.019, cock=10), planted=None,
        expect=[("elbow range", 30, 85), ("travels", "shoulder", .22)]),
    "Pull-up": dict(
        view="rear34", muscles=["lats"], secondary=["upper back", "biceps"], first="lift", kit=[("pullup_rig", dict(z=2.1))],
        body=dict(hips=(0, 0, 1), shoulders=Move((.04, 1.45), (.155, 1.955)), tilt=Move(-2, -14), spine=dict(lumbar=-6, thoracic=-4), neck=dict(flex=-4), elevate=Move(14, -6), protract=Move(4, -12), feet=tucked(.3, -.66, 60)),
        hands=grips((.35, 0, 2.1), Move((1, .1, -.5), (1, .15, -1)), IN, radius=.016, cock=0), planted=None,
        expect=[("chin over", 2.1), ("elbow range", 30, 110)]),
    "Pull-up, assisted": dict(
        view="rear34", muscles=["lats"], secondary=["upper back", "biceps"], first="lift",
        groups={"pad": ("slide", Move((0, 0, 0), (0, .1, .5)))},
        kit=[("pullup_rig", dict(z=2.1)), ("tower", dict(y=-.6, yaw=180, pulley=1.9, tall=2.02, arm=.12)), ("knee_pad", dict(y=.16, z=.495, size=(.4, .36)))],
        body=dict(hips=(0, 0, 1), shoulders=Move((.04, 1.45), (.155, 1.955)), tilt=Move(-2, -10), spine=dict(lumbar=-6, thoracic=-4), neck=dict(flex=-4), elevate=Move(14, -6), protract=Move(4, -12), feet=tucked(.44, -.37, 80)),
        hands=grips((.35, 0, 2.1), Move((1, .1, -.5), (1, .15, -1)), IN, radius=.016, cock=0), planted=None,
        expect=[("chin over", 2.1), ("elbow range", 30, 110)]),
    "Pull-up, weighted": dict(
        view="rear34", muscles=["lats"], secondary=["upper back", "biceps"], first="lift",
        groups={"belt": ("on", "root", (0, -.15, .99))}, kit=[("pullup_rig", dict(z=2.1)), ("belt_plate", {})],
        body=dict(hips=(0, 0, 1), shoulders=Move((.04, 1.45), (.155, 1.955)), tilt=Move(-2, -14), spine=dict(lumbar=-6, thoracic=-4), neck=dict(flex=-4), elevate=Move(14, -6), protract=Move(4, -12), feet=tucked(.3, -.66, 60)),
        hands=grips((.35, 0, 2.1), Move((1, .1, -.5), (1, .15, -1)), IN, radius=.016, cock=0), planted=None,
        expect=[("chin over", 2.1), ("elbow range", 30, 110)]),
    "Chin-up": dict(
        view="front34", muscles=["lats"], secondary=["biceps"], first="lift", kit=[("pullup_rig", dict(z=2.1))],
        body=dict(hips=(0, 0, 1), shoulders=Move((.04, 1.435), (.185, 1.955)), tilt=Move(-2, -14), spine=dict(lumbar=-6, thoracic=-4), neck=dict(flex=-4), elevate=Move(14, -6), protract=Move(4, -10), feet=tucked(.3, -.66, 60)),
        hands=grips((.2, 0, 2.1), Move((.3, -1, -.4), (.35, -1, -1)), OUT, radius=.016, cock=0), planted=None,
        expect=[("chin over", 2.1), ("elbow range", 25, 110)]),
    "Hanging leg raise": dict(
        view="side", muscles=["abs"], secondary=[], first="lift", kit=[("pullup_rig", dict(z=2.1, back=.62))],
        body=dict(hips=(0, 0, 1), shoulders=Move((.02, 1.49), (.06, 1.49)), tilt=Move(0, -16), spine=dict(lumbar=Move(-4, 22), thoracic=Move(-2, 6)), neck=dict(flex=Move(0, 10)), elevate=14, protract=0,
                  feet={"from": "hips", "at": Move((.08, -.04), (.08, -.86), via=(.08, -.61)), "lift": Move(-.884 - .074, .1 - .074, via=-.62 - .074), "pitch": Move(35, -65), "knee": Move((0, -1, .2), (0, 0, 1))}),
        hands=grips((.27, 0, 2.1), (1, .3, -.5), IN, radius=.016, cock=0), planted=None,
        expect=[("leg range", "hip", 15, 80), ("travels", "ankle", .8)]),
    "Ab wheel rollout": dict(
        view="side", muscles=["abs"], secondary=[], first="lower", kit=[("wheel", {})],
        body=dict(hips=Move((0, .10, .49), (0, -.235, .315), via=(0, -.09, .445)), tilt=Move(56, 82), spine=dict(lumbar=Move(16, -2), thoracic=Move(14, 0)), neck=dict(flex=Move(4, -10)), protract=Move(6, 0), elevate=Move(0, 6),
                  feet=dict(at=(.1, .56), lift=.0, pitch=82, knee=(0, -.3, -1))),
        hands=bar(Move((.172, -.68, .095), (.172, -1.235, .095)), (1, .2, .1), frm="room", cock=-4, pinned=True), planted="fixed",
        expect=[("travels", "hands", .5), ("travels", "hips", .3)]),
    "Russian twist": dict(
        view="front34", muscles=["abs"], secondary=[], cycle=3, telling=1, kit=[("ball", {})],
        groups={"chest": ("on", "spine01", (0, 0, 1.42), True)},
        # leaning back, feet off the floor, hips still while shoulders and bell go from side to side
        body=lambda s: dict(hips=(0, .1, .11), tilt=-38, spine=dict(lumbar=16, thoracic=12, twist=wave(s, 48)), neck=dict(flex=8, twist=-wave(s, 26)), protract=8, elevate=0,
                            rests=[("seat", (0, 0, 0), UP, .012)], feet=dict(at=(.08, -.66), lift=.2, pitch=-34, yaw=4, knee=(.12, -.3, 1))),
        hands={"on": "bar", "free": True, "from": "chest", "at": (.162, -.31, -.02), "fingers": (-.12, -1, .1), "palm": IN, "elbow": (1, .3, -.6), "carried": True, "close": .25, "lead": .1},
        planted="fixed", expect=[]),
    # ---- deadlifts and rows ----
    "Deadlift, barbell": dict(
        view="side", muscles=["glutes"], secondary=["hamstrings", "spine"], first="lift", still=1, kit=[("barbell", dict(plates=((.225, .05), (.225, .05))))],
        body=dict(hips=(0, .2, .6), shoulders=Move((-.17, .858), (.0, 1.405), via=(-.18, 1.125)), tilt=Move(65, 0, via=46), spine=dict(lumbar=Move(-2, -4), thoracic=Move(2, -2)), neck=dict(flex=Move(-22, 2)), protract=Move(6, -4), elevate=-2,
                  feet=dict(at=(.115, .015), yaw=10)),
        hands=bar(Move((.275, -.13, .226), (.275, -.15, .79), via=(.275, -.152, .52)), (.7, 1, 0), frm="room", cock=0),
        contact=.013,          # the bar brushes the legs, as it should
        expect=[("over midfoot", .115), ("elbow range", 25, 0), ("leg range", "knee", 28, 80)]),
    "Romanian deadlift, barbell": dict(
        view="side", muscles=["hamstrings"], secondary=["glutes", "spine"], first="lower", kit=[("barbell", dict(plates=((.19, .045),)))],
        body=dict(hips=(0, .2, .9), shoulders=Move((.0, 1.405), (-.19, 1.055), via=(-.125, 1.265)), tilt=Move(0, 72, via=34), spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=Move(2, -24)), protract=Move(-4, 5), elevate=-2,
                  feet=dict(at=(.115, .015), yaw=8)),
        hands=bar(Move((.275, -.15, .79), (.275, -.14, .425), via=(.275, -.155, .66)), (.7, 1, 0), frm="room", cock=0),
        contact=.013,          # the bar brushes the legs, as it should
        expect=[("over midfoot", .13), ("elbow range", 25, 0), ("leg range", "hip", 15, 70)]),
    "Romanian deadlift, dumbbell": dict(
        view="side", muscles=["hamstrings"], secondary=["glutes", "spine"], first="lower", kit=TWO_BELLS,
        body=dict(hips=(0, .2, .9), shoulders=Move((-.04, 1.405), (-.225, 1.04), via=(-.165, 1.265)), tilt=Move(0, 74, via=34), spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=Move(2, -24)), protract=Move(-4, 5), elevate=-2,
                  feet=dict(at=(.115, .015), yaw=8)),
        hands=bells(Move((.19, -.255, .81), (.19, -.24, .435), via=(.19, -.255, .67)), (.7, 1, 0), IN, frm="room", cock=0),
        expect=[("elbow range", 25, 0), ("leg range", "hip", 15, 70)]),
    "Bent-over row, barbell": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], first="lift", kit=[("barbell", dict(plates=((.19, .045),)))],
        body=standing(hips=(0, .17, .86), tilt=48, spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-16), protract=Move(8, -14), feet=dict(at=(.135, .01), yaw=9)),
        hands=bar(Move((.3, .02, -.615), (.3, .095, -.327), via=(.3, .035, -.46)), Move((.6, 1, .3), (.45, 1, .6)), cock=0),
        expect=[("touch", "bar", "torso", .035), ("trunk still", 2), ("elbow range", 30, 85), ("over midfoot", .12)]),
    "One-arm row, dumbbell": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], sides="R", first="lift",
        kit=[("flat_bench", dict(place=dict(x=.17, y=.18), head=.42, foot=-.72, width=.27)), ("dumbbell", dict(group="bell.R"))],
        # left knee and hand on the bench, the right arm rows
        body=dict(hips=(0, .24, .905), tilt=76, spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-18), elevate=0, protract=0,
                  feet={"L": dict(at=(.15, .55), lift=.535, pitch=84, knee=(0, -.6, -1)), "R": dict(at=(.19, .42), yaw=12)}),
        hands={"on": None, "from": "room", "at": (.17, -.29, .518), "fingers": (0, -1, 0), "palm": (0, 0, -1), "elbow": (.8, 1, 0), "close": 0,
               "R": {"on": "bells", "from": "shoulder", "fingers": None, "palm": None, "at": Move((.07, -.04, -.62), (.07, .19, -.27), via=(.07, .03, -.47)), "along": AHEAD, "elbow": Move((.4, 1, 0), (.12, 1, .75)), "radius": .016, "cock": 0, "close": 1.0}},
        planted="fixed", expect=[("trunk still", 2), ("travels", "hands", .35)]),
    "Seated row, cable": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], first="lift", still=1,
        kit=[("tower", dict(y=-1.2, yaw=180, pulley=.78, tall=1.5)), ("slabs", dict(pads=[((0, -.2, .4), (0, .28, .4), .32, .07, UP)])), ("posts", dict(ends=[((0, .04, .3), (0, .04, .03)), ((0, .25, .04), (0, -1.2, .04))])),
             plates(-.715, .175, -62), ("close_handle", dict(upright=True))],
        cables=[(("room", (0, -1.0, .78)), ("bar", (0, -.13, 0)), .004)],
        body=on_stool(.4, tilt=Move(5, -3), hips=.04, protract=Move(12, -16), spine=dict(lumbar=0, thoracic=Move(4, -4)),
                      feet=dict(at=(.115, -.715), lift=.175, pitch=-62, yaw=3, knee=(.12, -.2, 1))),
        hands=bar(Move((.075, -.665, .86), (.075, -.21, .76)), Move((.4, .6, -1), (.3, 1, -.25)), UP, "room", cock=0), planted="fixed",
        expect=[("elbow range", 34, 85), ("trunk still", 18)]),
    "Row, machine": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], first="lift", still=1,
        groups={"arm": ("turn", (0, -.62, .32), X, Move(25, -10))},
        kit=[("slabs", dict(pads=[((0, -.18, .5), (0, .2, .5), .34, .07, UP), ((0, -.225, .82), (0, -.225, 1.16), .24, .07, (0, 1, 0))])), ("weights", dict(y=-1.0, tall=1.5)),
             ("posts", dict(ends=[((0, .0, .4), (0, .0, .03)), ((0, .2, .04), (0, -1.0, .04)), ((0, -.33, .99), (0, -.62, .99)), ((0, -.62, .99), (0, -.62, .04)), ((-.35, -.62, .32), (.35, -.62, .32))])),
             ("lever", dict(group="arm", pivot=(0, -.62, .32), hand=(0, -.44, .96), x=.36, grip=(.24, .36), along="z"))],
        body=on_stool(.5, tilt=4, hips=.03, spine=dict(lumbar=-4, thoracic=2), protract=Move(14, -16), rests=[("seat", (0, 0, .5), UP, .018), ("front", (0, -.225, 1), (0, 1, 0), .012)], feet=dict(at=(.22, -.36), yaw=14, knee=(.3, -1, .8))),
        hands=grips((.24, -.44, .96), Move((.5, .5, -1), (.4, 1, -.35)), UP, "arm", cock=0),
        expect=[("elbow range", 50, 85), ("trunk still", 3)]),
    "T-bar row": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], first="lift", still=1,
        groups={"bar": ("turn", (0, .98, .04), X, Move(-21, -32.5))}, kit=[("tbar", dict(pivot=(0, .98, .04), grip_y=-.27, plates_y=-.62))],
        body=standing(hips=(0, .2, .82), tilt=46, spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-16), protract=Move(8, -14), feet=dict(at=(.2, .02), yaw=14, knee=(.35, -1, .3))),
        hands=dict(grips((.09, -.27, .075), Move((.4, .9, .3), (.35, 1, .6)), AHEAD, "bar", radius=.014, cock=0)),
        expect=[("trunk still", 2), ("elbow range", 45, 85)]),
    "Lat pulldown, close grip": dict(
        view="side", muscles=["lats"], secondary=["upper back", "biceps"], first="lift",
        kit=[("tower", dict(y=-.75, yaw=180, pulley=2.05, arm=.42, base=.1)), ("slabs", dict(pads=[((0, -.2, .48), (0, .2, .48), .34, .07, UP)])), ("posts", dict(ends=[((0, 0, .38), (0, 0, .03)), ((0, .2, .04), (0, -.75, .04)), ((0, -.75, .62), (0, -.3, .62)), ((0, -.3, .62), (0, -.3, .04))])),
             ("rollers", dict(group="room", ends=[((-.27, -.3, .745), (.27, -.3, .745), .05)])), ("close_handle", {})],
        cables=[(("room", (0, -.33, 2.05)), ("bar", (0, 0, .13)), .004)],
        body=on_stool(hips=.03, tilt=Move(-3, -13), elevate=Move(12, -6), protract=Move(4, -14), spine=dict(lumbar=-4, thoracic=Move(0, -6))),
        hands=bar(Move((.075, -.19, 1.655), (.075, -.17, 1.12)), Move((.6, -.8, -.5), (.35, .15, -1)), (0, 1, 0), "room", cock=0),
        expect=[("elbow range", 35, 85), ("trunk still", 18)]),
    "Lat pulldown, cable": dict(
        view="rear34", muscles=["lats"], secondary=["upper back", "biceps"], first="lift",
        kit=[("tower", dict(y=-.75, yaw=180, pulley=2.05, arm=.42, base=.1)), ("slabs", dict(pads=[((0, -.2, .48), (0, .2, .48), .34, .07, UP)])), ("posts", dict(ends=[((0, 0, .38), (0, 0, .03)), ((0, .2, .04), (0, -.75, .04)), ((0, -.75, .62), (0, -.3, .62)), ((0, -.3, .62), (0, -.3, .04))])),
             ("rollers", dict(group="room", ends=[((-.27, -.3, .745), (.27, -.3, .745), .05)])), ("cable_bar", dict(half=.56, bend=.44, drop=.08))],
        cables=[(("room", (0, -.33, 2.05)), ("bar", (0, 0, .05)), .004)],
        body=on_stool(hips=.03, tilt=Move(-3, -12), elevate=Move(14, -6), protract=Move(4, -14), spine=dict(lumbar=-4, thoracic=Move(0, -6))),
        hands=bar(Move((.37, -.15, 1.66), (.37, -.155, 1.135)), Move((1, .1, -.5), (1, .25, -1)), IN, "room", cock=0),
        expect=[("elbow range", 40, 95), ("trunk still", 18)]),
    "Back extension": dict(
        view="side", muscles=["spine"], secondary=["glutes"], first="lower", kit=[("roman_chair", {})],
        body=dict(hips=(0, 0, .98), tilt=Move(47, 122), spine=dict(lumbar=Move(-4, 14), thoracic=Move(0, 10)), neck=dict(flex=Move(-4, 6)), protract=4, elevate=0,
                  feet=dict(at=(.1, .625), lift=.352 - .074, pitch=42, yaw=6, knee=(0, -1, -1))),
        # finger tips by the ears
        groups={"skull": ("on", "head", (0, -.05, 1.68), True)},
        hands={"on": None, "from": "skull", "at": (.17, .0, -.1), "fingers": (-.25, .3, 1), "palm": (-1, .2, -.1), "elbow": (1, -.2, -.4), "close": .2, "carried": True},
        planted="fixed", expect=[("leg range", "hip", 20, 60), ("straight", 14, "start")]),
    # ---- squats and leg machines ----
    "Back squat, barbell": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        groups={"bar": ("on", "spine01", (0, .098, 1.475))}, kit=[("press_rack", dict(y=-.62, hook=1.36, tall=1.75, x=.52)), ("barbell", dict(plates=((.19, .045),)))],
        body=dict(hips=Move((0, 0, .945), (0, .1, .43)), over=("spine01", (0, .098, 1.475), -.04), tilt=Move(5, 38), spine=dict(lumbar=-6, thoracic=-4), neck=dict(flex=Move(0, -20)), protract=-14, elevate=2,
                  feet=dict(at=(.18, .01), yaw=20, knee=(.42, -1, .4))),
        hands=grips((.42, 0, 0), (1, .5, -1), IN, "bar", radius=.014, cock=10),
        expect=[("over midfoot", .045), ("deep", .02), ("leg range", "knee", 20, 105)]),
    "Back squat, Smith": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        groups={"bar": ("on", "spine01", (0, .098, 1.475))}, kit=[("smith", dict(y=.1)), ("smith_bar", {})],
        body=dict(hips=Move((0, .05, .93), (0, .1, .45)), over=("spine01", (0, .098, 1.475), .1), tilt=Move(1, 21), spine=dict(lumbar=-5, thoracic=-4), neck=dict(flex=Move(0, -12)), protract=-14, elevate=2,
                  feet=dict(at=(.17, -.17), yaw=16, knee=(.36, -1, .4))),
        hands=grips((.42, 0, 0), (1, .5, -1), IN, "bar", radius=.014, cock=10),
        expect=[("on rails",), ("deep", .05), ("leg range", "knee", 25, 95)]),
    "Front squat, barbell": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        groups={"bar": ("on", "spine01", (0, -.128, 1.492))}, kit=[("press_rack", dict(y=-.72, hook=1.36, tall=1.75, x=.52)), ("barbell", dict(plates=((.19, .045),)))],
        body=dict(hips=Move((0, 0, .945), (0, .08, .42)), over=("spine01", (0, -.128, 1.492), -.085), tilt=Move(0, 20), spine=dict(lumbar=-5, thoracic=-5), neck=dict(flex=Move(0, -8)), protract=10, elevate=8,
                  feet=dict(at=(.18, .01), yaw=20, knee=(.42, -1, .4))),
        # elbows high, the bar on the shoulders and only the fingers hooked under it
        hands={"on": None, "from": "bar", "at": (.3, -.05, -.02), "fingers": (.35, .75, .6), "palm": (0, -.6, .8), "elbow": (.15, -1, -.2), "close": .5},
        expect=[("over midfoot", .035), ("deep", .02), ("leg range", "knee", 25, 105)]),
    "Goblet squat": dict(
        view="front34", muscles=["quads"], secondary=["glutes"], first="lower", kit=[("upright_bell", {})],
        body=dict(hips=Move((0, .0, .945), (0, .17, .41)), tilt=Move(1, 24), spine=dict(lumbar=-5, thoracic=-2), neck=dict(flex=Move(0, -10)), protract=6, elevate=0,
                  feet=dict(at=(.2, .01), yaw=26, knee=(.62, -1, .4))),
        # palms cup the upper head, held against the chest
        hands={"on": "bar", "free": True, "from": "shoulders", "at": (.112, -.205, -.13), "fingers": (-.05, -.25, 1), "palm": IN, "elbow": (.5, -.1, -1), "close": .1, "lead": .085},
        expect=[("deep", .02), ("leg range", "knee", 20, 105)]),
    "Leg press": leg_press(),
    "Hack squat, machine": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        groups={"sled": ("slide", Move((0, 0, 0), HACK * -.43))}, kit=[("hack_squat", dict(rail=tuple(HACK)))],
        body=dict(hips=Move((0, .03, 1.03), np.array([0, .03, 1.03]) - HACK * .43), tilt=-28, spine=dict(lumbar=0, thoracic=0), neck=dict(flex=10), protract=-4, elevate=0,
                  feet=dict(at=(.16, -.43), lift=.2, pitch=-30, yaw=10, knee=(.25, -1, .5))),
        hands=grips((.31, -.05, 1.40), (1, .3, -.5), tuple(HACK), "sled", radius=.015, cock=0), planted="fixed",
        expect=[("leg range", "knee", 38, 95), ("trunk still", 1)]),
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
             ("shin_arm", dict(pivot=(0, .29, .665), length=.4, front=False, along=(0, 1, 0), x=.24)), ("side_grips", dict(y=-.8, z=.47, x=.2, across=True))],
        body=dict(hips=(0, -.14, .66), tilt=88, spine=dict(lumbar=-2, thoracic=-2), neck=dict(flex=-10), protract=4, elevate=8,
                  rests=[("front", (0, 0, .55), UP, .012), ("belly", (0, 0, .55), UP, .012)],
                  feet={"from": "arm", "at": (.13, .29 + .453), "lift": .665 - .074, "pitch": 82, "yaw": 0, "knee": (0, 0, -1)}),
        hands=grips((.2, -.8, .47), (1, .3, -.1), IN, radius=.015, cock=0), planted="fixed",
        expect=[("leg range", "knee", 15, 95), ("trunk still", 1)]),
    "Hip abduction, machine": dict(
        view="front34", muscles=["abductors"], secondary=[], first="lift", still=2,
        groups={"arm.*": ("turn", (.112, -.12, 0), UP, Move(-3, 40))},
        kit=[("seat", dict(z=.5, back=82, depth=.42)), ("weights", dict(y=.62, tall=1.35)), ("side_grips", dict(y=.09, z=.5, x=.24)), ("knee_arms", dict(pivot=(.235, -.12, 0), reach=.42, z=.62)), ("foot_rests", dict(pivot=(.112, -.12), reach=.45, z=.155))],
        body=seated(back=82, feet={"from": "arm.*", "at": (.115, -.57), "lift": .172, "pitch": -4, "yaw": 2, "knee": (0, -1, 1)}),
        hands=holding(.09, .5, .24), planted="fixed", expect=[("travels", "knee", .28), ("trunk still", 1)]),
    "Hip thrust, barbell": dict(
        view="side", muscles=["glutes"], secondary=["hamstrings"], first="lift",
        groups={"bar": ("on", "root", (0, -.19, 1.045))},
        kit=[("flat_bench", dict(place=dict(yaw=90, y=.3), head=.55, foot=-.55, top=.4, width=.32)), ("barbell", dict(plates=((.19, .045),))), ("bar_pad", {})],
        body=dict(hips=(0, -.4, .3), shoulders=Move((.13, .53), (.165, .5)), tilt=Move(-54, -88), spine=dict(lumbar=Move(2, -2), thoracic=Move(6, 4)), neck=dict(flex=Move(18, 26)), protract=-4, elevate=0,
                  feet=dict(at=(.17, -.755), yaw=12, knee=(.2, -1, 1))),
        hands=grips((.33, 0, 0), (1, .5, -.5), IN, "bar", radius=.014, cock=0),
        contact=.013,          # the bar brushes the legs, as it should
        expect=[("travels", "hips", .17), ("leg range", "hip", 20, 50)]),
    "Standing calf raise": dict(
        view="side", muscles=["calves"], secondary=[], first="lift",
        groups={"yoke": ("on", "spine01", (0, 0, 1.42))}, kit=[("calf_machine", {})],
        body=dict(hips=(0, 0, 1.1), leg=.884, tilt=0, spine=dict(lumbar=-3, thoracic=0), neck=dict(flex=2), protract=0, elevate=0,
                  feet=dict(ball=(.12, -.1, .16), pitch=Move(-16, 38), yaw=4)),
        hands=grips((.27, -.22, .02), (.6, .5, -1), (0, .25, 1), "yoke", radius=.015, cock=0), planted="fixed",
        expect=[("travels", "ankle", .1), ("leg range", "knee", 15, 0)]),
    "Seated calf raise": dict(
        view="side", muscles=["calves"], secondary=[], first="lift",
        groups={"arm": ("turn", (0, -.95, .57), X, Move(-3.5, 7))}, kit=[("seated_calf", {})],
        body=on_stool(.5, hips=.04, spine=dict(lumbar=-3, thoracic=2), feet=dict(ball=(.12, -.53, .14), pitch=Move(-14, 34), yaw=3, knee=(0, -1, 1))),
        hands=grips((.2, -.44, .885), (.8, .6, -.6), IN, "arm", radius=.015, cock=0), planted="fixed",
        expect=[("travels", "ankle", .09), ("trunk still", 1)]),
    "Bulgarian split squat": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower",
        kit=[("flat_bench", dict(place=dict(yaw=90, y=.78), head=.45, foot=-.45, top=.43, width=.29)), *TWO_BELLS],
        # the right leg works, the left foot rests on the bench behind
        body=dict(hips=Move((0, .08, .92), (0, .16, .53)), tilt=Move(5, 15), spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=Move(2, -6)), protract=-4, elevate=-2,
                  feet={"R": dict(at=(.09, -.04), yaw=5), "L": dict(ball=(.1, .77, .43), pitch=Move(83, 91), yaw=0, knee=(.05, -1, -.6))}),
        hands=bells((.05, -.0, -.62), (.4, 1, 0), AHEAD, cock=0), planted="fixed",
        expect=[("leg range", "knee", 35, 90), ("elbow range", 25, 5)]),
    "Walking lunge, dumbbell": dict(
        view="side", muscles=["quads"], secondary=["glutes"], cycle=4, telling=1, kit=TWO_BELLS, body=lunge,
        hands=bells((.06, .0, -.62), (.4, 1, 0), AHEAD, cock=0), planted=None, moments=(0, .125, .25, .5, .75),
        expect=[("leg range", "knee", 25, 80), ("elbow range", 25, 5)]),
    "Kettlebell swing": dict(
        view="side", muscles=["glutes"], secondary=["hamstrings"], first="lift", tempo=(11, 0, 13, 0), kit=[("kettlebell", {})],
        # the hips throw the bell; the arms only guide it
        body=dict(hips=Move((0, .25, .80), (0, .0, .95), via=(0, .03, .935)), tilt=Move(62, -2, via=12), spine=dict(lumbar=-4, thoracic=Move(3, -2)), neck=dict(flex=Move(-26, 2)), protract=Move(6, 8), elevate=-2,
                  feet=dict(at=(.2, .01), yaw=16, knee=(.35, -1, .3))),
        hands=dict(bar(Arc((-.158, -.02, .0), (0, 0, -1), (0, -1, 0), .59, -16, 86), (.9, .3, -.3), IN, turn=Move(16, -86), free=True, radius=.015, cock=-4), **{"from": "shoulder"}),
        expect=[("elbow range", 30, 3), ("travels", "hands", .7)]),
    "Farmer's carry": dict(
        view="front34", muscles=["forearms"], secondary=["traps"], cycle=1.07, kit=[("dumbbell", dict(group="bell.L", r=.085, head=.1)), ("dumbbell", dict(group="bell.R", r=.085, head=.1))],
        body=lambda s: dict(hips=(wave(s, .012, .0), 0, .932 + .012 * math.cos(4 * math.pi * (s - .3))), tilt=2, yaw=wave(s, 4, .25), spine=dict(lumbar=-3, twist=-wave(s, 6, .25)), neck=dict(flex=0), protract=-6, elevate=2,
                            feet={"L": gait_foot(s, .21, .07, .6), "R": gait_foot(s + .5, .21, .07, .6)}),
        hands=bells((.085, -.01, -.618), (.4, 1, 0), AHEAD, cock=0), planted=None, expect=[("elbow range", 25, 0)]),
    # ---- arms ----
    "Bicep curl, barbell": dict(
        view="front34", muscles=["biceps"], secondary=[], first="lift", kit=[("barbell", dict(plates=((.15, .045),), length=1.9))], body=standing(),
        hands=bar(Arc((.25, -.02, -.25), (0, 0, -1), AHEAD, .355, 24, 128), (.02, .015, -.25), OUT, cock=0, pinned=True),
        expect=[("still", "elbow_at", .07), ("elbow range", 35, 115)]),
    "Bicep curl, dumbbell": dict(
        view="front34", muscles=["biceps"], secondary=[], first="lift", kit=TWO_BELLS, body=standing(),
        # thumbs ahead at the bottom, palms up by half way
        hands=bells(Arc((.09, .01, -.25), (0, 0, -1), AHEAD, .358, 12, 128), (.085, .012, -.25), Move((.05, -1, 0), (1, -.1, .1), via=(.75, -.75, .1)), cock=0),
        expect=[("still", "elbow_at", .07), ("elbow range", 35, 115)]),
    "Hammer curl, dumbbell": dict(
        view="front34", muscles=["biceps"], secondary=["forearms"], first="lift", kit=TWO_BELLS, body=standing(),
        # thumbs lead all the way up, palms facing each other, elbows pinned to the ribs
        hands=bells(Arc((.055, .015, -.25), (0, 0, -1), AHEAD, .358, 6, 132), (.075, .012, -.25), Arc((0, 0, 0), AHEAD, UP, 1, 6, 132), cock=0),
        expect=[("palms in", 20), ("still", "elbow_at", .045), ("elbow range", 30, 120)]),
    "Preacher curl": dict(
        view="side", muscles=["biceps"], secondary=[], first="lower", kit=[("preacher", dict(shoulder=(.05, 1.02))), ("ez_bar", {})],
        body=on_stool(.46, tilt=4, hips=.12, spine=dict(lumbar=2, thoracic=6), protract=16, elevate=4, neck=dict(flex=4), feet=dict(at=(.24, -.12), yaw=14, knee=(.5, -1, .8))),
        hands=bar(Arc((-.03, -.199, -.167), (0, -.766, -.643), (0, -.643, .766), .358, 118, 12), (0, -.199, -.167), OUT, "shoulder", radius=.013, cock=0, pinned=True),
        expect=[("still", "elbow_at", .05), ("elbow range", 35, 105)]),
    "Bicep curl, cable": dict(
        view="side", muscles=["biceps"], secondary=[], first="lift",
        kit=[("tower", dict(y=-1.0, yaw=180, pulley=.2)), ("cable_bar", dict(half=.25))], cables=[(("room", (0, -.8, .2)), ("bar", (0, 0, 0)), .004)],
        body=standing(tilt=-2, hips=(0, -.01, .95)),
        hands=bar(Arc((.25, -.02, -.25), (0, 0, -1), AHEAD, .355, 25, 128), (.02, .015, -.25), OUT, cock=0, pinned=True),
        expect=[("still", "elbow_at", .07), ("elbow range", 35, 115)]),
    "Triceps pushdown, cable": dict(
        view="side", muscles=["triceps"], secondary=[], first="lift",
        kit=[("tower", dict(y=-.82, yaw=180, pulley=1.98)), ("cable_bar", dict(half=.22))], cables=[(("room", (0, -.62, 1.98)), ("bar", (0, 0, .05)), .004)],
        body=standing(tilt=9, hips=(0, .05, .945), feet=dict(at=(.12, .02), yaw=8)),
        hands=bar(Arc((.17, -.03, -.245), AHEAD, (0, 0, -1), .355, -30, 70), (.02, -.0, -.25), IN, cock=0, pinned=True),
        expect=[("still", "elbow_at", .05), ("elbow range", 45, 90), ("trunk still", 1)]),
    "Overhead triceps extension, cable": dict(
        view="side", muscles=["triceps"], secondary=[], first="lift",
        kit=[("tower", dict(y=.95, yaw=0, pulley=1.95)), ("rope_ends", {})], groups={"knot": ("toward", ["bell.L", "bell.R"], (0, .75, 1.95), .16)},
        cables=[(("room", (0, .75, 1.95)), ("knot", (0, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.L", (.02, 0, 0)), .011), (("knot", (0, 0, 0)), ("bell.R", (.02, 0, 0)), .011)],
        # facing away, one foot forward, elbows high and still by the ears
        body=standing(tilt=20, hips=(0, .1, .9), spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-8), feet={"L": dict(at=(.12, -.24), yaw=4), "R": dict(at=(.12, .3), pitch=0, yaw=10)}),
        hands=bells(Arc((-.1, -.13, .28), (0, -.5, .866), (0, .866, .5), .345, 105, 14), (.03, -.13, .22), Arc((0, 0, 0), (0, -.5, .866), (0, .866, .5), 1, 195, 104), radius=.013, cock=0, pinned=True),
        expect=[("still", "elbow_at", .07), ("elbow range", 40, 95), ("trunk still", 1)]),
    # ---- trunk ----
    "Cable crunch": dict(
        view="side", muscles=["abs"], secondary=[], first="lift",
        kit=[("tower", dict(y=-1.2, yaw=180, pulley=1.9)), ("rope_ends", {})], groups={"skull": ("on", "head", (0, -.05, 1.68), True), "knot": ("toward", ["bell.L", "bell.R"], (0, -1.0, 1.9), .55)},
        cables=[(("room", (0, -1.0, 1.9)), ("knot", (0, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.L", (.02, 0, 0)), .011), (("knot", (0, 0, 0)), ("bell.R", (.02, 0, 0)), .011)],
        # hips stay where they are; the ribs curl down towards them
        body=dict(hips=(0, .08, .5), tilt=Move(16, 30), spine=dict(lumbar=Move(-4, 44), thoracic=Move(2, 40)), neck=dict(flex=Move(6, 12)), protract=8, elevate=6,
                  feet=dict(at=(.1, .5), lift=-.0, pitch=84, knee=(0, -.6, -1))),
        hands=bells((.135, -.17, .22), (.7, -.6, -1), (0, .9, -.5), frm="skull", radius=.013, cock=0, carried=True, pinned=True), planted="fixed",
        expect=[("travels", "shoulder", .25)]),
    # ---- cardio ----
    "Rowing machine": dict(
        view="side", muscles=[], secondary=[], cycle=2.6, telling=2, kit=[("rower", {}), plates(-.645, .145, -48), ("cable_bar", dict(half=.27))],
        groups={"seat": ("slide", lambda s: (0, ROW_HIP(s)[1], 0))}, cables=[(("room", (0, -1.0, .6)), ("bar", (0, 0, 0)), .004)],
        body=lambda s: dict(hips=ROW_HIP(s), tilt=ROW_TILT(s), spine=dict(lumbar=8 - 8 * row_stroke(s)[1], thoracic=8 - 10 * row_stroke(s)[1]), neck=dict(flex=-8 + 10 * row_stroke(s)[1]), protract=10 - 22 * row_stroke(s)[2], elevate=0,
                            rests=[("seat", (0, 0, .39), UP, .015)], feet=dict(at=(.11, -.645), lift=.145, pitch=-48, yaw=3, knee=(.1, -.2, 1))),
        hands=bar(row_hands, lambda s: (.55, .4 + .6 * row_stroke(s)[2], -.9 + .3 * row_stroke(s)[2]), IN, "room", cock=0), planted="fixed",
        expect=[("leg range", "knee", 35, 100), ("elbow range", 50, 80)]),
    "Exercise bike": dict(
        view="side", muscles=[], secondary=[], cycle=1.0, kit=[("bike", dict(saddle=(0, .16, 1.02)))],
        groups={"crank": ("turn", (0, -.12, .36), X, lambda s: 180 + 360 * s), "pedal.L": ("slide", bike), "pedal.R": ("slide", lambda s: bike(s + .5))},
        body=lambda s: dict(hips=(wave(s, .006), .13, 1.1), tilt=36, spine=dict(lumbar=10, thoracic=10), neck=dict(flex=-26), protract=6, elevate=2,
                            rests=[("seat", (0, 0, 1.02), UP, .02)], feet={"L": pedal_foot(s), "R": pedal_foot(s + .5)}),
        hands=grips((.21, -.6, 1.12), (.6, .3, -1), IN, radius=.016, cock=6), planted=None,
        expect=[("leg range", "knee", 52, 95), ("trunk still", 2)]),
    "Treadmill": dict(
        view="side", muscles=[], secondary=[], cycle=.734, kit=[("treadmill", {})], groups={"belt": ("slide", lambda s: (0, .3 * ((s * 4.5 + .0) % 1), 0))},
        body=run, hands={"on": None, "from": "shoulder", "at": lambda s: running_arm(s, .55), "along": (-.2, -.3, 1), "loose": True, "radius": .02, "cock": 0, "elbow": (.35, 1, -.4), "close": .9,
                         "R": {"at": lambda s: running_arm(s, .05)}},
        quick=1.9, planted=None, expect=[("leg range", "knee", 35, 70)]),
    # ---- added: more presses, rows and hinges ----
    "Bench press, Smith": dict(
        view="front34", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower",
        kit=[("flat_bench", {}), ("smith", dict(y=-.11)), ("smith_bar", {})], body=lying(),
        hands=bar(Move((.38, -.11, 1.12), (.38, -.11, .708)), Move((.75, -.55, -.5), (.62, -.42, -1)), frm="room", cock=14),
        expect=[("touch", "bar", "torso", .025), ("on rails",), ("elbow range", 25, 85)]),
    "Incline chest press, machine": dict(
        view="front34", muscles=["pectorals"], secondary=["delts", "triceps"], first="lift",
        groups={"arm": ("turn", (0, -.1, 1.82), X, Move(0, -23))},
        kit=[("seat", dict(z=.5, back=66)), ("weights", dict(y=.66, tall=1.85)), ("posts", dict(ends=[((s * .43, .66, .03), (s * .43, .66, 1.82)) for s in (1, -1)] + [((s * .43, .66, 1.82), (s * .43, -.1, 1.82)) for s in (1, -1)] + [((-.43, .66, 1.82), (.43, .66, 1.82)), ((-.43, .66, .05), (.43, .66, .05))])),
             ("lever", dict(group="arm", pivot=(0, -.1, 1.82), hand=(0, -.2, 1.05), grip=(.2, .38)))],
        body=seated(back=66),
        hands=grips((.29, -.2, 1.05), Move((1, .7, -.75), (1, .3, -.7)), IN, "arm", cock=10),
        expect=[("elbow range", 35, 100), ("trunk still", 2)]),
    "Incline chest fly, dumbbell": dict(
        view="front34", muscles=["pectorals"], secondary=["delts"], first="lower",
        kit=[("angled_bench", dict(angle=30)), *TWO_BELLS], body=inclined(),
        hands=bells(Arc((0, -.03, 0), UP, OUT, .605, -7, 88), Move((1, -.2, -.1), (0, -.1, -1)), (0, 1, 0), cock=8),
        expect=[("fixed elbow", 15, 45, 8), ("level", "elbow_at", .09)]),
    "Chest-supported row, dumbbell": dict(
        view="side", muscles=["upper back"], secondary=["lats", "biceps"], first="lift",
        kit=[("slabs", dict(pads=[((0, -.04, .745), (0, -.36, 1.02), .26, .07, (0, .65, .76))])), ("posts", dict(ends=[((0, -.14, .76), (0, -.14, .04)), ((0, .25, .04), (0, -.55, .04)), ((-.25, .2, .04), (.25, .2, .04)), ((-.25, -.5, .04), (.25, -.5, .04))])), *TWO_BELLS],
        body=dict(hips=(0, .2, .84), tilt=50, spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-14), elevate=0, protract=Move(10, -14),
                  rests=[("front", (0, -.14, .83), (0, .65, .76), .012)], feet=dict(ball=(.2, .4, 0), pitch=30, yaw=8, knee=(.15, -1, 0))),
        hands=bells(Move((.08, -.02, -.62), (.08, .2, -.27), via=(.09, .06, -.47)), Move((.5, 1, 0), (.35, 1, .7)), AHEAD, cock=0),
        planted="fixed", expect=[("trunk still", 2), ("travels", "hands", .3)]),
    "Straight-arm pulldown, cable": dict(
        view="side", muscles=["lats"], secondary=[], first="lift",
        kit=[("tower", dict(y=-1.05, yaw=180, pulley=2.05)), ("cable_bar", dict(half=.3))], cables=[(("room", (0, -.85, 2.05)), ("bar", (0, 0, .05)), .004)],
        body=standing(tilt=22, hips=(0, .12, .93), spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-8), feet=dict(at=(.13, .02), yaw=8)),
        hands=bar(reaching(.07, (.655, .616), -36, 72), (1, .2, -.3), IN, "shoulder", cock=-6, pinned=True),
        expect=[("fixed elbow", 8, 40, 14), ("trunk still", 2), ("travels", "hands", .6)]),
    "Sumo deadlift, barbell": dict(
        view="front34", muscles=["glutes"], secondary=["adductors", "quads", "spine"], first="lift", still=1, kit=[("barbell", dict(plates=((.225, .05), (.225, .05))))],
        body=dict(hips=(0, .2, .56), shoulders=Move((-.13, .855), (.0, 1.33), via=(-.14, 1.1)), tilt=Move(50, 0, via=34), spine=dict(lumbar=-3, thoracic=0), neck=dict(flex=Move(-18, 2)), protract=Move(4, -4), elevate=-2,
                  feet=dict(at=(.41, -.04), yaw=42, knee=(1.05, -1, .2))),
        hands=bar(Move((.14, -.145, .226), (.14, -.19, .72), via=(.14, -.175, .5)), (.7, 1, 0), frm="room", cock=0),
        contact=.013,
        expect=[("over midfoot", .15), ("elbow range", 25, 0), ("leg range", "knee", 44, 85)]),
    # ---- added: legs and hips ----
    "Step-up, dumbbell": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lift",
        kit=[("slabs", dict(pads=[((0, -.62, .4), (0, -.14, .4), .6, .08, UP)])), ("posts", dict(ends=[((s * .25, y, .32), (s * .25, y, .03)) for s in (1, -1) for y in (-.58, -.18)])), *TWO_BELLS],
        body=dict(hips=Move((0, -.02, .9), (0, -.36, 1.34), via=(0, -.24, 1.02)), tilt=Move(12, 2, via=24), spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=2), protract=-4, elevate=-2,
                  feet={"L": dict(at=(.11, -.36), lift=.4, yaw=5), "R": dict(at=Move((.11, .06), (.11, -.34), via=(.11, -.02)), lift=Move(0, .4, via=.5), yaw=5, pitch=Move(0, 0, via=42))}),
        hands=bells((.07, .0, -.62), (.4, 1, 0), AHEAD, cock=0), planted=None,
        expect=[("travels", "hips", .4), ("elbow range", 25, 5)]),
    "Reverse lunge, dumbbell": dict(
        view="side", muscles=["quads"], secondary=["glutes"], first="lower", kit=TWO_BELLS,
        body=dict(hips=Move((0, 0, .945), (0, .2, .55)), tilt=Move(3, 9), spine=dict(lumbar=-2, thoracic=0), neck=dict(flex=0), protract=-4, elevate=-2,
                  feet={"L": dict(at=(.12, 0), yaw=4, knee=(.06, -1, .2)), "R": dict(ball=Move((.12, -.14, 0), (.12, .5, 0), via=(.12, .18, .12)), pitch=Move(0, 58), yaw=2, knee=(.05, -1, -.3))}),
        hands=bells((.06, .0, -.62), (.4, 1, 0), AHEAD, cock=0), planted=None,
        expect=[("leg range", "knee", 25, 80), ("elbow range", 25, 5)]),
    "Glute bridge": dict(
        view="side", muscles=["glutes"], secondary=["hamstrings"], first="lift", kit=[],
        body=dict(hips=(0, -.3, .2), shoulders=Move((.2, .12), (.19, .12)), tilt=Move(-90, -114), spine=dict(lumbar=Move(2, -2), thoracic=Move(4, 8)), neck=dict(flex=Move(6, 26)), protract=-4, elevate=0,
                  feet=dict(at=(.15, -.66), yaw=8, knee=(.15, -.2, 1))),
        hands={"on": None, "from": "room", "at": (.34, -.14, .045), "fingers": (.05, -1, 0), "palm": (0, 0, -1), "elbow": (1, .2, .1), "close": 0},
        expect=[("travels", "hips", .18), ("leg range", "hip", 20, 50)]),
    "Cable kickback": dict(
        view="side", muscles=["glutes"], secondary=["hamstrings"], first="lift", sides="R",
        groups={"cuff": ("on", "foot.R", (-.11, .0, .11))},
        kit=[("tower", dict(y=-.95, yaw=180, pulley=.2)), ("pullup_rig", dict(z=1.02, x=.42))], cables=[(("room", (0, -.75, .2)), ("cuff", (0, 0, 0)), .004)],
        body=dict(hips=(0, .36, .9), tilt=28, spine=dict(lumbar=-4, thoracic=0), neck=dict(flex=-10), protract=0, elevate=0,
                  feet={"L": dict(at=(.11, .34), yaw=6), "R": dict(at=Move((.11, .28), (.11, .86)), lift=Move(.04, .26), pitch=Move(16, 52), yaw=2, knee=(.05, -1, .2))}),
        hands=grips((.24, 0, 1.02), (.7, .5, -1), IN, radius=.016, cock=0), planted=None,
        expect=[("travels", "ankle", .4), ("trunk still", 2)]),
    "Hip adduction, machine": dict(
        view="front34", muscles=["adductors"], secondary=[], first="lift", still=2,
        groups={"arm.*": ("turn", (.112, -.12, 0), UP, Move(36, -3))},
        kit=[("seat", dict(z=.5, back=82, depth=.42)), ("weights", dict(y=.62, tall=1.35)), ("side_grips", dict(y=.09, z=.5, x=.24)), ("knee_arms", dict(pivot=(.235, -.12, 0), reach=.42, z=.62, inside=True)), ("foot_rests", dict(pivot=(.112, -.12), reach=.45, z=.155))],
        body=seated(back=82, feet={"from": "arm.*", "at": (.115, -.57), "lift": .172, "pitch": -4, "yaw": 2, "knee": (0, -1, 1)}),
        hands=holding(.09, .5, .24), planted="fixed", expect=[("travels", "knee", .25), ("trunk still", 1)]),
    # ---- added: shoulders ----
    "Arnold press, dumbbell": dict(
        view="front34", muscles=["delts"], secondary=["triceps"], first="lift",
        kit=[("seat", dict(z=PAD, back=82, post=True)), *TWO_BELLS], body=seated(seat=PAD, back=82, protract=0),
        # starts with the palms facing you in front of the shoulders, and turns out on the way up
        hands=bells(Move((-.02, -.2, .13), (-.03, -.02, .655), via=(.17, -.13, .38)), Move((.6, -.45, -1), (1, -.2, -.4)), Arc((0, 0, 0), OUT, (0, 1, 0), 1, 25, 180), cock=6),
        expect=[("elbow range", 45, 110), ("trunk still", 2)]),
    "Front raise, dumbbell": dict(
        view="front34", muscles=["delts"], secondary=[], first="lift", kit=TWO_BELLS, body=standing(),
        hands=bells(Arc((.06, 0, 0), (0, 0, -1), AHEAD, .61, 21, 94), Move((1, .3, -.2), (1, .1, -.3)), IN, cock=0),
        expect=[("fixed elbow", 8, 45, 10), ("trunk still", 2), ("travels", "hands", .5)]),
    "Reverse pec deck": dict(
        view="rear34", muscles=["delts"], secondary=["upper back"], first="lift",
        groups={"arm.*": ("turn", (.2, -.12, 0), UP, Move(-89, -4))},
        kit=[("seat", dict(z=.5, back=None)), ("slabs", dict(pads=[((0, -.245, .74), (0, -.245, 1.12), .22, .07, (0, 1, 0))])), ("weights", dict(y=-.82, tall=1.6)),
             ("posts", dict(ends=[((s * .2, -.82, 1.6), (s * .2, -.12, 1.6)) for s in (1, -1)] + [((0, -.34, .93), (0, -.82, .93))])), ("fly_arms", dict(pivot=(.2, -.12, 0), reach=.63, hand_z=1.04, high=1.53))],
        body=seated(tilt=3, rests=[("seat", (0, 0, .5), UP, .018), ("front", (0, -.245, .93), (0, 1, 0), .012)], protract=Move(14, -14)),
        hands=grips((.83, -.12, 1.04), Move((.6, 1, -.35), (1, .2, -.35)), UP, "arm.*", radius=.017, cock=6),
        expect=[("fixed elbow", 8, 66, 34), ("trunk still", 2)]),
    # ---- added: arms ----
    "Bicep curl, EZ bar": dict(
        view="front34", muscles=["biceps"], secondary=[], first="lift", kit=[("ez_bar", {})], body=standing(),
        hands=bar(Arc((.2, -.02, -.25), (0, 0, -1), AHEAD, .355, 24, 128), (.02, .015, -.25), OUT, cock=0, radius=.013, pinned=True),
        expect=[("still", "elbow_at", .07), ("elbow range", 35, 115)]),
    "Incline curl, dumbbell": dict(
        view="side", muscles=["biceps"], secondary=[], first="lift", kit=[("angled_bench", dict(angle=50)), *TWO_BELLS], body=inclined(50),
        hands=bells(Arc((.13, .05, -.28), (0, 0, -1), AHEAD, .33, 2, 118), (.15, .55, -.8), Move((.05, -1, 0), (1, -.1, .1), via=(.75, -.75, .1)), cock=0),
        expect=[("still", "elbow_at", .07), ("elbow range", 40, 115)]),
    "Triceps pushdown, rope": dict(
        view="side", muscles=["triceps"], secondary=[], first="lift",
        kit=[("tower", dict(y=-.82, yaw=180, pulley=1.98)), ("rope_ends", {})], groups={"knot": ("toward", ["bell.L", "bell.R"], (0, -.62, 1.98), .17)},
        cables=[(("room", (0, -.62, 1.98)), ("knot", (0, 0, 0)), .004), (("knot", (0, 0, 0)), ("bell.L", (.02, 0, 0)), .011), (("knot", (0, 0, 0)), ("bell.R", (.02, 0, 0)), .011)],
        body=standing(tilt=9, hips=(0, .05, .945), feet=dict(at=(.12, .02), yaw=8)),
        # the ends part at the bottom
        hands=bells(Arc((.17, -.03, -.245), AHEAD, (0, 0, -1), .355, -30, 74), Move((.02, -.0, -.25), (.02, -.0, -.25)), (0, -.25, 1), frm="shoulder", radius=.013, cock=0, pinned=True),
        expect=[("still", "elbow_at", .06), ("elbow range", 40, 95), ("trunk still", 1)]),
    # ---- added: trunk and cardio ----
    "Crunch": dict(
        view="side", muscles=["abs"], secondary=[], first="lift", kit=[],
        groups={"skull": ("on", "head", (0, -.05, 1.68), True)},
        body=dict(hips=(0, 0, .12), tilt=-90, spine=dict(lumbar=Move(-2, 24), thoracic=Move(0, 34)), neck=dict(flex=Move(4, 14)), protract=6, elevate=0,
                  rests=[("seat", (0, 0, 0), UP, .012)], feet=dict(at=(.14, -.54), yaw=8, knee=(.15, -.2, 1))),
        hands={"on": None, "from": "skull", "at": (.21, -.02, -.05), "fingers": (-.35, .4, .85), "palm": (-1, .1, -.2), "elbow": (1, -.1, .1), "close": .2, "carried": True},
        planted="fixed", expect=[("travels", "shoulder", .12)]),
    "Side plank (seconds as reps)": dict(
        view="front", muscles=["abs"], secondary=[], sides="L", cycle=4, kit=[],
        # on the left forearm, feet stacked, the right hand on the hip
        body=lambda s: dict(hips=(0, 0, .3 + wave(s, .004)), tilt=0, roll=74, spine=dict(lumbar=0, thoracic=0, side=wave(s, .8)), neck=dict(flex=0), protract=0, elevate=0,
                            feet={"L": dict(at=(-.84, .02), lift=-.02, yaw=0, pitch=0, knee=(0, -1, 0)), "R": dict(at=(.8, -.02), lift=.1, yaw=0, pitch=0, knee=(0, -1, 0))}),
        hands={"on": None, "from": "room", "at": (.44, -.24, .055), "fingers": (0, -1, 0), "palm": (-1, 0, 0), "elbow": (.2, .3, -1), "close": .8,
               "R": {"on": None, "from": "shoulder", "at": (.536, -.01, -.084), "fingers": (1, -.1, -.3), "palm": (-.3, 0, -1), "elbow": (0, -.2, 1), "close": .2}},
        planted=None, expect=[]),
    "Elliptical": dict(
        view="side", muscles=[], secondary=[], cycle=1.3, kit=[("elliptical", {})],
        groups={"pedal.L": ("slide", lambda s: oval(s)), "pedal.R": ("slide", lambda s: oval(s + .5)),
                "swing.L": ("turn", (0, -.66, .72), X, lambda s: swing_arm(s)), "swing.R": ("turn", (0, -.66, .72), X, lambda s: swing_arm(s + .5))},
        body=lambda s: dict(hips=(wave(s, .008), .02, 1.06 + .018 * math.cos(4 * math.pi * s)), tilt=8, yaw=wave(s, 4, .2), spine=dict(lumbar=0, twist=-wave(s, 7, .2)), neck=dict(flex=-4), protract=0, elevate=0,
                            feet={"L": oval_foot(s), "R": oval_foot(s + .5)}),
        hands=dict(grips((.23, -.41, 1.3), (.5, .9, -1), (0, -.3, 1), "swing.L", radius=.019, cock=0), R={"from": "swing.R"}), planted=None,
        expect=[("leg range", "knee", 29, 66), ("trunk still", 4)]),
}
