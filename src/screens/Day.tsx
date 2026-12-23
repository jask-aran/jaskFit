import { dayModel } from "../app/models/day";
import { state } from "../app/log";
import { reportSaveError } from "../port";
import { tween } from "../ui/tween";
import { For, Show } from "solid-js";
import { CalendarDays, Plus, Refrigerator, ScanBarcode } from "lucide-solid";
import { date, send, open, E, unit, today } from "../app/nav";
import { Page } from "../ui/kit";
import { Button } from "@/components/ui/controls";
import { macrosOf, entryUnits, fmtQty, isDish } from "../domain/entry";
import { DropMenu, Ring, holdable } from "../ui/food";
import { foodMenu } from "../app/takeOut";
import { takenText } from "../domain/amount";

const DIARY = ["Breakfast", "Lunch", "Snack", "Dinner"] as const;
const RANGE: Record<string, string> = { Breakfast: "06–10", Lunch: "11–14", Snack: "14–17", Dinner: "17–21" };

export default function Day() {
  const { dv, d, isToday, kg, lastW, photoUrl, nudge, tr, ref, left, atBand, nowBand, bands } = dayModel();
  const shownKcal = tween(() => dv().total.kcal);

  // Laid out to the design board's Day (home) screen (project/Main.dc.html), value for value.
  return <Page class="dayscreen bd" title={d().toLocaleDateString("en-AU", { weekday: "short" })} sub={d().toLocaleDateString("en-AU", { day: "numeric", month: "short" })} right={<Button variant="ghost" size="icon" aria-label="Week and month" onClick={() => send({ type: "VIEW", view: "week" })}><CalendarDays /></Button>}
    nav={{ prev: "Previous day", next: "Next day", go: (n) => send({ type: "SHIFT", n }), current: isToday(), today: () => send({ type: "DATE", date: today() }) }}>
    <div class="bd-pane">
    <div class="bd-hero">
      <div>
        {/* The day in two numbers: eaten, then the day's target (maintenance when no goal is set), and the unit. */}
        <div class="bd-kc"><span class="mono bd-big" data-over={left() < 0 && !ref().est ? "" : undefined}>{E(shownKcal()).replace(/ .*/, "")}</span><span class="mono bd-den"> / {E(ref().kcal)} {unit()}</span></div>
      </div>
      <button class="bd-w" aria-label="Weight" data-nudge={nudge() ? "" : undefined} onClick={() => open({ name: "weigh" })}>
        <Show when={photoUrl()}><span class="bd-pic"><img alt="" src={photoUrl()} /></span></Show>
        <span><span class="mono bd-kg">{lastW() ? `${lastW()!.kg.toFixed(1)} kg` : "Weigh in"}</span><Show when={kg()}><span class="bd-tr">trend {kg()!.toFixed(1)}{Math.abs(tr()) < 0.05 ? "" : tr() < 0 ? " ↓" : " ↑"}</span></Show></span>
      </button>
    </div>
    <div class="bd-mac"><For each={[{ n: "Protein", v: dv().total.p, t: ref().p, col: "var(--p)" }, { n: "Carbs", v: dv().total.c, t: ref().c, col: "var(--c)" }, { n: "Fat", v: dv().total.f, t: ref().f, col: "var(--f)" }]}>{(m) => <div>
      <div class="bd-mrow"><span class="lbl">{m.n}</span><span class="mono">{Math.round(m.v)}{m.t ? `/${Math.round(m.t)}` : ""}g</span></div>
      <div class="bd-bar"><i style={{ transform: `scaleX(${m.t ? Math.min(1, m.v / m.t) : 0})`, background: m.col }} /></div></div>}</For></div>
    {/* The day, a quiet line per meal with its hours and its two ways to add, then under it each food item with
        a ring of where its energy comes from, its name and its kcal. Hold a food for its menu. */}
    <div class="dayscroll">
      <For each={DIARY}>{(name) => { const b = () => bands().find((x) => x.name === name)!; return <div class="dl">
        <div class="dl-head">
          <button class="dl-band" onClick={() => open({ name: "meal", at: atBand(name) })} aria-label={name}><span>{name}</span><span class="mono">{RANGE[name]}</span></button>
          <span class="dl-acts" data-now={nowBand() === name ? "" : undefined}><button aria-label={`Scan into ${name}`} onClick={() => { open({ name: "meal", at: atBand(name) }); open({ name: "add", target: "meal", scan: true }); }}><ScanBarcode aria-hidden="true" /></button>
            <button aria-label={`Add to ${name}`} onClick={() => open({ name: "meal", at: atBand(name) })}><Plus aria-hidden="true" /></button></span></div>
        <Show when={b().items.length}><div class="dl-items">
          <For each={b().items}>{(i) => i.kind === "meal"
            ? <For each={i.m.items}>{(e) => <DropMenu label={`${e.name} actions`} align="right" block items={() => foodMenu(() => i.m, e, () => { open({ name: "meal", mealId: i.m.id }); open({ name: "amount", entry: e, target: "meal", editing: true }); }, reportSaveError)}
                trigger={(menu) => <button class="dl-row jf-row" {...holdable(menu, () => open({ name: "meal", mealId: i.m.id }))}>
                <span class="dl-n"><span class="dl-title">{e.name}</span><Show when={isDish(e) || e.unit}><span class="dl-q">{e.src.kind === "cook" ? <span class="from-pot"><Refrigerator aria-label="From the fridge" />{takenText(e, state)}</span> : fmtQty(e, entryUnits(e, state.foods, state.recipes))}</span></Show></span>
                <span class="mono dl-k">{E(macrosOf(e).kcal)}</span><Ring m={macrosOf(e)} /></button>} />}</For>
            : <button class="dl-row jf-row" onClick={() => open({ name: "cook", cookId: i.c.id })}><span class="dl-n"><span class="dl-title">{i.c.name} → fridge</span></span><span class="mono dl-k">cook</span><span class="dl-ring-sp" /></button>}</For>
        </div></Show>
      </div>; }}</For>
    </div>
    </div>
  </Page>;
}
