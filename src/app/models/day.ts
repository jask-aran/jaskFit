import { createMemo } from "solid-js";
import { diary, energyOn, state, weightTrend } from "../log";
import { date, mealKcal, today } from "../nav";
import { BANDS, PRESETS, addDays, bandOf, bandTime, gramsFromSplit, parseKey } from "../../domain/calc";
import { createPhotoUrl } from "../../services/photos";
import { type Cook, type Meal } from "../../domain/types";

export function dayModel() {
  const dv = createMemo(() => diary().day(date()));
  const d = () => parseKey(date());
  const isToday = () => date() === today();
  const through = () => date() < today() ? date() : today();
  const history = createMemo(() => weightTrend().filter(w => w.date <= through()));
  const kg = () => history().at(-1)?.trend;
  // Only this day's own reading (and its photo): a day without one asks for one, with the trend as of then.
  const lastW = () => dv().weigh;
  const photoUrl = createPhotoUrl(() => lastW()?.photos[0]);
  // The optional morning nudge: before noon today with no morning reading yet, the weight button asks quietly.
  const nudge = () => state.settings.weighNudge?.on !== false && isToday() && new Date().getHours() < 12 && (!lastW() || (lastW()!.context ?? "wake") !== "wake");
  const tr = createMemo(() => {
    const last = history().at(-1);
    if (!last) return 0;
    const since = addDays(last.date, -7);
    return last.trend - (history().find(w => w.date >= since)?.trend ?? last.trend);
  });
  // With no goal the day is measured against your maintenance (balanced split), marked as such, so there is always a reference.
  const ref = createMemo(() => { if (dv().target) return { ...dv().target!, est: false }; const k = energyOn()(through()).kcal; return { kcal: k, ...gramsFromSplit(k, PRESETS.Balanced), est: true }; });
  const left = () => ref().kcal - dv().total.kcal;
  type Item = { at: number; kind: "meal"; m: Meal } | { at: number; kind: "cook"; c: Cook };
  const items = createMemo<Item[]>(() => [...dv().meals.map((m) => ({ at: m.at, kind: "meal" as const, m })), ...dv().cooks.map((c) => ({ at: c.at, kind: "cook" as const, c }))].sort((a, b) => a.at - b.at));
  const atBand = (name: string) => bandTime(date(), name);
  // The meal it's time for: its buttons stand out.
  const nowBand = () => isToday() ? bandOf(Date.now()).name : undefined;
  const bands = createMemo(() => BANDS.map((b) => { const its = items().filter((i) => bandOf(i.at).name === b.name); return { ...b, items: its, total: its.reduce((s, i) => s + (i.kind === "meal" ? mealKcal(i.m) : 0), 0) }; }));
  return { dv, d, isToday, kg, lastW, photoUrl, nudge, tr, ref, left, atBand, nowBand, bands };
}
