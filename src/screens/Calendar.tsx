import { weekModel, monthModel, rangeHeaderModel } from "../app/models/calendar";
import { Row } from "@/components/ui/row";
import { For, Show } from "solid-js";
import { type DayView, mealTitle, weekStart, parseKey } from "../domain/calc";
import { date, send, E, unit, mealKcal, today, open, toU } from "../app/nav";
import { FoodLogPeriod, AnalysisPeriod } from "../ui/AnalysisNav";
import { Page } from "../ui/kit";

const goDay = (k: string) => { send({ type: "DATE", date: k }); send({ type: "VIEW", view: "day" }); };

// A week is its seven days as a list, like Home's meal bands: each day's kcal against its target and its macro split.
// Tap a day to open it. No hours grid: when in the day something was eaten is Home's business, not the week's.
export function Week() {
  const { from, days, range } = weekModel();
  return <Page class="analysis-page" title="Food log" onBack={() => send({ type: "VIEW", view: "day" })} right={<FoodLogPeriod value="week" />} swipe={(n) => send({ type: "SHIFT", n: 7 * n })}>
    <div class="analysis-pane">
    <AnalysisPeriod value="week" label={range()} current={from() === weekStart(today())} go={(n) => send({ type: "SHIFT", n: 7 * n })} />
    <RangeHeader days={days()} />
    <div class="wk-list">
      <For each={days()}>{(d) => { const dd = parseKey(d.date); const isT = d.date === today(); const fut = d.date > today(); const over = d.target && d.total.kcal > d.target.kcal;
        const tot = d.total.p * 4 + d.total.c * 4 + d.total.f * 9 || 1; const w = d.target ? Math.min(1, d.total.kcal / d.target.kcal) : d.meals.length ? 1 : 0;
        return <button class="wk-day" data-today={isT ? "" : undefined} data-future={fut ? "" : undefined} onClick={() => goDay(d.date)}>
          <span class="wk-d"><b>{dd.toLocaleDateString("en-AU", { weekday: "short" })}</b><span class="mono">{dd.getDate()}</span></span>
          <span class="wk-mid">
            <span class="wk-meals">{d.meals.length ? d.meals.map(mealTitle).join(" · ") : fut ? "" : "—"}</span>
            <Show when={d.meals.length}><span class="wk-bar"><span style={{ display: "flex", width: `${w * 100}%` }}><i style={{ flex: d.total.p * 4 / tot, background: "var(--p)" }} /><i style={{ flex: d.total.c * 4 / tot, background: "var(--c)" }} /><i style={{ flex: d.total.f * 9 / tot, background: "var(--f)" }} /></span></span></Show>
          </span>
          <span class="mono wk-k" data-over={over ? "" : undefined}>{d.meals.length ? E(d.total.kcal).replace(/ .*/, "") : ""}<Show when={d.target && d.meals.length}><small> / {E(d.target!.kcal).replace(/ .*/, "")}</small></Show></span>
        </button>; }}</For>
    </div>
    </div>
  </Page>;
}

export function Month() {
  const { first, cells, month, photoDays, sel, spans, moveMonth } = monthModel();
  const t = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return <Page class="analysis-page" title="Food log" onBack={() => send({ type: "VIEW", view: "day" })} right={<FoodLogPeriod value="month" />} swipe={moveMonth}>
    <div class="analysis-pane">
    <AnalysisPeriod value="month" label={parseKey(first()).toLocaleDateString("en-AU", { month: "long", year: "numeric" })} current={first().slice(0, 7) === today().slice(0, 7)} go={moveMonth} />
    <RangeHeader days={cells().filter((d) => parseKey(d.date).getMonth() === month())} />
    <div style={{ padding: "var(--space-lg) var(--space-lg) 0" }}>
      <div style={{ display: "grid", "grid-template-columns": "repeat(7, minmax(0,1fr))" }}><For each={["M", "T", "W", "T", "F", "S", "S"]}>{(x) => <div class="lbl" style={{ "text-align": "center", "font-size": "var(--text-label)", "padding-bottom": "var(--space-sm)" }}>{x}</div>}</For></div>
      <div style={{ position: "relative", display: "grid", "grid-template-columns": "repeat(7, minmax(0,1fr))", "grid-auto-rows": "var(--size-4xl)", "border-top": "var(--hairline) solid var(--border)" }}>
        <For each={cells()}>{(d) => { const dd = parseKey(d.date); const inM = dd.getMonth() === month(); const isT = d.date === today(); const isSel = d.date === date(); const over = d.target && d.total.kcal > d.target.kcal; const w = d.target ? Math.min(1, d.total.kcal / d.target.kcal) * 34 : Math.min(1, d.total.kcal / 2500) * 34; const tot = d.total.p * 4 + d.total.c * 4 + d.total.f * 9 || 1;
          return <button class="mo-cell" onClick={() => send({ type: "DATE", date: d.date })} style={{ position: "relative", "border-bottom": "var(--hairline) solid var(--border)", "padding-top": "var(--space-xs)", background: isSel && !isT ? "var(--tint)" : "none", "border-radius": isSel ? "var(--radius-control)" : "0" }} aria-label={dd.toDateString()}>
            <div style={{ display: "flex", "justify-content": "center" }}><span style={{ width: "var(--space-2xl)", height: "var(--space-2xl)", "border-radius": "var(--radius-round)", display: "grid", "place-items": "center", "font-size": "var(--text-caption)", background: isT ? "var(--fg)" : "none", color: isT ? "var(--on-fg)" : !inM || d.date > today() ? "var(--faint)" : "var(--fg)", "font-weight": isT ? 600 : 400 }}>{dd.getDate()}</span></div>
            <Show when={d.meals.length}><div class="mono mo-k" data-over={over ? "" : undefined}>{(toU(d.total.kcal) / 1000).toFixed(1)}k</div>
              <div class="mo-bar"><i style={{ width: `${w * d.total.p * 4 / tot}px`, background: "var(--p)" }} /><i style={{ width: `${w * d.total.c * 4 / tot}px`, background: "var(--c)" }} /><i style={{ width: `${w * d.total.f * 9 / tot}px`, background: "var(--f)" }} /></div></Show>
            <Show when={photoDays().has(d.date)}><span style={{ position: "absolute", top: "var(--space-sm)", right: "var(--space-sm)", width: "var(--track-size)", height: "var(--track-size)", "border-radius": "var(--radius-round)", background: "var(--muted)" }} /></Show>
          </button>; }}</For>
        <For each={spans()}>{(s) => <button class="mo-goal" data-cur={s.cur ? "" : undefined} onClick={() => open({ name: "goals" })} style={{ left: `calc(${s.c0} * 100% / 7 + var(--space-xs))`, width: `calc(${s.c1 - s.c0 + 1} * 100% / 7 - var(--icon-dot))`, top: `calc(${s.r + 1} * var(--size-4xl) - var(--icon-xl))` }}>{s.label}</button>}</For>
      </div>
    </div>
    <div class="section">
      <div style={{ display: "flex", "justify-content": "space-between", "align-items": "baseline", "margin-bottom": "var(--space-sm)" }}>
        <button onClick={() => goDay(date())} style={{ "text-align": "left" }}><b style={{ "font-size": "var(--text-body)" }}>{parseKey(date()).toLocaleDateString("en-AU", { weekday: "short", day: "numeric" })}</b> <span class="muted" style={{ "font-size": "var(--text-row)" }}>{date() === today() ? "Today" : "Open day ›"}</span></button>
        <span class="mono" style={{ "font-size": "var(--text-row)" }}>{E(sel().total.kcal)}<Show when={sel().target}><span class="muted"> / {E(sel().target!.kcal)}</span></Show></span>
      </div>
      <div class="rows">
        <Show when={sel().weigh}><Row lead={<span class="mono">{t(sel().weigh!.at)}</span>} label="Weigh-in" meta={`${sel().weigh!.kg.toFixed(1)} kg`} /></Show>
        <For each={sel().meals}>{(m) => <Row element="button" onClick={() => open({ name: "meal", mealId: m.id })} lead={<span class="mono">{t(m.at)}</span>} label={mealTitle(m)} context={m.items.length > 1 ? `${m.items.length} items` : undefined} meta={E(mealKcal(m))} />}</For>
        <For each={sel().cooks}>{(c) => <Row element="button" quiet onClick={() => open({ name: "cook", cookId: c.id })} lead={<span class="mono">{t(c.at)}</span>} label={c.name} detail={`Cooked ${c.cookedG} g · to the fridge`} />}</For>
        <Show when={!sel().meals.length && !sel().weigh && !sel().cooks.length}><div class="empty" style={{ padding: "var(--space-lg) 0" }}>Nothing logged.</div></Show>
      </div>
    </div>
    </div>
  </Page>;
}

// Spec: week and month keep the day header, made cumulative. Daily average vs the daily target,
// the period's total vs its summed target, and a small trend of each day.
export function RangeHeader(p: { days: DayView[] }) {
  const { past, logged, avg, tgt, total, totT, m, mt, over } = rangeHeaderModel(p);
  const max = () => Math.max(1, ...p.days.map((d) => Math.max(d.total.kcal, d.target?.kcal ?? 0)));
  return <div class="nutrition-summary">
    <div class="nutrition-summary-top">
      <div><div class="lbl">Daily average</div><div class="bd-kc"><span class="mono bd-big" data-over={over() ? "" : undefined}>{logged().length ? E(avg()).replace(/ .*/, "") : "—"}</span><Show when={tgt()}><span class="mono bd-den"> / {E(tgt()!)} {unit()}</span></Show></div></div>
      <div class="nutrition-count"><span class="lbl">Logged days</span><span class="mono">{logged().length} / {past().length}</span></div>
    </div>
    <div class="bd-mac"><For each={[{ name: "Protein", key: "p" as const, col: "var(--p)" }, { name: "Carbs", key: "c" as const, col: "var(--c)" }, { name: "Fat", key: "f" as const, col: "var(--f)" }]}>{(x) => <div>
      <div class="bd-mrow"><span class="lbl">{x.name}</span><span class="mono">{Math.round(m(x.key))}<Show when={mt(x.key)}>/{mt(x.key)}</Show>g</span></div>
      <div class="bd-bar"><i style={{ transform: `scaleX(${mt(x.key) ? Math.min(1, m(x.key) / mt(x.key)!) : 0})`, background: x.col }} /></div>
    </div>}</For></div>
    <div class="nutrition-total">Total <span class="mono">{E(total())} / {E(totT())} {unit()}</span></div>
    <Show when={p.days.length === 7}><div class="nutrition-chart"><div class="lbl">Daily intake</div><div class="nutrition-bars"><Show when={!logged().length}><span class="nutrition-chart-empty">No meals logged</span></Show><For each={p.days}>{(d) => <div><span class="nutrition-bar"><i style={{ height: `${d.meals.length ? Math.max(4, d.total.kcal / max() * 100) : 0}%` }} /></span><span>{parseKey(d.date).toLocaleDateString("en-AU", { weekday: "short" })}</span></div>}</For></div></div></Show>
  </div>;
}
