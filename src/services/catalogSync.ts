import { createEffect, createRoot } from "solid-js";
import { readPublished } from "../domain/catalog";
import { published, keepPublished } from "../store/published";
import { uid } from "../domain/id";
import { UPDATE_URL } from "../machines/update";
import { BUNDLE } from "./updates";
import { state, putExercise } from "../store/store";

// Custom exercise sync (Custom exercise sync board). Exercises you add are saved in your log and used at once; this
// sends each one, once, to the catalog Worker for review in chat, and fetches the published catalog on launch.
// What's sent: the exercise's name, body part and equipment, and a random install id. Nothing about your workouts.
// The Worker isn't deployed yet: with no VITE_CATALOG_URL at build time, nothing is sent.
const SUBMIT_URL = (import.meta.env.VITE_CATALOG_URL as string | undefined) ?? "";
const INSTALL_KEY = "jf.install";

function install() {
  try { let id = localStorage.getItem(INSTALL_KEY); if (!id) { id = uid(); localStorage.setItem(INSTALL_KEY, id); } return id; } catch { return "unknown"; }
}
// The published catalog sits beside the app updates in the same bucket; a missing file just means none yet.
async function fetchPublished() {
  try {
    const r = await fetch(UPDATE_URL + "/exercises.json", { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!r.ok) return;
    const p = readPublished(await r.json());
    if (p && p.version > (published()?.version ?? 0)) keepPublished(p);
  } catch { /* offline: keep what we have */ }
}
let sending = false, backoff = 5000;
async function sendPending() {
  if (!SUBMIT_URL || sending) return;
  const pending = state.exercises.filter(e => !e.submittedAt);
  if (!pending.length) return;
  sending = true;
  try {
    const items = pending.map(e => ({ customId: e.id, name: e.name, part: e.part, equip: e.equip, ...(e.cardio ? { cardio: true } : {}) }));
    const r = await fetch(SUBMIT_URL.replace(/\/$/, "") + "/v1/submissions", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ install: install(), app: BUNDLE, items }), signal: AbortSignal.timeout(15000) });
    if (r.status !== 202) throw new Error("Catalog server said " + r.status);
    const at = Date.now();
    for (const e of pending) await putExercise({ ...e, submittedAt: at });
    backoff = 5000;
  } catch {
    setTimeout(() => sendPending(), backoff); backoff = Math.min(backoff * 2, 3600e3);
  } finally { sending = false; }
}
export function startCatalogSync() {
  fetchPublished();
  createRoot(() => createEffect(() => { if (state.loaded && state.exercises.some(e => !e.submittedAt)) sendPending(); }));
}
