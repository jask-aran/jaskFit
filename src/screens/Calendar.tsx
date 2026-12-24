import { rolling } from "../ui/arrive";
import * as core from "../core/food";
import { screen } from "../ui/screen";
import { Row } from "@/components/ui/row";
import { For, Show, Index } from "solid-js";
import { addDays, weekStart, parseKey } from "../domain/calc";
import { send, E, unit, today, open, toU } from "../app/nav";
import { FoodLogPeriod, AnalysisPeriod } from "../ui/AnalysisNav";
import { Page } from "../ui/kit";

type Cell = ReturnType<ReturnType<typeof core.week>["show"]>["days"][number];
type Average = ReturnType<ReturnType<typeof core.week>["show"]>["average"];
const goDay = (k: string) => { send({ type: "DATE", date: k }); send({ type: "VIEW", view: "day" }); };

// A week is its seven days as a list, like Home's meal bands: each day's kcal against its target and its macro split.
// Tap a day to open it. No hours grid: when in the day something was eaten is Home's business, not the week's.
export function Week() {
  const s = screen(core.week(), "days"), d = () => s.data, from = () => d().from, days = () => s.line("days");
  const range = () => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short" }).formatRange(parseKey(from()), parseKey(addDays(from(), 6)));
  return <Page class="analysis-page" title="Food log" onBack={() => send({ type: "VIEW", view: "day" })} right={<FoodLogPeriod value="week" />} swipe={(n) => send({ type: "SHIFT", n: 7 * n })}>
    <div class="analysis-pane">
    <AnalysisPeriod value="week" label={range()} current={from() === weekStart(today())} go={(n) => send({ type: "SHIFT", n: 7 * n })} />
    <RangeHeader of={d().average} days={days()} />
    <div class="wk-list">
      <For each={days()}>{(d) => { const dd = parseKey(d.date); const isT = d.date === today(); const fut = d.date > today(); const over = d.target && d.eaten.kcal > d.target.kcal;
        const tot = d.eaten.p * 4 + d.eaten.c * 4 + d.eaten.f * 9 || 1; const w = d.target ? Math.min(1, d.eaten.kcal / d.target.kcal) : d.logged ? 1 : 0;
        return <button class="wk-day" data-today={isT ? "" : undefined} data-future={fut ? "" : undefined} onClick={() => goDay(d.date)}>
          <span class="wk-d"><b>{dd.toLocaleDateString("en-AU", { weekday: "short" })}</b><span class="mono">{dd.getDate()}</span></span>
          <span class="wk-mid">
            <span class="wk-meals">{d.logged ? d.meals.join(" · ") : fut ? "" : "—"}</span>
            <Show when={d.logged}><span class="wk-bar"><span style={{ display: "flex", width: `${w * 100}%` }}><i style={{ flex: d.eaten.p * 4 / tot, background: "var(--p)" }} /><i style={{ flex: d.eaten.c * 4 / tot, background: "var(--c)" }} /><i style={{ flex: d.eaten.f * 9 / tot, background: "var(--f)" }} /></span></span></Show>
          </span>
          <span class="mono wk-k" data-over={over ? "" : undefined}>{d.logged ? E(d.eaten.kcal).replace(/ .*/, "") : ""}<Show when={d.target && d.logged}><small> / {E(d.target!.kcal).replace(/ .*/, "")}</small></Show></span>
        </button>; }}</For>
    </div>
    </div>
  </Page>;
}

export function Month() {
  const s = screen(core.month(), "cells", "goals"), d = () => s.data, first = () => d().first, cells = () => s.line("cells"), sel = () => d().picked, date = () => sel().date, moveMonth = (n: -1 | 1) => s.act(n < 0 ? "earlier" : "later");
  const goalSays = (g: ReturnType<typeof s.line<"goals">>[number]) => (g.targetKg ? `${g.targetKg} kg${g.targetDate ? ` by ${parseKey(g.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` : ""}` : `${E(g.kcal)} / day`) + (g.budget !== null ? ` · ${E(g.budget).replace(/ .*/, "")}` : "");
  const t = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return <Page class="analysis-page" title="Food log" onBack={() => send({ type: "VIEW", view: "day" })} right={<FoodLogPeriod value="month" />} swipe={moveMonth}>
    <div class="analysis-pane">
    <AnalysisPeriod value="month" label={parseKey(first()).toLocaleDateString("en-AU", { month: "long", year: "numeric" })} current={first().slice(0, 7) === today().slice(0, 7)} go={moveMonth} />
    <RangeHeader of={d().average} days={cells().filter((d) => d.inMonth)} />
    <div style={{ padding: "var(--space-lg) var(--space-lg) 0" }}>
      <div style={{ display: "grid", "grid-template-columns": "repeat(7, minmax(0,1fr))" }}><For each={["M", "T", "W", "T", "F", "S", "S"]}>{(x) => <div class="lbl" style={{ "text-align": "center", "font-size": "var(--text-label)", "padding-bottom": "var(--space-sm)" }}>{x}</div>}</For></div>
      <div style={{ position: "relative", display: "grid", "grid-template-columns": "repeat(7, minmax(0,1fr))", "grid-auto-rows": "var(--size-4xl)", "border-top": "var(--hairline) solid var(--border)" }}>
        <For each={cells()}>{(d) => { const dd = parseKey(d.date); const inM = d.inMonth; const isT = d.date === today(); const isSel = d.date === date(); const over = d.target && d.eaten.kcal > d.target.kcal; const w = d.target ? Math.min(1, d.eaten.kcal / d.target.kcal) * 34 : Math.min(1, d.eaten.kcal / 2500) * 34; const tot = d.eaten.p * 4 + d.eaten.c * 4 + d.eaten.f * 9 || 1;
          return <button class="mo-cell" onClick={() => send({ type: "DATE", date: d.date })} style={{ position: "relative", "border-bottom": "var(--hairline) solid var(--border)", "padding-top": "var(--space-xs)", background: isSel && !isT ? "var(--tint)" : "none", "border-radius": isSel ? "var(--radius-control)" : "0" }} aria-label={dd.toDateString()}>
            <div style={{ display: "flex", "justify-content": "center" }}><span style={{ width: "var(--space-2xl)", height: "var(--space-2xl)", "border-radius": "var(--radius-round)", display: "grid", "place-items": "center", "font-size": "var(--text-caption)", background: isT ? "var(--fg)" : "none", color: isT ? "var(--on-fg)" : !inM || d.date > today() ? "var(--faint)" : "var(--fg)", "font-weight": isT ? 600 : 400 }}>{dd.getDate()}</span></div>
            <Show when={d.logged}><div class="mono mo-k" data-over={over ? "" : undefined}>{(toU(d.eaten.kcal) / 1000).toFixed(1)}k</div>
              <div class="mo-bar"><i style={{ width: `${w * d.eaten.p * 4 / tot}px`, background: "var(--p)" }} /><i style={{ width: `${w * d.eaten.c * 4 / tot}px`, background: "var(--c)" }} /><i style={{ width: `${w * d.eaten.f * 9 / tot}px`, background: "var(--f)" }} /></div></Show>
            <Show when={d.photo}><span style={{ position: "absolute", top: "var(--space-sm)", right: "var(--space-sm)", width: "var(--track-size)", height: "var(--track-size)", "border-radius": "var(--radius-round)", background: "var(--muted)" }} /></Show>
          </button>; }}</For>
        <For each={s.line("goals")}>{(g) => <button class="mo-goal" data-cur={g.running ? "" : undefined} onClick={() => open({ name: "goals" })} style={{ left: `calc(${g.from} * 100% / 7 + var(--space-xs))`, width: `calc(${g.to - g.from + 1} * 100% / 7 - var(--icon-dot))`, top: `calc(${g.row + 1} * var(--size-4xl) - var(--icon-xl))` }}>{goalSays(g)}</button>}</For>
      </div>
    </div>
    <div class="section">
      <div style={{ display: "flex", "justify-content": "space-between", "align-items": "baseline", "margin-bottom": "var(--space-sm)" }}>
        <button onClick={() => goDay(date())} style={{ "text-align": "left" }}><b style={{ "font-size": "var(--text-body)" }}>{parseKey(date()).toLocaleDateString("en-AU", { weekday: "short", day: "numeric" })}</b> <span class="muted" style={{ "font-size": "var(--text-row)" }}>{date() === today() ? "Today" : "Open day ›"}</span></button>
        <span class="mono" style={{ "font-size": "var(--text-row)" }}>{E(sel().kcal)}<Show when={sel().targetKcal !== null}><span class="muted"> / {E(sel().targetKcal!)}</span></Show></span>
      </div>
      <div class="rows">
        <Show when={sel().weighIn}>{(w) => <Row lead={<span class="mono">{t(w().at)}</span>} label="Weigh-in" meta={`${w().kg.toFixed(1)} kg`} />}</Show>
        <For each={sel().meals}>{(m) => <Row element="button" onClick={() => open({ name: "meal", mealId: m.id })} lead={<span class="mono">{t(m.at)}</span>} label={m.name} context={m.foods > 1 ? `${m.foods} items` : undefined} meta={E(m.kcal)} />}</For>
        <For each={sel().cooks}>{(c) => <Row element="button" quiet onClick={() => open({ name: "cook", cookId: c.id })} lead={<span class="mono">{t(c.at)}</span>} label={c.name} detail={`Cooked ${c.cookedG} g · to the fridge`} />}</For>
        <Show when={!sel().meals.length && !sel().weighIn && !sel().cooks.length}><div class="empty" style={{ padding: "var(--space-lg) 0" }}>Nothing logged.</div></Show>
      </div>
    </div>
    </div>
  </Page>;
}

// Spec: week and month keep the day header, made cumulative. Daily average vs the daily target,
// the period's total vs its summed target, and a small trend of each day.
function RangeHeader(p: { of: Average; days: Cell[] }) {
  const macro = (k: "p" | "c" | "f") => p.of.macros.find(x => x.macro === k)!;
  const max = () => Math.max(1, ...p.days.map((d) => Math.max(d.eaten.kcal, d.target?.kcal ?? 0)));
  const shown = rolling(() => ({ kcal: p.of.kcal, p: macro("p").g, c: macro("c").g, f: macro("f").g }), ["kcal", "p", "c", "f"]);
  return <div class="nutrition-summary">
    <div class="nutrition-summary-top">
      <div><div class="lbl">Daily average</div><div class="bd-kc"><span class="mono bd-big" data-over={p.of.over ? "" : undefined}>{p.of.logged ? E(shown.kcal()).replace(/ .*/, "") : "—"}</span><Show when={p.of.targetKcal}><span class="mono bd-den"> / {E(p.of.targetKcal!)} {unit()}</span></Show></div></div>
      <div class="nutrition-count"><span class="lbl">Logged days</span><span class="mono">{p.of.logged} / {p.of.days}</span></div>
    </div>
    <div class="bd-mac"><For each={[{ name: "Protein", key: "p" as const, col: "var(--p)" }, { name: "Carbs", key: "c" as const, col: "var(--c)" }, { name: "Fat", key: "f" as const, col: "var(--f)" }]}>{(x) => <div>
      <div class="bd-mrow"><span class="lbl">{x.name}</span><span class="mono">{Math.round(shown[x.key]())}<Show when={macro(x.key).targetG}>/{macro(x.key).targetG}</Show>g</span></div>
      <div class="bd-bar"><i style={{ transform: `scaleX(${macro(x.key).targetG ? Math.min(1, shown[x.key]() / macro(x.key).targetG!) : 0})`, background: x.col }} /></div>
    </div>}</For></div>
    <div class="nutrition-total">Total <span class="mono">{E(p.of.totalKcal)} / {E(p.of.totalTargetKcal)} {unit()}</span></div>
    <Show when={p.days.length === 7}><div class="nutrition-chart"><div class="lbl">Daily intake</div><div class="nutrition-bars"><Show when={!p.of.logged}><span class="nutrition-chart-empty">No meals logged</span></Show><Index each={p.days}>{(d) => <div><span class="nutrition-bar"><i style={{ height: `${d().logged ? Math.max(4, d().eaten.kcal / max() * 100) : 0}%` }} /></span><span>{parseKey(d().date).toLocaleDateString("en-AU", { weekday: "short" })}</span></div>}</Index></div></div></Show>
  </div>;
}
