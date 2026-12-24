# Brief: redraw jaskFit's exercise figures

jaskFit is a workout and food diary (Android, web view). Each built-in exercise has a looping figure showing how it is
done, with the worked muscles lit. The current set (`render.py`, posed by `figures.json`, from Open Exercise Figures)
is poor and you are replacing all 72 with one consistent 3D system built in Blender and driven entirely by script.

Why the current set fails, so you don't repeat it: two poses per exercise swung at one even speed; limbs posed by
typed joint angles, so hands miss bars and bodies pass through benches; fixed side or front view, so a fly reads as a
press; machines drawn as floating sticks; no hands, so a hammer curl looks like a curl. Look at
`public/figures/*.webp` and run the current renderer on a few to see it.

## One system, 72 data files

Consistency is the deliverable. Every exercise is data fed to the same code; a fix to the system fixes all 72.

- **One character.** A single rigged, neutral, clothed-in-nothing mannequin with articulated hands. MakeHuman / MPFB
  is the first candidate. Verify the licence of any mesh, rig or texture from its own licence file: this repository is
  public and the app is paid, so only CC0 or your own work goes in. Record each asset's source and licence in
  `scripts/figures/ASSETS.md`.
- **Contacts drive the pose.** Hands, feet, hips and back are constrained to grips, floor, pads and benches. The bar,
  dumbbell or handle follows an authored path and IK works out elbows and knees, with pole targets so they never flip.
  Spine and scapula move where the lift needs them (shrug, row, pulldown, crunch, hip thrust, back extension).
- **One equipment kit,** parametric, with named grip and contact points: bench (flat, incline, decline), rack, Smith
  rails, barbell, EZ bar, dumbbell, kettlebell, cable stack with pulley height and handle types (bar, rope, D-handle,
  lat bar, close-grip), pull-up bar, dip bars, preacher bench, and each named machine built to be recognised: seat,
  pads, pivot, arms and weight stack, attached to the floor.
- **One look.** Same lighting, material, framing rule and floor. Background exactly `#1a1c1f` (the app draws the
  figure straight onto that colour). Body neutral grey; primary muscles gold `#c69612`, secondary `#a08a4c`, painted
  on the body surface by vertex group. Muscles per exercise are `muscles` and `secondary` in `figures.json`: keep them
  unless one is anatomically wrong, and list any you change.
- **Few cameras.** Four presets: side, front, front three-quarter, rear three-quarter. Each exercise names one. The
  table below is a starting choice; change it when another shows the movement better.
- **One tempo.** Eased, not linear: 2 s lowering, 0.4 s pause, 1 s lifting, 0.4 s pause, at 15 fps, seamless loop.
  Holds (plank) get a slow breathing motion. Cyclic work (bike, treadmill, rower, carry, lunge) loops at its own
  natural cadence.
- **Readable small.** It shows about 330 px wide on a phone, and the app fades the outer 12% of each side, so keep the
  person and the moving load inside the middle 76%. The list thumbnail is 64 px wide: it must still say which exercise.

## Checks that run by themselves

Write these as a script that fails loudly, and run it on every render:

1. Hands stay on their grips and planted feet stay on the floor, on every frame, within 1 cm.
2. No body part passes through equipment or another body part.
3. Joints stay within human range; no knee or elbow bends backwards or flips between frames.
4. The load's path matches the lift (a bar in a squat stays over mid-foot; a Smith bar stays on its rails).
5. The loop's last frame meets its first.
6. Subject inside the safe width.

Numbers passing is not enough: for every exercise, render a contact sheet (start, quarter, half, three-quarter, end),
open it, and compare it with how the lift is really done. Fix what looks wrong before moving on. Keep a line per
exercise in `scripts/figures/REVIEW.md`: passed, or what you are unsure of. Say plainly which you could not judge.

## Order of work

1. **System and pilot:** `Bench press, barbell`, `Chest fly, dumbbell`, `Hammer curl, dumbbell`. Open a pull request
   with the pilot's animations and contact sheets, and stop for my approval.
2. **The other 69,** grouped by shared setup (all bench work, then all cable work, and so on), pushing as you go.
3. **Consistency pass:** all 72 stills on one sheet. Anything that differs in scale, framing, light or style from its
   neighbours gets fixed in the system.

Done means 72 of 72 rendered, checked and listed in `REVIEW.md`.

## Fitting into the app

- File names are `slug(name)`, as in `build.py` and `figureSlug` in `src/domain/exercises.ts`. Names are saved in
  people's history: leave them exactly as they are.
- Animation: animated WebP, 640×480. Aim under 150 KB each; phones download them on first view.
- Still: WebP, 192×144, the most telling moment of the lift, committed to `public/figures/<slug>.webp`.
- Animations are normally hosted outside git. Put them in `figures-out/v3/` on your branch so I can take them, and
  change `figures/v2/` to `figures/v3/` in `src/ui/Figure.tsx` (phones keep old files for good).
- Work on a branch `figures-v3`, never `main`. Uploading and publishing are mine to do.
- The app itself won't build in your environment (it needs a UI library that isn't in this repo), so your work is
  `scripts/figures/`, the stills, `figures-out/` and that one line.
- No GPU is assumed: pick a renderer that runs headless on CPU and time one exercise before committing to it.
- Replace `render.py`, `build.py` and `figures.json` with your system, and give the one command that renders
  everything, or a named few, in `scripts/figures/README.md`.

## Every exercise

View: S side, F front, FQ front three-quarter, RQ rear three-quarter.

| Exercise | View | Must be visibly right |
|---|---|---|
| Bench press, barbell | FQ | medium grip, shoulder blades on bench, bar to mid-chest, slight arc to over shoulders |
| Bench press, dumbbell | FQ | one bell per hand, start beside chest, converge at the top |
| Incline bench press, barbell | FQ | bench ~30°, bar to upper chest |
| Incline bench press, dumbbell | FQ | bench ~30°, bells converge |
| Incline bench press, Smith | S | bar on fixed rails, bench under it |
| Decline bench press, barbell | S | bench declined, ankles hooked, bar to lower chest |
| Chest press, machine | FQ | seated, handles pressed forward, elbows below shoulder height |
| Chest fly, dumbbell | FQ | arms open sideways in a wide arc with a fixed soft elbow |
| Cable crossover | F | two high pulleys, hands sweep down and together, slight forward lean |
| Pec deck | F | seated, pads or handles close in front of chest |
| Push-up | S | straight line head to heel, elbows ~45° from body |
| Dip | S | on parallel bars, slight lean, shoulders to elbow height, nothing clips the bars |
| Dip, assisted | S | knees on the counterweighted pad, pad moves with the body |
| Deadlift, barbell | S | bar against shins over mid-foot, flat back, hips and knees extend together |
| Pull-up | RQ | overhand, wider than shoulders, chin over bar |
| Pull-up, assisted | RQ | knees on counterweighted pad |
| Pull-up, weighted | RQ | plate hanging from a belt |
| Chin-up | FQ | underhand, shoulder width: clearly different from pull-up |
| Lat pulldown, close grip | S | close neutral handle to upper chest, thigh pad |
| Lat pulldown, cable | RQ | wide bar to upper chest, elbows down and out |
| Bent-over row, barbell | S | torso ~45°, bar to lower ribs, still torso |
| One-arm row, dumbbell | S | knee and hand on a bench, elbow past torso |
| Seated row, cable | S | feet on plates, handle to stomach, upright torso |
| Row, machine | S | chest against pad, handles pulled back |
| T-bar row | S | one end of bar anchored, hinge, handle to chest |
| Pullover, dumbbell | S | both hands on one bell, arc from over chest to behind head |
| Back extension | S | 45° bench, hips on pad, ankles held, hinge at hips to a straight line |
| Shrug, dumbbell | F | shoulders rise straight up, arms straight, exaggerated enough to see |
| Back squat, barbell | S | bar on upper back, hips below knees, bar over mid-foot, in a rack |
| Back squat, Smith | S | bar on rails, feet slightly forward |
| Front squat, barbell | S | bar on front of shoulders, elbows high, torso upright |
| Goblet squat | FQ | one bell held at chest, elbows inside knees |
| Leg press | S | reclined sled at 45°, knees to ~90°, lower back stays on pad |
| Hack squat, machine | S | angled sled, shoulders under pads |
| Romanian deadlift, barbell | S | soft fixed knees, hips back, bar slides down thighs to mid-shin |
| Romanian deadlift, dumbbell | S | same hinge, two bells |
| Walking lunge, dumbbell | S | alternating legs, back knee near floor |
| Bulgarian split squat | S | rear foot on bench, front shin near upright |
| Leg extension | S | seated machine, pad on lower shin, knee on the pivot |
| Lying leg curl | S | face down, pad above heels, hips down |
| Seated leg curl | S | thigh pad, lower legs curl under the seat |
| Hip thrust, barbell | S | upper back on bench, padded bar over hips, level torso at top |
| Standing calf raise | S | shoulder pads, balls of feet on a block, full heel travel |
| Seated calf raise | S | pad on thighs, heel travel obvious |
| Hip abduction, machine | F | seated, knees pushed wide against pads, large range |
| Overhead press, barbell | FQ | standing, bar from upper chest to overhead, head moves through |
| Shoulder press, dumbbell | F | seated, bells from ear height to overhead |
| Shoulder press, machine | FQ | seated, fixed handles pressed up |
| Lateral raise, dumbbell | F | arms out to shoulder height, thumbs level |
| Lateral raise, cable | F | one low pulley, one arm, cable crossing the body |
| Reverse fly, dumbbell | FQ | hinged over, arms open sideways |
| Face pull, cable | S | rope at face height, elbows high, hands beside ears |
| Upright row, cable | F | low pulley, elbows lead to shoulder height |
| Bicep curl, barbell | FQ | underhand, elbows pinned |
| Bicep curl, dumbbell | FQ | palms turn up as the bells rise |
| Hammer curl, dumbbell | FQ | palms face each other throughout: clearly different from the curl above |
| Preacher curl | S | upper arms flat on the angled pad |
| Bicep curl, cable | S | low pulley, elbows pinned |
| Triceps pushdown, cable | S | high pulley, elbows at sides, only forearms move |
| Overhead triceps extension, cable | S | rope behind head, facing away from the stack, elbows high and still |
| Skull crusher, EZ bar | S | lying, EZ bar to forehead, upper arms still |
| Close-grip bench press | FQ | hands at shoulder width, elbows tucked, clearly narrower than the bench press |
| Plank (seconds as reps) | S | forearms, straight line, breathing only |
| Cable crunch | S | kneeling, rope by head, spine curls while hips stay |
| Hanging leg raise | S | dead hang, legs to hip height, no swing |
| Ab wheel rollout | S | kneeling, roll out flat and back |
| Russian twist | FQ | seated lean-back, feet up, shoulders rotate side to side |
| Kettlebell swing | S | hip hinge drives the bell to chest height, arms straight |
| Farmer's carry | FQ | walking tall with two heavy bells |
| Rowing machine | S | legs, then back, then arms; reverse on the way in |
| Exercise bike | S | full pedal circle, feet on pedals |
| Treadmill | S | running stride on a moving belt |
