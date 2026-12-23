# The app without a face

`src/app` is everything jaskFit does, with no idea how it looks. A new UI replaces `src/ui`, `src/screens`, `src/sheets` and `App.tsx`, and nothing else.

- `log.ts`: what's saved and everything worked out from it, to read.
- `nav.ts`: the page and the stack of screens, the day in view, energy in the chosen unit.
- `models/`: one per screen. `mealModel(p)` gives what the Meal screen shows and what can be done there. They are Solid functions: call them inside a component or `createRoot`, and those that edit a draft need an `EditorContext`.
- `oneTap.ts`, `takeOut.ts`, `start.ts`, `plan.ts`, `goals.ts`, `settings.ts`: actions several screens share.
- `device.ts`: the camera, barcodes, photos and versions.
- `../port.ts`: how the logic reaches a UI. The UI calls `connectUi({ say, ask, feel })` once at startup (`src/ui/connect.ts` is ours).

## A native UI

`src/core/` puts all of this behind lines of JSON, for a UI in Swift or Kotlin. `protocol/` at the top of the repo is that boundary written down, apart from any code; start with its README.

`src/core/screens.ts` lists every screen. Each is a contract: `show()`, what's on it as plain data, and `acts`, what can be done on it by name. A screen without one doesn't compile. `src/ui/screen.ts` gives this UI the same contracts: `screen(kitchen.fridge())` has `data` and `act("eat", { pot })`. **Day, Meal, Add food, Workouts, Workout, New goal, Training, Past goals, Goal review, End goal, Fridge, Recipes, the pot and Weigh what's left are drawn that way; the other screens still call their models**, so what their contracts say is tested but not yet drawn by anything. Move a screen over when you next work on it.
