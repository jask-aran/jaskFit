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
  const sub = () => parseKey(day()).toLocaleDateString("en-AU", { day: "numeric", month: "long" });

  return <div class="day">
    <header class="day-hdr">
      <button class="icon-btn" aria-label="Previous day" onClick={() => shiftDay(-1)}><ChevronLeft size={24} /></button>
      <button class="day-title" onClick={() => setDay(today())}><b>{title()}</b><span>{sub()}</span></button>
      <button class="icon-btn" aria-label="Next day" disabled={day() >= today()} onClick={() => shiftDay(1)}><ChevronRight size={24} /></button>
    </header>

    <section class="totals">
      <div class="kcal"><span class="mono">{r(dv().total.kcal).toLocaleString("en-AU")}</span> kcal</div>
      <div class="macros mono">
        <span><i style={{ background: "var(--p)" }} />P {r(dv().total.p)}g</span>
        <span><i style={{ background: "var(--c)" }} />C {r(dv().total.c)}g</span>
        <span><i style={{ background: "var(--f)" }} />F {r(dv().total.f)}g</span>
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
