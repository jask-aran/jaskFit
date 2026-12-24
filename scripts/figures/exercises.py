"""The exercises, as data. motion.py explains the fields; README.md how to add or change one.

Distances are metres, angles degrees; +X the person's left, -Y ahead of them, +Z up. Hands and feet are given for the
left and mirrored to the right. Move(start, turnaround, via) is a value that changes over the rep.
"""

from motion import Arc, Move

PAD = .45


def lying(**more):
    """On a flat bench: shoulder blades back and down, seat and upper back on the pad, a natural arch, feet flat."""
    return dict(dict(hips=(0, -.47, PAD + .1), tilt=-90, spine=dict(lumbar=-16, thoracic=-10), neck=dict(flex=5), protract=-14, elevate=-3,
                     rests=[("back", (0, 0, PAD), (0, 0, 1), .014), ("seat", (0, 0, PAD), (0, 0, 1), .018)],
                     feet=dict(at=(.29, -.86), yaw=18, knee=(.35, -1, .9))), **more)


def standing(**more):
    """Tall, feet under the hips, knees soft."""
    return dict(dict(hips=(0, 0, .95), tilt=0, spine=dict(lumbar=-2, thoracic=0), neck=dict(flex=4), protract=-4, elevate=-2,
                     feet=dict(at=(.135, .01), yaw=9)), **more)


EXERCISES = {
    "Bench press, barbell": dict(
        view="front34", muscles=["pectorals"], secondary=["delts", "triceps"], first="lower",
        kit=[("flat_bench", {}), ("press_rack", dict(y=.17)), ("barbell", dict(plates=((.19, .045),)))],
        body=lying(),
        # thumbs in, palms to the feet; from over the shoulders down and forward to mid-chest
        hands={"on": "bar", "from": "shoulders", "at": Move((.39, .0, .6), (.39, -.125, .194), via=(.39, -.09, .4)), "along": (-1, 0, 0), "radius": .014,
               "elbow": Move((.75, -.55, -.5), (.62, -.42, -1)), "cock": 14},
        expect=[("touch", "bar", "torso", .015), ("over shoulders", "start", .05), ("elbow range", 25, 85)]),
    "Chest fly, dumbbell": dict(
        view="front34", muscles=["pectorals"], secondary=[], first="lower",
        kit=[("flat_bench", {}), ("dumbbell", dict(group="bell.L")), ("dumbbell", dict(group="bell.R"))],
        body=lying(),
        # one wide arc about the shoulder; the elbow keeps the soft bend it starts with
        hands={"on": "bells", "from": "shoulder", "at": Arc((0, -.03, 0), (0, 0, 1), (1, 0, 0), .605, -7, 90), "along": Move((0, 1, .0), (0, 1, .0)), "radius": .016,
               "elbow": Move((1, -.25, -.1), (.0, -.25, -1)), "cock": 8},
        expect=[("fixed elbow", 15, 45, 6), ("level", "elbow_at", .09)]),
    "Hammer curl, dumbbell": dict(
        view="front34", muscles=["biceps"], secondary=["forearms"], first="lift",
        kit=[("dumbbell", dict(group="bell.L")), ("dumbbell", dict(group="bell.R"))],
        body=standing(),
        # thumbs lead all the way up, palms facing each other, elbows pinned to the ribs
        hands={"on": "bells", "from": "shoulder", "at": Arc((.055, .015, -.25), (0, 0, -1), (0, -1, 0), .358, 6, 132), "along": Arc((0, 0, 0), (0, -1, 0), (0, 0, 1), 1, 6, 132), "radius": .016,
               "elbow": (.075, .012, -.25), "cock": 0},
        expect=[("palms in", 20), ("still", "elbow_at", .035), ("elbow range", 30, 120)]),
}
