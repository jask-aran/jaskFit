// The day: totals at the top, everything eaten in time order, Scan and Add at the bottom.
import { For, Show, createMemo } from "solid-js";
import { ChevronLeft, ChevronRight, ScanBarcode, Plus } from "lucide-solid";
import { state } from "./store/store";
import { dayView, parseKey } from "./domain/calc";
import { macrosOf, entryUnits, fmtQty } from "./domain/entry";
import { day, setDay, shiftDay, today, setSheet } from "./nav";

const hm = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const r = Math.round;

export default function Day() {
  const dv = createMemo(() => dayView(state.events, day()));
  const rows = createMemo(() => dv().meals.flatMap((m) => m.items.map((e) => ({ m, e }))));
  const title = () => {
    const d = parseKey(day()), diff = Math.round((parseKey(today()).getTime() - d.getTime()) / 864e5);
    return diff === 0 ? "Today" : diff === 1 ? "Yesterday" : d.toLocaleDateString("en-AU", { weekday: "long" });
  };
  const left = () => (dv().target?.kcal ?? 0) - dv().total.kcal;
  const fmt = (k: number) => r(k).toLocaleString("en-AU");
  const sub = () => parseKey(day()).toLocaleDateString("en-AU", { day: "numeric", month: "long" });

  return <div class="day">
    <header class="hdr">
      <div class="hdr-nav">
        <button class="icon-btn" aria-label="Previous day" onClick={() => shiftDay(-1)}><ChevronLeft size={20} /></button>
        <button class="hdr-title" onClick={() => setDay(today())}><b>{title()}</b><span>{sub()}</span></button>
        <button class="icon-btn" aria-label="Next day" disabled={day() >= today()} onClick={() => shiftDay(1)}><ChevronRight size={20} /></button>
      </div>
    </header>

    {/* The day summary: what's left of the goal (or what's eaten when there's no goal), a P/C/F bar, then each macro. */}
    <section class="dsum">
      <div class="dsum-top">
        <Show when={dv().target} fallback={<><span class="mono dsum-big">{fmt(dv().total.kcal)}</span><span class="dsum-of">kcal eaten</span></>}>
          <span class="mono dsum-big" data-over={left() < 0 ? "" : undefined}>{fmt(Math.abs(left()))}</span><span class="dsum-of">{left() < 0 ? "over" : "left"}</span>
          <span class="mono dsum-r">{fmt(dv().total.kcal)}<i> / {fmt(dv().target!.kcal)}</i></span>
        </Show>
      </div>
      <div class="dsum-bar">{(() => { const T = () => Math.max(dv().target?.kcal ?? dv().total.kcal, dv().total.kcal, 1);
        return <><i style={{ width: `${dv().total.p * 4 / T() * 100}%`, background: "var(--p)" }} /><i style={{ width: `${dv().total.c * 4 / T() * 100}%`, background: "var(--c)" }} /><i style={{ width: `${dv().total.f * 9 / T() * 100}%`, background: "var(--f)" }} /></>; })()}</div>
      <div class="dsum-mac">
        <For each={[{ n: "Protein", v: dv().total.p, t: dv().target?.p, col: "var(--p)" }, { n: "Carbs", v: dv().total.c, t: dv().target?.c, col: "var(--c)" }, { n: "Fat", v: dv().total.f, t: dv().target?.f, col: "var(--f)" }]}>{(m) =>
          <span><i style={{ background: m.col }} />{m.n} <b class="mono">{r(m.v)}<Show when={m.t}><small>/{m.t}</small></Show></b></span>}</For>
      </div>
    </section>

    <main class="log">
      <Show when={rows().length} fallback={<div class="empty">Nothing eaten yet.<br />Scan a barcode or add a food.</div>}>
        <For each={rows()}>{({ m, e }) =>
          <button class="item" onClick={() => setSheet({ name: "amount", entry: e, meal: m })}>
            <span class="t mono">{hm(m.at)}</span>
            <span class="n"><b>{e.name}</b><small>{fmtQty(e, entryUnits(e, state.foods))}</small></span>
            <span class="k mono">{r(macrosOf(e).kcal)}</span>
          </button>}</For>
      </Show>
    </main>

    <nav class="actions">
      <button class="btn" onClick={() => setSheet({ name: "add" })}><Plus size={20} />Add</button>
      <button class="btn primary" onClick={() => setSheet({ name: "scan" })}><ScanBarcode size={20} />Scan</button>
    </nav>
  </div>;
}
