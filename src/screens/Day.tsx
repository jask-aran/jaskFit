import { For, Show, createMemo, createSignal, onMount, onCleanup } from "solid-js";
import { ChevronLeft, ChevronRight, TrendingUp } from "lucide-solid";
import { state, saveSettings, putEvent, deleteEvent } from "../store/store";
import { toast } from "../ui/kit";
import { BANDS, bandOf, dayView, currentKg, trend, weighIns, addDays, parseKey, mealTitle, mealTotal, uid, maintenance, gramsFromSplit, PRESETS } from "../domain/calc";
import { date, send, open, E, unit, mealKcal, today } from "../ctx";
import { Seg } from "../ui/kit";
import type { Meal, Cook } from "../domain/types";
import { photoUrl } from "../services/photos";
import { macrosOf, entryUnits, fmtQty, isDish, copy } from "../domain/entry";

// The one header of Day, Week and Month: back and forward around the period's name, Today when you've moved off it,
// and the D / W / M zoom. Same place, same parts, whichever zoom you're at.
export function PeriodHeader(p: { v: "day" | "week" | "month"; title: string; sub: string; prev: string; next: string; onPrev: () => void; onNext: () => void; current: boolean }) {
  return <div class="bd-hdr">
    <div class="bd-nav">
      <button class="bd-chev" aria-label={p.prev} onClick={p.onPrev}><ChevronLeft size={18} stroke-width={2} /></button>
      <div class="bd-title"><div>{p.title}</div><div class="lbl">{p.sub}</div></div>
      <button class="bd-chev" aria-label={p.next} onClick={p.onNext}><ChevronRight size={18} stroke-width={2} /></button>
    </div>
    <div class="bd-right">
      <Show when={!p.current}><button class="bd-today" onClick={() => send({ type: "DATE", date: today() })}>Today</button></Show>
      <ZoomPill v={p.v} />
    </div>
  </div>;
}
export function ZoomPill(p: { v: "day" | "week" | "month" }) {
  return <Seg label="Zoom" value={p.v} onChange={(v) => send({ type: "VIEW", view: v })} options={[{ v: "day", label: "D", aria: "Day" }, { v: "week", label: "W", aria: "Week" }, { v: "month", label: "M", aria: "Month" }]} />;
}
// A thin P/C/F proportion bar: a glance at what a meal was made of.
function MiniMacro(p: { m: Meal }) {
  const x = () => { const t = mealTotal(p.m); return { p: t.p * 4, c: t.c * 4, f: t.f * 9 }; };
  return <span class="mini-mac"><i style={{ flex: x().p, background: "var(--p)" }} /><i style={{ flex: x().c, background: "var(--c)" }} /><i style={{ flex: x().f, background: "var(--f)" }} /></span>;
}
const t = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });


const DIARY = ["Breakfast", "Lunch", "Snack", "Dinner"] as const;
const RANGE: Record<string, string> = { Breakfast: "06–10", Lunch: "11–14", Snack: "14–17", Dinner: "17–21" };

// A food item's energy split as a ring: protein, carbs, fat, by the energy each gives.
function MacroRing(p: { m: { p: number; c: number; f: number } }) {
  const r = 7, C = 2 * Math.PI * r;
  const segs = () => { const e = [p.m.p * 4, p.m.c * 4, p.m.f * 9], t = e[0] + e[1] + e[2] || 1; let at = 0;
    return e.map((v, k) => { const len = (v / t) * C; const s = { len, at, col: ["var(--p)", "var(--c)", "var(--f)"][k] }; at += len; return s; }); };
  return <svg class="dl-ring" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r={r} class="dl-ring-bg" />
    <For each={segs()}>{(s) => <circle cx="9" cy="9" r={r} stroke={s.col} stroke-dasharray={`${Math.max(0, s.len - 0.6)} ${C}`} stroke-dashoffset={-s.at} transform="rotate(-90 9 9)" />}</For></svg>;
}

export default function Day() {
  const dv = createMemo(() => dayView(state.events, date()));
  const d = () => parseKey(date());
  const isToday = () => date() === today();
  const kg = createMemo(() => currentKg(state.events));
  const lastW = createMemo(() => { const ws = weighIns(state.events).filter((w) => w.at <= parseKey(addDays(date(), 1)).getTime()); return ws[ws.length - 1]; });
  const tr = createMemo(() => { const x = trend(weighIns(state.events)); return x.length > 1 ? x[x.length - 1].trend - x[Math.max(0, x.length - 8)].trend : 0; });
  // With no goal the day is measured against your maintenance (balanced split), marked as such, so there is always a reference.
  const ref = createMemo(() => { if (dv().target) return { ...dv().target!, est: false }; const k = maintenance(state.events, state.settings, date()).kcal; return { kcal: k, ...gramsFromSplit(k, PRESETS.Balanced), est: true }; });
  const left = () => ref().kcal - dv().total.kcal;
  type Item = { at: number; kind: "meal"; m: Meal } | { at: number; kind: "cook"; c: Cook };
  const items = createMemo<Item[]>(() => [...dv().meals.map((m) => ({ at: m.at, kind: "meal" as const, m })), ...dv().cooks.map((c) => ({ at: c.at, kind: "cook" as const, c }))].sort((a, b) => a.at - b.at));
  const atBand = (name: string) => { const b = BANDS.find((x) => x.name === name)!; const t = new Date(d()); t.setHours(Math.floor(b.at), (b.at % 1) * 60); return t.getTime(); };
  // Yesterday's meals in a band, offered on an empty band today as one tap to log the same again.
  const yesterday = (name: string) => dayView(state.events, addDays(date(), -1)).meals.filter((m) => bandOf(m.at).name === name);
  const again = async (name: string) => { const ms = yesterday(name); const m: Meal = { id: uid(), kind: "meal", at: atBand(name), items: ms.flatMap((x) => x.items.map(copy)) }; await putEvent(m); toast(`Logged ${mealTitle(m)} again · ${E(mealTotal(m).kcal)}`, () => deleteEvent(m)); };
  const bands = createMemo(() => BANDS.map((b) => { const its = items().filter((i) => bandOf(i.at).name === b.name); return { ...b, items: its, total: its.reduce((s, i) => s + (i.kind === "meal" ? mealKcal(i.m) : 0), 0) }; }));

  // Laid out to the design board's Day (home) screen (project/Main.dc.html), value for value.
  return <div class="screen dayscreen bd">
    <PeriodHeader v="day" title={isToday() ? "Today" : d().toLocaleDateString("en-AU", { weekday: "long" })} sub={d().toLocaleDateString("en-AU", { day: "numeric", month: "short" })} prev="Previous day" next="Next day" onPrev={() => send({ type: "SHIFT", n: -1 })} onNext={() => send({ type: "SHIFT", n: 1 })} current={isToday()} />
    <div class="bd-hero">
      <div>
        {/* The day in two numbers: eaten, then the day's target (maintenance when no goal is set), and the unit. */}
        <div class="bd-kc"><span class="mono bd-big" data-over={left() < 0 && !ref().est ? "" : undefined}>{E(dv().total.kcal).replace(/ .*/, "")}</span><span class="mono bd-den"> / {E(ref().kcal)} {unit()}</span></div>
      </div>
      <button class="bd-w" aria-label="Weight" onClick={() => open({ name: "weigh" })}>
        <span class="bd-pic"><Show when={lastW()?.photos?.[0]} fallback={<TrendingUp size={14} />}><img alt="" src={photoUrl(lastW()!.photos[0])} /></Show></span>
        <span><span class="mono bd-kg">{lastW() ? `${lastW()!.kg.toFixed(1)} kg` : "Weigh in"}</span><Show when={lastW() && kg()}><span class="bd-tr">trend {kg()!.toFixed(1)}{Math.abs(tr()) < 0.05 ? "" : tr() < 0 ? " ↓" : " ↑"}</span></Show></span>
      </button>
    </div>
    <div class="bd-mac"><For each={[{ n: "Protein", v: dv().total.p, t: ref().p, col: "var(--p)" }, { n: "Carbs", v: dv().total.c, t: ref().c, col: "var(--c)" }, { n: "Fat", v: dv().total.f, t: ref().f, col: "var(--f)" }]}>{(m) => <div>
      <div class="bd-mrow"><span class="lbl">{m.n}</span><span class="mono">{Math.round(m.v)}{m.t ? `/${Math.round(m.t)}` : ""}g</span></div>
      <div class="bd-bar"><i style={{ width: `${m.t ? Math.min(100, (m.v / m.t) * 100) : 0}%`, background: m.col }} /></div></div>}</For></div>
    {/* The day, as the design board has it: a row per meal (its hours and name on the left), then each food item with
        a ring of where its energy comes from, its name and its kcal. Meals sit in a row by their time. */}
    <div class="dayscroll">
      <For each={DIARY}>{(name) => { const b = () => bands().find((x) => x.name === name)!; return <div class="dl">
        <button class="dl-band" onClick={() => open({ name: "meal", at: atBand(name) })} aria-label={`Add to ${name}`}><span class="mono">{RANGE[name]}</span><span>{name}</span></button>
        <div class="dl-items">
          <For each={b().items} fallback={<Show when={yesterday(name).length} fallback={<button class="dl-empty" onClick={() => open({ name: "meal", at: atBand(name) })}>Nothing yet</button>}>
            <button class="dl-again" onClick={() => again(name)}><span>Again: {yesterday(name).map(mealTitle).join(", ")}</span><span class="mono">{E(yesterday(name).reduce((t, m) => t + mealTotal(m).kcal, 0)).replace(/ .*/, "")}</span></button></Show>}>{(i) => i.kind === "meal"
            ? <For each={i.m.items}>{(e) => <button class="dl-row" onClick={() => open({ name: "meal", mealId: i.m.id })}>
                <span class="dl-n">{e.name}<Show when={isDish(e) || e.unit}><span class="dl-q"> · {fmtQty(e, entryUnits(e, state.foods, state.recipes))}</span></Show></span>
                <span class="mono dl-k">{E(macrosOf(e).kcal)}</span><MacroRing m={macrosOf(e)} /></button>}</For>
            : <button class="dl-row" onClick={() => open({ name: "cook", cookId: i.c.id })}><span class="dl-n">{i.c.name} → fridge</span><span class="mono dl-k">cook</span><span class="dl-ring-sp" /></button>}</For>
        </div>
      </div>; }}</For>
    </div>
  </div>;
}
