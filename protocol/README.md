# The protocol

What the app and its UI say to each other: a line of JSON at a time, either way. The UI draws what it's told and sends back what was done, by name. Neither side holds anything of the other's, so either can be replaced.

- `schema.json`: every line, what each screen shows, and what each action takes. Written from the code; `npm run protocol` rewrites it.
- `*.jsonl`: whole conversations. `in` is what the UI says, `out` is what comes of it.

## From the core

| type | |
|---|---|
| `hello` | The protocol's version. A UI that doesn't know it should stop. |
| `at` | The tab, the day, and the screens open, bottom first. Comes before what's on them. |
| `screen` | Everything on one screen, whenever it changes. Screen `0` is the bar: the plus, the workout in progress, an update. |
| `say` | A message to show for `ms`. With `action`, a button; answer with `action`. |
| `ask` | A yes or no question; answer with `answer`. |
| `feel` | A haptic. |
| `result` | What an action marked `gives` came back with. |
| `refused` | A line that made no sense, and why. |

## From the UI

`go` opens, closes and switches screens. `act` does something on one. `action` and `answer` reply to `say` and `ask`. `ref`, on any of them, comes back on its `result` or `refused`.

What moves with a finger (a drag, a scroll, a half-typed number) stays in the UI; send where it ended up. Numbers cross unrounded and in kcal, grams and kilograms; dates are `YYYY-MM-DD` and times are milliseconds. A photo crosses as an id, and `photo` on the bar gives its bytes.

## Running the core we have

`startCore(out)` in `src/core/core.ts` needs a script engine with `localStorage`, timers, `crypto`, `Blob` and `fetch`, which must also serve `./foods-db.json`. Photos need `indexedDB`. `tests/protocol/host.mjs` is a small host.

## Replacing it

    CORE="./my-core" npm run test:protocol

runs the conversations against any program that reads and writes these lines. Ids may differ and the last places of a number may too; nothing else may. It must also take the test's own three lines: `boot` sets the clock, `clock` moves it, and `settle` is answered `settled` once nothing more is coming.

After changing what the app does, `npm run protocol` and read the diff: a changed line is a changed app. New actions need a conversation in `tests/protocol/conversations.mjs`, or the test says so.
