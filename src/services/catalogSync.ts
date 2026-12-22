import { createEffect, createRoot } from "solid-js";
import { readPublished } from "../domain/catalog";
import { isTyped, typedExercises } from "../domain/typed";
import { published, keepPublished } from "../store/published";
import { UPDATE_URL } from "../machines/update";
import { retrying, submit } from "./catalog";
import { startFoodShare } from "./foodShare";
import { state, putExercise } from "../store/store";

// Custom exercise sync (Custom exercise sync board). Exercises you add are saved in your log and used at once; this
// sends each one, once, for review in chat, and fetches the published catalog on launch. Before 21 December there was
// no such list: a new exercise was just a name typed into a workout. Those names are found in the log and made into
// proper exercises first (domain/typed.ts).
// What's sent: the exercise itself (name, body part, equipment, and what else its form asks), and a random install id.
// Nothing about your workouts.
// The published catalog sits beside the app updates in the same bucket; a missing file just means none yet.
async function fetchPublished() {
  try {
    const r = await fetch(UPDATE_URL + "/exercises.json", { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!r.ok) return;
    const p = readPublished(await r.json());
    if (p && p.version > (published()?.version ?? 0)) keepPublished(p);
  } catch { /* offline: keep what we have */ }
}
const pending = () => state.exercises.filter(e => !e.submittedAt);

const send = retrying(async () => {
  const mine = pending(); if (!mine.length) return;
  const done = await submit("submissions", mine.map(({ id, createdAt: _, submittedAt: __, ...e }) => ({ customId: id, ...e, ...(isTyped(id) ? { typed: true } : {}) }))), at = Date.now();
  for (const e of mine) if (done.has(e.id)) await putExercise({ ...e, submittedAt: at });
});
// Names from before the list existed become exercises of yours, in today's form; the workouts themselves don't change.
async function convertTyped() {
  for (const e of typedExercises(state.events, state.presets, state.exercises, published())) await putExercise(e);
}
export function startCatalogSync() {
  let converted = false;
  void fetchPublished().finally(() => createRoot(() => createEffect(() => {
    if (!state.loaded) return;
    if (!converted) { converted = true; convertTyped().catch(() => {}); startFoodShare(); }
    if (pending().length) void send();
  })));
}
