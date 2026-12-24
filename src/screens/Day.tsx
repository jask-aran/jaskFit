import * as foods from "../core/food";
import { screen } from "../ui/screen";
import { createPhotoUrl } from "../app/device";
import { fmt } from "../domain/amount";
import { parseKey } from "../domain/calc";
import { arrivals } from "../ui/arrive";
import { tween } from "../ui/tween";
import { For, Show } from "solid-js";
import { CalendarDays, Plus, Refrigerator, ScanBarcode } from "lucide-solid";
import { send, open, E, unit, today } from "../app/nav";
import { Page } from "../ui/kit";
import { Button } from "@/components/ui/controls";
import { DropMenu, Ring, holdable } from "../ui/food";
import { foodMenu } from "../ui/foodMenu";
import { GoalOver } from "../sheets/GoalPages";

const DIARY = ["Breakfast", "Lunch", "Snack", "Dinner"] as const;
const RANGE: Record<string, string> = { Breakfast: "06–10", Lunch: "11–14", Snack: "14–17", Dinner: "17–21" };

export default function Day() {
  const s = screen(foods.day()), d = () => s.data, on = () => parseKey(d().date), photoUrl = createPhotoUrl(() => d().photo ?? undefined);
  const arrive = arrivals(() => d().date);
  const shownKcal = tween(() => d().eaten.kcal);

  // Laid out to the design board's Day (home) screen (project/Main.dc.html), value for value.
  return <Page class="dayscreen bd" title={on().toLocaleDateString("en-AU", { weekday: "short" })} sub={on().toLocaleDateString("en-AU", { day: "numeric", month: "short" })} right={<Button variant="ghost" size="icon" aria-label="Week and month" onClick={() => send({ type: "VIEW", view: "week" })}><CalendarDays /></Button>}
    nav={{ prev: "Previous day", next: "Next day", go: (n) => send({ type: "SHIFT", n }), current: d().isToday, today: () => send({ type: "DATE", date: today() }) }}>
    <div class="bd-pane">
    <div class="bd-hero">
      <div>
        {/* The day in two numbers: eaten, then the day's target (maintenance when no goal is set), and the unit. */}
        <div class="bd-kc"><span class="mono bd-big" data-over={d().eaten.kcal > d().target.kcal && !d().target.estimated ? "" : undefined}>{E(shownKcal()).replace(/ .*/, "")}</span><span class="mono bd-den"> / {E(d().target.kcal)} {unit()}</span></div>
      </div>
      <button class="bd-w" aria-label="Weight" data-nudge={d().nudge ? "" : undefined} onClick={() => open({ name: "weigh" })}>
        <Show when={photoUrl()}><span class="bd-pic"><img alt="" src={photoUrl()} /></span></Show>
        <span><span class="mono bd-kg">{d().weighedKg !== null ? `${d().weighedKg!.toFixed(1)} kg` : "Weigh in"}</span><Show when={d().trendKg}><span class="bd-tr">trend {d().trendKg!.toFixed(1)}{Math.abs(d().trendWeekKg) < 0.05 ? "" : d().trendWeekKg < 0 ? " ↓" : " ↑"}</span></Show></span>
      </button>
    </div>
    <div class="bd-mac"><For each={[{ n: "Protein", v: d().eaten.p, t: d().target.p, col: "var(--p)" }, { n: "Carbs", v: d().eaten.c, t: d().target.c, col: "var(--c)" }, { n: "Fat", v: d().eaten.f, t: d().target.f, col: "var(--f)" }]}>{(m) => <div>
      <div class="bd-mrow"><span class="lbl">{m.n}</span><span class="mono">{Math.round(m.v)}{m.t ? `/${Math.round(m.t)}` : ""}g</span></div>
      <div class="bd-bar"><i style={{ transform: `scaleX(${m.t ? Math.min(1, m.v / m.t) : 0})`, background: m.col }} /></div></div>}</For></div>
    {/* The day, a quiet line per meal with its hours and its two ways to add, then under it each food item with
        a ring of where its energy comes from, its name and its kcal. Hold a food for its menu. */}
    <div class="dayscroll">
      <GoalOver over={d().goalOver} onNext={(is) => s.act("next", { is })} onGo={() => s.act("goOn")} />
      <For each={DIARY}>{(name) => { const b = () => d().meals.find((x) => x.name === name)!; return <div class="dl">
        <div class="dl-head">
          <button class="dl-band" onClick={() => s.act("openMeal", { name })} aria-label={name}><span>{name}</span><span class="mono">{RANGE[name]}</span></button>
          <span class="dl-acts" data-now={d().now === name ? "" : undefined}><button aria-label={`Scan into ${name}`} onClick={() => s.act("scanInto", { name })}><ScanBarcode aria-hidden="true" /></button>
            <button aria-label={`Add to ${name}`} onClick={() => s.act("openMeal", { name })}><Plus aria-hidden="true" /></button></span></div>
        <Show when={b().items.length}><div class="dl-items">
          <For each={b().items}>{(e) => e.kind === "food"
            ? <DropMenu label={`${e.name} actions`} align="right" block items={() => foodMenu(e, () => s.act("changeAmount", { meal: e.meal, food: e.id }), () => s.act("remove", { meal: e.meal, food: e.id }))}
                trigger={(menu) => <button ref={arrive} class="dl-row jf-row" {...holdable(menu, () => open({ name: "meal", mealId: e.meal }))}>
                <span class="dl-n"><span class="dl-title">{e.name}</span><Show when={e.amount}><span class="dl-q">{e.fromPot ? <span class="from-pot"><Refrigerator aria-label="From the fridge" />{e.amount}</span> : e.amount}</span></Show></span>
                <span class="mono dl-k">{E(e.kcal)}</span><Ring m={e} /></button>} />
            : <button ref={arrive} class="dl-row jf-row" onClick={() => open({ name: "cook", cookId: e.id })}><span class="dl-n"><span class="dl-title">{e.name}</span><span class="dl-q"><span class="from-pot"><Refrigerator aria-hidden="true" />Cooked · {e.portions ? `${e.portions} ${e.portions === 1 ? "portion" : "portions"}` : `${fmt(e.cookedG)} g`}</span></span></span></button>}</For>
        </div></Show>
      </div>; }}</For>
    </div>
    </div>
  </Page>;
}
