# jaskFit catalog Worker

`jaskfit-catalog` at `jaskfit-catalog.jask-aran.com`, with the D1 database `jaskfit-catalog`. It takes exercises people
made and foods they typed in. There is no route that reads anything back: what's published goes out as
files from the update bucket. Deploy with `npx wrangler deploy` from this folder; tests are `tests/catalog-worker.test.mjs`.

- Both routes take `{ install, app, items }` and answer `{ kept, refused }`, the ids of each. `install` is a random id
  made on the phone. A phone may send 200 items a day; everyone together, 5000.

## Foods

- `POST /v1/foods` keeps every entry in `food_entries` (a phone's newest entry for a barcode is its
  vote) and decides the barcode's row in `products`: most agreed wins, a tie keeps what's shown and sets `contested`, two
  phones agreeing sets `confirmed`. Figures that can't be right are kept but never shown.
- The daily cron writes `jaskfit/foods/<version>.json`, then `jaskfit/foods.json` naming it, only when something changed.
  Phones ask for `foods.json` once a day.
- A food typed with no barcode goes to `own_foods`, one row for each phone and food, and is never published.
- To settle one by hand: `UPDATE products SET … , locked = 1`. A locked row no longer moves with the votes.

## Label photos

- `POST /v1/labels` (`labels.js`) takes a photo of a nutrition label, has a vision model on OpenRouter read it, and answers
  with the figures. The phone compares them with its own reading. `LABEL_MODEL` in `wrangler.jsonc` picks the model; the
  key is the secret `OPENROUTER_KEY`. It's asked only while `LABEL_LIVE` is `on` (off for now, while the
  phone's own reading is tuned); photos are kept either way. At most 500 are asked a day.
- For tuning, `label_scans` keeps what the phone saw (`words`), its reading (`phone`), the model's (`model_read`) and the
  food as saved (`final`). Photos are in the private bucket `jaskfit-labels`. Sending is on by default and has a switch in
  the app: Settings, Data and backup, Send label photos.

## Exercises

- `POST /v1/submissions` stores name, body part, equipment and any tracks, muscles, gear and grip. `extra.typed` marks one
  the app made from a name in an old workout, whose body part and equipment are guesses.
- Review happens in chat: an agent with access to the D1 database looks at `submissions WHERE status = 'new'`, accepts,
  merges into an existing variant or rejects each, and records the decision.
- Publishing: write `jaskfit/exercises.json` to the update bucket as
  `{ "version": N, "exercises": [{ name, part, equip, cardio?, replaces? }] }` with a higher version than before, and add a
  row to `catalog_versions`. The app fetches it on launch; `replaces` lets an official name stand for names people typed,
  so their history follows without rewriting any workout.
