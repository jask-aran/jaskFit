"""Proves the checks can fail: breaks a good figure in known ways and expects each to be caught.

    python scripts/figures/test_checks.py
"""

import copy
import sys

import stage as st
import numpy as np

import build
import checks
from exercises import EXERCISES
from motion import Arc, Exercise, Move


def problems(name, change):
    d = copy.deepcopy(EXERCISES[name])
    change(d)
    ex = Exercise(name, d, BODY)
    ex.progress = ex.progress[:ex.turn:3] + ex.progress[ex.turn::3]       # keeps the turnaround
    ex.turn = max(range(len(ex.progress)), key=lambda i: ex.progress[i])
    frames = [ex.frame(s) for s in ex.progress]
    skins = [ex.body.skin(f[0]) for f in frames]
    build.frame_up(STAGE, ex, frames, skins, np)
    return checks.run(ex, frames, skins, STAGE)


def bench(**k):
    return lambda d: d["hands"].update(k)


from body import Body  # noqa: E402

BODY, STAGE = Body(), st.Stage()
checks.STEP *= 3              # every third frame is enough here
CASES = [
    ("bar pressed into the chest", "Bench press, barbell", bench(at=Move((.39, 0, .6), (.39, -.125, .14))), "torso passes through the bar"),
    ("bar stops short of the chest", "Bench press, barbell", bench(at=Move((.39, 0, .6), (.39, -.125, .26))), "short of the torso"),
    ("bar out of reach", "Bench press, barbell", bench(at=Move((.39, 0, .75), (.39, -.125, .194))), "off its grip"),
    ("feet in the air", "Bench press, barbell", lambda d: d["body"]["feet"].update(lift=.05), "off the floor"),
    ("body sunk into the bench", "Bench press, barbell", lambda d: d["body"].update(rests=[], hips=(0, -.47, .5)), "passes through the room pad"),
    ("a fly that presses", "Chest fly, dumbbell", bench(at=Move((0, 0, .6), (.3, 0, .2))), "fixed elbow"),
    ("bells through the thighs", "Hammer curl, dumbbell", bench(at=Arc((-.08, .015, -.25), (0, 0, -1), (0, -1, 0), .358, 6, 132)), "passes through"),
    ("a hammer curl with palms up", "Hammer curl, dumbbell", bench(along=(1, 0, 0)), "palms in"),
]
CASES += [
    ("knees that never bend", "Back squat, barbell", lambda d: d["body"].update(hips=(0, .0, .95)), "knee"),
    ("a cable through the back", "Triceps pushdown, cable", lambda d: d.update(cables=[(("room", (0, .6, 1.2)), ("bar", (0, 0, 0)), .004)]), "runs through the body"),
    ("a bar off the ankles in a deadlift", "Deadlift, barbell", lambda d: d["hands"].update(at=Move((.275, -.38, .226), (.275, -.15, .79))), "mid-foot"),
]
missed = 0
for what, name, change, expect in CASES:
    got = problems(name, change)
    ok = any(expect in g for g in got)
    missed += not ok
    print("caught" if ok else "MISSED", what, "" if ok else got)
sys.exit(bool(missed))
