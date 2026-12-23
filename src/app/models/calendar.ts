import { PRESETS, addDays, dateKey, daysBetween, goalTo, goals, gramsFromSplit, parseKey, type DayView, weekStart, weighIns } from "../../domain/calc";
import { E, date, send, today } from "../nav";
import { createMemo } from "solid-js";
import { diary, energyOn, state } from "../log";

export function weekModel() {
  const from = () => weekStart(date());
  const days = createMemo(() => diary().range(from(), 7));
  const range = () => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short" }).formatRange(parseKey(from()), parseKey(addDays(from(), 6)));
  return { from, days, range };
}

export function monthModel() {
  const first = () => { const d = parseKey(date()); return dateKey(new Date(d.getFullYear(), d.getMonth(), 1)); };
  const gridFrom = () => weekStart(first());
  const nDays = () => { const d = parseKey(first()); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
  const rows = () => Math.ceil((daysBetween(gridFrom(), first()) + nDays()) / 7);
  const cells = createMemo(() => diary().range(gridFrom(), rows() * 7));
  const month = () => parseKey(first()).getMonth();
  const photoDays = createMemo(() => new Set(weighIns(state.events).filter((w) => w.photos?.length).map((w) => dateKey(w.at))));
  const sel = createMemo(() => diary().day(date()));
  const spans = createMemo(() => {
    const out: { r: number; c0: number; c1: number; label: string; cur: boolean }[] = []; const end = addDays(gridFrom(), rows() * 7 - 1);
    for (const g of goals(state.events)) {
      const to = goalTo(state.events, g); const a = g.from > gridFrom() ? g.from : gridFrom(); const b0 = to ? addDays(to, -1) : end; const b = b0 < end ? b0 : end;
      if (a > b) continue; let i = daysBetween(gridFrom(), a); const j = daysBetween(gridFrom(), b); let firstSeg = true;
      while (i <= j) { const r = Math.floor(i / 7); const c1 = Math.min(j, r * 7 + 6) % 7;
        out.push({ r, c0: i % 7, c1, label: (g.targetKg ? `${g.targetKg} kg${g.targetDate ? " by " + parseKey(g.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `${E(g.kcal)} / day`) + (firstSeg && g.targetKg ? ` · ${E(diary().budget(g, a)).replace(/ .*/, "")}` : ""), cur: !to || to > today() });
        firstSeg = false; i = r * 7 + 7; }
    }
    return out;
  });
  const moveMonth = (n: -1 | 1) => { const d = parseKey(first()); send({ type: "DATE", date: dateKey(new Date(d.getFullYear(), d.getMonth() + n, 1)) }); };
  return { first, cells, month, photoDays, sel, spans, moveMonth };
}

export function rangeHeaderModel(p: { days: DayView[] }) {
  const past = () => p.days.filter((d) => d.date <= today());
  const logged = () => past().filter((d) => d.meals.length);
  const avg = () => logged().length ? logged().reduce((s, d) => s + d.total.kcal, 0) / logged().length : 0;
  // Days with no goal count against maintenance, so a week or month always has a reference.
  const refOf = (d: (typeof p.days)[number]) => {
    if (d.target) return d.target;
    const kcal = energyOn()(d.date).kcal;
    return { kcal, ...gramsFromSplit(kcal, PRESETS.Balanced) };
  };
  const compared = () => logged().length ? logged() : past();
  const tgt = () => compared().length ? compared().reduce((s, d) => s + refOf(d).kcal, 0) / compared().length : undefined;
  const total = () => past().reduce((s, d) => s + d.total.kcal, 0);
  const totT = () => past().reduce((s, d) => s + refOf(d).kcal, 0);
  const m = (k: "p" | "c" | "f") => logged().length ? logged().reduce((s, d) => s + d.total[k], 0) / logged().length : 0;
  const mt = (k: "p" | "c" | "f") => compared().length ? Math.round(compared().reduce((s, d) => s + refOf(d)[k], 0) / compared().length) : undefined;
  const over = () => tgt() !== undefined && avg() > tgt()!;
  return { past, logged, avg, tgt, total, totT, m, mt, over };
}
