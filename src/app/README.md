# The app without a face

`src/app` is everything jaskFit does, with no idea how it looks. A new UI replaces `src/ui`, `src/screens`, `src/sheets` and `App.tsx`, and nothing else.

- `log.ts`: what's saved and everything worked out from it, to read.
- `nav.ts`: the page and the stack of screens, the day in view, energy in the chosen unit.
- `models/`: one per screen. `mealModel(p)` gives what the Meal screen shows and what can be done there. They are Solid functions: call them inside a component or `createRoot`, and those that edit a draft need an `EditorContext`.
- `oneTap.ts`, `takeOut.ts`, `start.ts`, `plan.ts`, `goals.ts`, `settings.ts`: actions several screens share.
- `device.ts`: the camera, barcodes, photos and versions.
- `../port.ts`: how the logic reaches a UI. The UI calls `connectUi({ say, ask, feel })` once at startup (`src/ui/connect.ts` is ours).

## A native UI

A Swift or Kotlin UI can't call the models, so `core.ts` puts them behind lines of JSON. `startCore(out)` runs in a script engine with no page (it needs `localStorage`, timers, `fetch` and `crypto` from its host), sends out where the app is and what's on each screen, and takes back navigation and named actions. Nothing that crosses is a function.

Each screen needs a contract there: `show()`, its content as plain data, and `acts`, what can be done on it. **Day, Fridge and the pot have one; the rest don't yet** and arrive as `data: null`. Write one per screen as the native UI gets to it, and `tests/core.test.mjs` shows the conversation.

The rules are tests (`tests/architecture.test.mjs`): nothing here or below imports a UI module, and the UI never imports `store` or `services`. `tests/headless.test.mjs` runs the kitchen with only a port.
