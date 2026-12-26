import * as foods from "../core/food";
import { screen } from "../ui/screen";
import { createPhotoUrl } from "../app/device";
import { fmt } from "../domain/amount";
import { parseKey } from "../domain/calc";
import { arrivals, rolling } from "../ui/arrive";
import { For, Show } from "solid-js";
import { CalendarDays, Plus, Refrigerator, ScanBarcode, Check, Scale } from "lucide-solid";
import { send, open, E, unit, today } from "../app/nav";
import { Page } from "../ui/kit";
import { Button } from "@/components/ui/controls";
import { DropMenu, Ring, holdable } from "../ui/food";
import { foodMenu } from "../ui/foodMenu";
import { GoalOver } from "../sheets/GoalPages";

const DIARY = ["Breakfast", "Lunch", "Snack", "Dinner"] as const;
const MACROS = [["Protein", "p"], ["Carbs", "c"], ["Fat", "f"]] as const;
const RANGE: Record<string, string> = { Breakfast: "06–10", Lunch: "11–14", Snack: "14–17", Dinner: "17–21" };

export default function Day() {
  const s = screen(foods.day()), d = () => s.data, on = () => parseKey(d().date), photoUrl = createPhotoUrl(() => d().photo ?? undefined);
  const arrive = arrivals(() => d().date);
  // The day's totals roll to their new figures, the bars growing with them: on a swipe, and when you come back from
  // adding something.
  const shown = rolling(() => ({ kcal: d().eaten.kcal, p: d().eaten.p, c: d().eaten.c, f: d().eaten.f }), ["kcal", "p", "c", "f"]);

  // Laid out to the design board's Day (home) screen (project/Main.dc.html), value for value.
  return <Page class="dayscreen bd" title={on().toLocaleDateString("en-AU", { weekday: "short" })} sub={on().toLocaleDateString("en-AU", { day: "numeric", month: "short" })} right={<Button variant="ghost" size="icon" aria-label="Week and month" onClick={() => send({ type: "VIEW", view: "week" })}><CalendarDays /></Button>}
    nav={{ prev: "Previous day", next: "Next day", go: (n) => send({ type: "SHIFT", n }), current: d().isToday, today: () => send({ type: "DATE", date: today() }) }}>
    <div class="bd-pane">
    <div class="bd-hero">
      <div>
        {/* The day in two numbers: eaten, then the day's target (maintenance when no goal is set), and the unit. */}
        <div class="bd-kc"><span class="mono bd-big" data-over={d().eaten.kcal > d().target.kcal && !d().target.estimated ? "" : undefined}>{E(shown.kcal()).replace(/ .*/, "")}</span><span class="mono bd-den"> / {E(d().target.kcal)} {unit()}</span></div>
      </div>
      <button class="bd-w" aria-label="Weight" data-due={d().isToday && d().weighedKg === null ? "" : undefined} data-done={d().weighedKg !== null ? "" : undefined} onClick={() => open({ name: "weigh" })}>
        {/* The picture's place is kept from the start: the photo loads a moment later, and the pill mustn't change size then. */}
        {/* One round slot in every state: scales until you've weighed, then a tick, or the photo you took with a tick on it. */}
        <span class="bd-pic"><Show when={d().photo && photoUrl() !== null} fallback={<Show when={d().weighedKg !== null} fallback={<Scale />}><Check /></Show>}><Show when={photoUrl()}><img alt="" src={photoUrl()!} /></Show></Show></span>
        <span><span class="mono bd-kg">{d().weighedKg !== null ? `${d().weighedKg!.toFixed(1)} kg` : "Weigh in"}</span><Show when={d().trendKg}><span class="bd-tr">trend {d().trendKg!.toFixed(1)}{Math.abs(d().trendWeekKg) < 0.05 ? "" : d().trendWeekKg < 0 ? " ↓" : " ↑"}</span></Show></span>
      </button>
    </div>
    {/* The three rows stay put (a list rebuilt on every change would have nothing to grow from). */}
    <div class="bd-mac"><For each={MACROS}>{([n, k]) => { const t = () => d().target[k]; return <div>
      <div class="bd-mrow"><span class="lbl">{n}</span><span class="mono">{Math.round(shown[k]())}{t() ? `/${Math.round(t()!)}` : ""}g</span></div>
      <div class="bd-bar"><i style={{ transform: `scaleX(${t() ? Math.min(1, shown[k]() / t()!) : 0})`, background: `var(--${k})` }} /></div></div>; }}</For></div>
    {/* The day, a quiet line per meal with its hours (what it comes to, once there's food in it) and its two ways to add, then under it each food item with
        a ring of where its energy comes from, its name and its kcal. Hold a food for its menu. */}
    <div class="dayscroll">
      <GoalOver over={d().goalOver} onNext={(is) => s.act("next", { is })} onGo={() => s.act("goOn")} />
      <For each={DIARY}>{(name) => { const b = () => d().meals.find((x) => x.name === name)!; return <div class="dl">
        <div class="dl-head" data-now={d().now === name ? "" : undefined}>
          <button class="dl-band" onClick={() => s.act("openMeal", { name })} aria-label={name}><span>{name}</span><Show when={b().kcal} fallback={<span class="mono">{RANGE[name]}</span>}><span class="mono dl-sum">{E(b().kcal)}</span></Show></button>
          <span class="dl-acts"><button aria-label={`Scan into ${name}`} onClick={() => s.act("scanInto", { name })}><ScanBarcode aria-hidden="true" /></button>
            <button aria-label={`Add to ${name}`} onClick={() => s.act("addTo", { name })}><Plus aria-hidden="true" /></button></span></div>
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
