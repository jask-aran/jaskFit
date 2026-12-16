import { For, Show, createMemo, createSignal, onMount, onCleanup } from "solid-js";
import { Clock, List, Plus, Refrigerator, TrendingUp, CookingPot } from "lucide-solid";
import { state, saveSettings } from "../store/store";
import { BANDS, bandOf, dayView, currentKg, trend, weighIns, addDays, parseKey, mealTitle } from "../domain/calc";
import { date, send, open, E, unit, mealKcal, today } from "../ctx";
import { DateNav, Seg } from "../ui/kit";
import type { Meal, Cook } from "../domain/types";
import { photoUrl } from "../services/photos";

export function ZoomPill(p: { v: "day" | "week" | "month" }) {
  return <Seg label="Zoom" value={p.v} onChange={(v) => send({ type: "VIEW", view: v })} options={[{ v: "day", label: "D", aria: "Day" }, { v: "week", label: "W", aria: "Week" }, { v: "month", label: "M", aria: "Month" }]} />;
}
// A thin P/C/F proportion bar: a glance at what a meal was made of.
function MiniMacro(p: { m: Meal }) {
  const x = () => p.m.items.reduce((a, i) => ({ p: a.p + i.per100.p * i.g / 100 * 4, c: a.c + i.per100.c * i.g / 100 * 4, f: a.f + i.per100.f * i.g / 100 * 9 }), { p: 0, c: 0, f: 0 });
  return <span class="mini-mac"><i style={{ flex: x().p, background: "var(--p)" }} /><i style={{ flex: x().c, background: "var(--c)" }} /><i style={{ flex: x().f, background: "var(--f)" }} /></span>;
}
const t = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });


// A real day: 24 hours on a grid, the meal bands shaded behind, entries placed at their time. Tap an empty slot to add a meal then.
// Entries close together share one card, so nothing ever sits on top of anything else.
const PXH = 60, ROW = 48, GUT = 58;
const hrsOf = (ms: number) => { const d = new Date(ms); return d.getHours() + d.getMinutes() / 60; };
type TItem = { at: number; kind: "meal" | "cook"; m?: Meal; c?: Cook };
function Timeline(p: { items: TItem[]; bands: { name: string; from: number; to: number }[]; isToday: boolean; dayStart: number; weighAt?: number }) {
  let grid!: HTMLDivElement;
  const [now, setNow] = createSignal(Date.now()); const tm = setInterval(() => setNow(Date.now()), 60000); onCleanup(() => clearInterval(tm));
  const groups = createMemo(() => {
    const out: { y: number; items: TItem[] }[] = [];
    for (const it of p.items) {
      const y = hrsOf(it.at) * PXH, g = out[out.length - 1];
      if (g && y < g.y + g.items.length * ROW + 6) g.items.push(it); else out.push({ y, items: [it] });
    }
    return out;
  });
  onMount(() => { const sc = grid.closest(".dayscroll") as HTMLElement; const h = p.isToday ? hrsOf(Date.now()) - 2 : p.items.length ? hrsOf(p.items[0].at) - 1 : 7; requestAnimationFrame(() => sc.scrollTo({ top: grid.offsetTop + Math.max(0, h) * PXH - 16 })); });
  const tapAt = (e: MouseEvent) => { const q = Math.round((e.offsetY / PXH) * 4) / 4; open({ name: "meal", at: p.dayStart + Math.min(q, 23.75) * 3600000 }); };
  const lab = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? "am" : "pm"}`;
  const bandAt = (h: number) => p.bands.some((b) => Math.abs(b.from - h) < 0.4);
  return <div class="tl" ref={grid} style={{ height: `${24 * PXH + 8}px` }}>
    <For each={p.bands}>{(b) => <><div class="tl-band" style={{ top: `${b.from * PXH}px`, height: `${(Math.min(b.to, 24) - b.from) * PXH}px` }} /><div class="tl-bl" style={{ top: `${b.from * PXH + 2}px` }}>{b.name}</div></>}</For>
    <For each={Array.from({ length: 23 }, (_, i) => i + 1)}>{(h) => <><div class="tl-line" style={{ top: `${h * PXH}px` }} /><Show when={!bandAt(h)}><div class="tl-h mono" style={{ top: `${h * PXH - 6}px` }}>{lab(h)}</div></Show></>}</For>
    <div class="tl-hit" onClick={tapAt} />
    <For each={groups()}>{(g) => <div class="tl-ev" style={{ top: `${g.y}px` }}><For each={g.items}>{(i, k) => i.kind === "meal"
      ? <button class="tl-row" onClick={() => open({ name: "meal", mealId: i.m!.id })}><span class="main"><b>{mealTitle(i.m!)}</b><Show when={i.m!.items.length > 1 || i.m!.name}><span class="sub">{i.m!.items.map((x) => x.name).join(", ")}</span></Show></span><span class="tl-kc"><span class="mono k">{E(mealKcal(i.m!)).replace(/ .*/, "")}</span><MiniMacro m={i.m!} /></span></button>
      : <button class="tl-row cook" onClick={() => open({ name: "cook", cookId: i.c!.id })}><span class="main"><b>{i.c!.name}</b><span class="sub">{i.c!.done ? `Cooked ${i.c!.cookedG} g · fridge` : "Cooking"}</span></span><CookingPot size={15} class="faint" /></button>}</For></div>}</For>
    <Show when={p.isToday}><div class="tl-now" style={{ top: `${hrsOf(now()) * PXH}px` }}><span class="mono">{t(now())}</span></div></Show>
  </div>;
}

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
  const bands = createMemo(() => BANDS.map((b) => { const its = items().filter((i) => bandOf(i.at).name === b.name); return { ...b, items: its, total: its.reduce((s, i) => s + (i.kind === "meal" ? mealKcal(i.m) : 0), 0) }; }));
  const tl = () => state.settings.dayMode === "timeline";

  // A meal reads as one line: its name, what was in it, its total. Tap to edit the list.
  const Entry = (p: { i: Item; showTime: boolean }) => p.i.kind === "meal"
    ? <button class="row tap" style={{ "align-items": "flex-start" }} onClick={() => open({ name: "meal", mealId: (p.i as any).m.id })}>
        <Show when={p.showTime}><span class="mono faint" style={{ "font-size": "11.5px", width: "38px", "padding-top": "3px" }}>{t(p.i.at)}</span></Show>
        <span class="main"><div>{mealTitle((p.i as any).m)}</div><Show when={(p.i as any).m.items.length > 1 || (p.i as any).m.name}><div class="sub" style={{ overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap" }}>{(p.i as any).m.items.map((x: any) => x.name).join(", ")}</div></Show></span>
        <span class="val" style={{ "padding-top": "2px" }}>{E(mealKcal((p.i as any).m))}</span></button>
    : <button class="row tap" onClick={() => open({ name: "cook", cookId: (p.i as any).c.id })}>
        <Show when={p.showTime}><span class="mono faint" style={{ "font-size": "11.5px", width: "38px" }}>{t(p.i.at)}</span></Show>
        <span class="main muted">{(p.i as any).c.name}<div class="sub">{(p.i as any).c.done ? `Cooked ${(p.i as any).c.cookedG} g, to the fridge` : "Cooking"}</div></span></button>;

  return <div class="screen dayscreen">
    <div class="hdr">
      <DateNav title={isToday() ? "Today" : d().toLocaleDateString("en-AU", { weekday: "long" })} sub={d().toLocaleDateString("en-AU", { day: "numeric", month: "short" })} onPrev={() => send({ type: "SHIFT", n: -1 })} onNext={() => send({ type: "SHIFT", n: 1 })} />
      <div style={{ display: "flex", gap: "6px", "align-items": "center" }}>
        <button class="round" aria-label={tl() ? "Showing timeline, switch to meals" : "Showing meals, switch to timeline"} onClick={() => saveSettings({ dayMode: tl() ? "buckets" : "timeline" })}>{tl() ? <Clock size={16} /> : <List size={16} />}</button>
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
    <div class="dayscroll">
    <div class="section" style={{ "padding-top": "6px" }}>
      <Show when={tl()} fallback={<Show when={items().length} fallback={<div class="empty">Nothing logged</div>}>
          <For each={bands()}>{(b) => <div style={{ padding: "10px 0 4px" }}>
            <div style={{ display: "flex", "justify-content": "space-between" }}><b style={{ "font-weight": 600 }}>{b.name}</b><span class="mono muted" style={{ "font-size": "13px" }}>{b.items.length ? E(b.total) : ""}</span></div>
            <div><For each={b.items}>{(i) => <Entry i={i} showTime={false} />}</For></div>
            <Show when={!b.items.length}><div class="faint" style={{ "font-size": "13.5px", padding: "4px 0" }}>—</div></Show></div>}</For></Show>}>
        <Timeline items={items() as any} bands={bands()} isToday={isToday()} dayStart={d().getTime()} weighAt={lastW() && lastW()!.at >= d().getTime() ? lastW()!.at : undefined} />
      </Show>
    </div>
    </div>
  </div>;
}
