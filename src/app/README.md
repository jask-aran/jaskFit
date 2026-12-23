# The app without a face

`src/app` is everything jaskFit does, with no idea how it looks. A new UI replaces `src/ui`, `src/screens`, `src/sheets` and `App.tsx`, and nothing else.

- `log.ts`: what's saved and everything worked out from it, to read.
- `nav.ts`: the page and the stack of screens, the day in view, energy in the chosen unit.
- `models/`: one per screen. `mealModel(p)` gives what the Meal screen shows and what can be done there. They are Solid functions: call them inside a component or `createRoot`, and those that edit a draft need an `EditorContext`.
- `oneTap.ts`, `takeOut.ts`, `start.ts`, `plan.ts`, `goals.ts`, `settings.ts`: actions several screens share.
- `device.ts`: the camera, barcodes, photos and versions.
- `../port.ts`: how the logic reaches a UI. The UI calls `connectUi({ say, ask, feel })` once at startup (`src/ui/connect.ts` is ours).

The rules are tests (`tests/architecture.test.mjs`): nothing here or below imports a UI module, and the UI never imports `store` or `services`. `tests/headless.test.mjs` runs the kitchen with only a port.
