import { addDays, dateKey, parseKey } from "./calendar";
import { bandOf } from "./meals";
import type { Event, Settings, Workout } from "./types";

// What to tell you and when, worked out from the log, so the phone's notification service only shows it. Every kind
// is on unless you switch it off (Settings): meal-time nudges at the start of each meal window you set, skipped once
// that meal is logged; the morning weigh-in nudge, skipped once the morning reading is in; a notice when the budget
// changes, with its reason; and one ongoing notification while a workout runs.
export const MEAL_TIMES = { Breakfast: "07:30", Lunch: "12:00", Dinner: "18:30" } as const;
export type Meal = keyof typeof MEAL_TIMES;
export type Planned = { id: number; at: number; title: string; body: string; kind: "meal" | "weigh" | "budget" };
export const on = (v: boolean | undefined) => v !== false;

const at = (date: string, clock: string) => { const [h, m] = clock.split(":").map(Number); const d = parseKey(date); d.setHours(h, m, 0, 0); return d.getTime(); };
const idFor = (kind: number, date: string, n = 0) => kind * 100000 + (Number(date.replace(/-/g, "")) % 100000) * 10 + n;

// Nudges from now through the next two days. Ids are stable per kind, day and meal, so re-planning replaces them.
export function plannedNudges(events: readonly Event[], s: Settings, now: number, days = 2): Planned[] {
  const out: Planned[] = [], today = dateKey(now);
  const logged = new Set<string>(), weighed = new Set<string>();
  for (const e of events) {
    if (e.kind === "meal" && e.items.length) logged.add(dateKey(e.at) + ":" + bandOf(e.at).name);
    if (e.kind === "weigh" && (e.context ?? "wake") === "wake") weighed.add(dateKey(e.at));
  }
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    if (on(s.notify?.meals)) (Object.keys(MEAL_TIMES) as Meal[]).forEach((m, k) => {
      const t = at(date, s.notify?.mealTimes?.[m] ?? MEAL_TIMES[m]);
      if (t > now && !logged.has(date + ":" + m)) out.push({ id: idFor(1, date, k), at: t, kind: "meal", title: `${m} time`, body: `Log ${m.toLowerCase()} as you eat it.` });
    });
    if (on(s.weighNudge?.on)) {
      const wake = s.wakeTime ?? "07:00", [h, mm] = wake.split(":").map(Number), mins = h * 60 + mm + 15;
      const t = at(date, s.weighNudge?.time ?? `${String(Math.floor(mins / 60) % 24).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`);
      if (t > now && !weighed.has(date)) out.push({ id: idFor(2, date), at: t, kind: "weigh", title: "Morning weigh-in", body: "After waking and the bathroom, before food or drink." });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// A notice for today's budget when it moved from yesterday's, once per day.
const REASONS: Record<string, string> = { burn: "your burn estimate moved", ahead: "you're ahead of the plan", behind: "you're behind the plan",
  adaptation: "adaptation is larger than planned", floor: "it's held at the minimum", reached: "you reached your target", start: "your goal started" };
export function budgetNotice(days: readonly { date: string; kcal: number; reason: string }[], today: string, show = (kcal: number) => Math.round(kcal).toLocaleString("en-AU") + " kcal"): Omit<Planned, "at"> | undefined {
  const i = days.findIndex(d => d.date === today); if (i < 1) return undefined;
  const a = days[i - 1], b = days[i]; if (a.kcal === b.kcal) return undefined;
  return { id: idFor(3, today), kind: "budget", title: `Budget ${b.kcal > a.kcal ? "up" : "down"} to ${show(b.kcal)}`,
    body: `${b.kcal > a.kcal ? "+" : "−"}${show(Math.abs(b.kcal - a.kcal))} from yesterday, because ${REASONS[b.reason] ?? "your plan moved"}.` };
}

// The ongoing workout notification: name and start, what's next, and the rest if one is running.
export const WORKOUT_ID = 1;   // the dated ids above are all over 100,000
/** What the phone's live notification shows (native: LiveWorkout.java). Times are when, not how long: Android runs the clocks. */
export type LiveCard = { name: string; title: string; text: string; next: string; done: number; all: number; since: number; restUntil: number; restTotal: number };
export function liveCard(w: Workout, next: { move: string; set: string; of: number; load: string } | undefined, done: number, all: number, rest?: { until: number; total: number }): LiveCard {
  const set = next && (next.set === "W" ? "Warm-up" : `Set ${next.set} of ${next.of}`), paused = w.status === "paused";
  return { name: w.name, title: paused ? "Paused" : next ? next.move : all ? "All sets done" : w.name,
    text: next ? [paused ? next.move : "", set, next.load].filter(Boolean).join(" · ") : all ? `${done} of ${all} sets` : "No exercises yet",
    next: next ? [next.move, set, next.load].filter(Boolean).join(" · ") : "Last set done", done, all,
    since: w.status === "running" ? w.since - w.activeMs : 0, restUntil: rest?.until ?? 0, restTotal: rest?.total ?? 0 };
}
export function workoutCard(w: Workout, next: { exercise: string; set: number } | undefined, restUntil: number | undefined, now: number) {
  const started = new Date(w.status === "running" ? w.since - w.activeMs : w.at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  const parts = [w.status === "paused" ? "Paused" : `Started ${started}`, next ? `${next.exercise}, set ${next.set}` : undefined,
    restUntil && restUntil > now ? `Rest until ${new Date(restUntil).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", second: "2-digit" })}` : undefined];
  return { id: WORKOUT_ID, title: w.name, body: parts.filter(Boolean).join(" · ") };
}
