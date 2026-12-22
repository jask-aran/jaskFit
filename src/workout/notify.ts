import { createEffect, createRoot, on as track } from "solid-js";
import { state } from "../store/store";
import { budgetDays } from "../store/derived";
import { dateKey } from "../domain/calendar";
import { budgetNotice, on, plannedNudges, liveCard, workoutCard, WORKOUT_ID } from "../domain/notify";
import { exerciseOrder, fill, fmtPair, loggedIds, previousFor, rowsFor, setFromRow, withLayout } from "../domain/training";
import { clearLive, clearOngoing, hasLive, notifyNow, onLive, onTap, scheduleNudges, showLive, showOngoing } from "../services/notifications";
import { E, open, sheets, unit } from "../ctx";
import { current } from "./start";
import { nextSet } from "../sheets/Workout";
import { catalog } from "../store/derived";
import type { Workout } from "../domain/types";
import { planOf, rest, setRest } from "./plan";

// What to lift next: the row's own numbers, or last time's.
function loadOf(w: Workout, next: { exercise: string; row: Parameters<typeof fill>[0]; at: number }) {
  const { tracks } = catalog().variant(next.exercise).variant, set = setFromRow(fill(next.row, previousFor(state.events, next.exercise, w.at)?.[next.at]), next.exercise, tracks === "distance", tracks);
  return typeof set === "string" ? "" : fmtPair(set, tracks);
}

// Keeps the phone's notifications in step with the log: re-plans the nudges after a change, posts the budget notice
// once a day, and keeps the ongoing workout notification current. What to say and when comes from domain/notify.ts.
export function startNotifications() {
  createRoot(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    createEffect(track(() => [state.events, state.settings] as const, ([events, settings]) => {
      if (!state.loaded) return;
      clearTimeout(timer);
      timer = setTimeout(() => scheduleNudges(plannedNudges(events, settings, Date.now())), 1500);
    }));
    createEffect(() => {
      if (!state.loaded || !on(state.settings.notify?.budget)) return;
      const today = dateKey(Date.now()), n = budgetNotice(budgetDays(), today, k => `${E(k)} ${unit()}`);
      if (!n) return;
      try { if (localStorage.getItem("jf.notified.budget") === today) return; localStorage.setItem("jf.notified.budget", today); } catch { return; }
      notifyNow(n);
    });
    // One post for a burst of changes (typing a weight), and none when it would say the same.
    let posting: ReturnType<typeof setTimeout> | undefined, said = "";
    const post = (what: string, run: () => void) => { clearTimeout(posting); posting = setTimeout(() => { if (what !== said) { said = what; run(); } }, 300); };
    createEffect(() => {
      const w = current(), r = rest();
      if (!w || !on(state.settings.notify?.workout)) return post("none", () => { clearOngoing(WORKOUT_ID); clearLive(); });
      const plan = withLayout(w, planOf(w.id)), next = nextSet(w, plan), resting = r && r.workoutId === w.id && r.until > Date.now() ? r : undefined;
      const all = exerciseOrder(w, plan).reduce((n, k) => n + rowsFor(w, plan, k).length, 0);
      if (!hasLive()) { const c = workoutCard(w, next && { exercise: next.move, set: Number(next.set) || 1 }, resting?.until, Date.now()); return post(JSON.stringify(c), () => showOngoing(c)); }
      const card = liveCard(w, next && { ...next, load: loadOf(w, next) }, loggedIds(w).size, all, resting);
      post(JSON.stringify(card), () => showLive(card));
    });
    onLive(did => {
      const r = rest(), w = current();
      if (did.rest && r) setRest(did.rest.until > Date.now() ? { ...r, ...did.rest } : undefined);
      if (did.open && w && !sheets().some(s => s.name === "workout" && s.workoutId === w.id)) open({ name: "workout", workoutId: w.id });
    });
    onTap((kind) => {
      const w = current();
      if (kind === "workout" && w) open({ name: "workout", workoutId: w.id });
      else if (kind === "weigh") open({ name: "weigh" });
      else if (kind === "meal") { open({ name: "meal", at: Date.now() }); open({ name: "add", target: "meal" }); }
    });
  });
}
