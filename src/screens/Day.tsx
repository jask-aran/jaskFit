import { For, Show, createMemo, createSignal, onMount, onCleanup } from "solid-js";
import { Clock, List, Plus, Refrigerator, TrendingUp, CookingPot } from "lucide-solid";
import { state, saveSettings } from "../store/store";
import { BANDS, bandOf, dayView, currentKg, trend, weighIns, addDays, parseKey, mealTitle, mealTotal } from "../domain/calc";
import { date, send, open, E, unit, mealKcal, today } from "../ctx";
import { DateNav, Seg } from "../ui/kit";
import type { Meal, Cook } from "../domain/types";
import { photoUrl } from "../services/photos";
import { macrosOf, entryUnits, fmtQty } from "../domain/entry";

export function ZoomPill(p: { v: "day" | "week" | "month" }) {
  return <Seg label="Zoom" value={p.v} onChange={(v) => send({ type: "VIEW", view: v })} options={[{ v: "day", label: "D", aria: "Day" }, { v: "week", label: "W", aria: "Week" }, { v: "month", label: "M", aria: "Month" }]} />;
}
// A thin P/C/F proportion bar: a glance at what a meal was made of.
function MiniMacro(p: { m: Meal }) {
  const x = () => { const t = mealTotal(p.m); return { p: t.p * 4, c: t.c * 4, f: t.f * 9 }; };
  return <span class="mini-mac"><i style={{ flex: x().p, background: "var(--p)" }} /><i style={{ flex: x().c, background: "var(--c)" }} /><i style={{ flex: x().f, background: "var(--f)" }} /></span>;
}
const t = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });


// MyFitnessPal's order: snacks last, though they're eaten between lunch and dinner.
const DIARY = ["Breakfast", "Lunch", "Dinner", "Snack"] as const;

export default function Day() {
  const dv = createMemo(() => dayView(state.events, date()));
  const d = () => parseKey(date());
  const isToday = () => date() === today();
  const kg = createMemo(() => currentKg(state.events));
  const lastW = createMemo(() => { const ws = weighIns(state.events).filter((w) => w.at <= parseKey(addDays(date(), 1)).getTime()); return ws[ws.length - 1]; });
  const tr = createMemo(() => { const x = trend(weighIns(state.events)); return x.length > 1 ? x[x.length - 1].trend - x[Math.max(0, x.length - 8)].trend : 0; });
  const left = () => (dv().target?.kcal ?? 0) - dv().total.kcal;
  type Item = { at: number; kind: "meal"; m: Meal } | { at: number; kind: "cook"; c: Cook };
  const items = createMemo<Item[]>(() => [...dv().meals.map((m) => ({ at: m.at, kind: "meal" as const, m })), ...dv().cooks.map((c) => ({ at: c.at, kind: "cook" as const, c }))].sort((a, b) => a.at - b.at));
  const atBand = (name: string) => { const b = BANDS.find((x) => x.name === name)!; const t = new Date(d()); t.setHours(Math.floor(b.at), (b.at % 1) * 60); return t.getTime(); };
  const bands = createMemo(() => BANDS.map((b) => { const its = items().filter((i) => bandOf(i.at).name === b.name); return { ...b, items: its, total: its.reduce((s, i) => s + (i.kind === "meal" ? mealKcal(i.m) : 0), 0) }; }));

  // A meal reads as one line: its name, what was in it, its total. Tap to edit the list.
  const Entry = (p: { i: Item; showTime: boolean }) => p.i.kind === "meal"
    ? <button class="row tap" style={{ "align-items": "flex-start" }} onClick={() => open({ name: "meal", mealId: (p.i as any).m.id })}>
        <Show when={p.showTime}><span class="mono faint" style={{ "font-size": "11.5px", width: "38px", "padding-top": "3px" }}>{t(p.i.at)}</span></Show>
        <span class="main"><div>{mealTitle((p.i as any).m)}</div><Show when={(p.i as any).m.items.length > 1}><div class="sub" style={{ overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap" }}>{(p.i as any).m.items.map((x: any) => x.name).join(", ")}</div></Show></span>
        <span class="val" style={{ "padding-top": "2px" }}>{E(mealKcal((p.i as any).m))}</span></button>
    : <button class="row tap" onClick={() => open({ name: "cook", cookId: (p.i as any).c.id })}>
        <Show when={p.showTime}><span class="mono faint" style={{ "font-size": "11.5px", width: "38px" }}>{t(p.i.at)}</span></Show>
        <span class="main muted">{(p.i as any).c.name}<div class="sub">{(p.i as any).c.done ? `Cooked ${(p.i as any).c.cookedG} g, to the fridge` : "Cooking"}</div></span></button>;

  return <div class="screen dayscreen">
    <div class="hdr">
      <DateNav title={isToday() ? "Today" : d().toLocaleDateString("en-AU", { weekday: "long" })} sub={d().toLocaleDateString("en-AU", { day: "numeric", month: "short" })} onPrev={() => send({ type: "SHIFT", n: -1 })} onNext={() => send({ type: "SHIFT", n: 1 })} />
      <div style={{ display: "flex", gap: "6px", "align-items": "center" }}>
        <ZoomPill v="day" />
      </div>
    </div>
    <div class="dsum">
      <div class="dsum-top">
        <Show when={dv().target} fallback={<><span class="mono dsum-big">{E(dv().total.kcal).replace(/ .*/, "")}</span><span class="dsum-of">{unit()} eaten</span><button class="dsum-goal" onClick={() => open({ name: "goals" })}>Set goal</button></>}>
          <span class="mono dsum-big" data-over={left() < 0 ? "" : undefined}>{E(Math.abs(left())).replace(/ .*/, "")}</span><span class="dsum-of">{left() < 0 ? "over" : "left"}</span>
          <span class="mono dsum-r">{E(dv().total.kcal).replace(/ .*/, "")}<i> / {E(dv().target!.kcal)}</i></span>
        </Show>
      </div>
      <div class="dsum-bar"><Show when={dv().target}>{(() => { const T = () => Math.max(dv().target!.kcal, dv().total.kcal);
        return <><i style={{ width: `${dv().total.p * 4 / T() * 100}%`, background: "var(--p)" }} /><i style={{ width: `${dv().total.c * 4 / T() * 100}%`, background: "var(--c)" }} /><i style={{ width: `${dv().total.f * 9 / T() * 100}%`, background: "var(--f)" }} /></>; })()}</Show></div>
      <div class="dsum-mac">
        <For each={[{ n: "Protein", v: dv().total.p, t: dv().target?.p, col: "var(--p)" }, { n: "Carbs", v: dv().total.c, t: dv().target?.c, col: "var(--c)" }, { n: "Fat", v: dv().total.f, t: dv().target?.f, col: "var(--f)" }]}>{(m) =>
          <span><i style={{ background: m.col }} />{m.n} <b class="mono">{Math.round(m.v)}<Show when={m.t}><small>/{m.t}</small></Show></b></span>}</For>
      </div>
    </div>
    {/* The diary: every meal sits in Breakfast, Lunch, Dinner or Snacks by its time; each food item is a line. */}
    <div class="dayscroll">
      <For each={DIARY}>{(name) => { const b = () => bands().find((x) => x.name === name)!; return <section class="dy">
        <div class="dy-h"><b>{name === "Snack" ? "Snacks" : name}</b><span class="mono">{b().total ? E(b().total) : ""}</span></div>
        <For each={b().items}>{(i) => i.kind === "meal"
          ? <For each={i.m.items}>{(e) => <button class="dy-row" onClick={() => open({ name: "meal", mealId: i.m.id })}>
              <span class="main"><span class="n">{e.name}</span><span class="sub">{fmtQty(e, entryUnits(e, state.foods, state.recipes))}</span></span>
              <span class="mono k">{E(macrosOf(e).kcal)}</span></button>}</For>
          : <button class="dy-row" onClick={() => open({ name: "cook", cookId: i.c.id })}><span class="main"><span class="n">{i.c.name}</span><span class="sub">{i.c.done ? `Cooked ${i.c.cookedG} g · fridge` : "Cooking"}</span></span></button>}</For>
        <button class="dy-add" onClick={() => open({ name: "meal", at: atBand(name) })}>Add food</button>
      </section>; }}</For>
    </div>
  </div>;
}
