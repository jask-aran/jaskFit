import { createEffect, createRoot, on as track } from "solid-js";
import { state } from "../store/store";
import { budgetDays } from "../store/derived";
import { dateKey } from "../domain/calendar";
import { budgetNotice, on, plannedNudges, workoutCard, WORKOUT_ID } from "../domain/notify";
import { blockName, exerciseOrder, loggedIds, rowsFor, withLayout } from "../domain/training";
import { clearOngoing, notifyNow, onTap, scheduleNudges, showOngoing } from "../services/notifications";
import { E, open, unit } from "../ctx";
import { current } from "./start";
import { planOf, rest } from "./plan";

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
    createEffect(() => {
      const w = current(), r = rest();
      if (!w || !on(state.settings.notify?.workout)) { clearOngoing(WORKOUT_ID); return; }
      const plan = withLayout(w, planOf(w.id)), done = loggedIds(w);
      let next: { exercise: string; set: number } | undefined;
      for (const key of exerciseOrder(w, plan)) {
        const rows = rowsFor(w, plan, key), i = rows.findIndex(x => !done.has(x.id));
        if (i >= 0) { next = { exercise: blockName(key), set: i + 1 }; break; }
      }
      showOngoing(workoutCard(w, next, r && r.workoutId === w.id ? r.until : undefined, Date.now()));
    });
    onTap((kind) => {
      const w = current();
      if (kind === "workout" && w) open({ name: "workout", workoutId: w.id });
      else if (kind === "weigh") open({ name: "weigh" });
      else if (kind === "meal") { open({ name: "meal", at: Date.now() }); open({ name: "add", target: "meal" }); }
    });
  });
}
