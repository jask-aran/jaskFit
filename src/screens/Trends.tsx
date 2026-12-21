import { For, Show, createMemo, createSignal } from "solid-js";
import { diary, energyOn, weightTrend } from "../store/derived";
import { state } from "../store/store";
import { addDays, daysBetween, parseKey, goalOn, goals } from "../domain/calc";
import { E, open, today, unit } from "../ctx";
import { Page, Seg } from "../ui/kit";

type Range = "1M" | "3M" | "6M" | "1Y";
const DAYS: Record<Range, number> = { "1M": 30, "3M": 91, "6M": 182, "1Y": 365 };
const W = 360, H = 280, LEFT = 4, RIGHT = 318, PRESENT = 224, WEIGHT_TOP = 22, WEIGHT_BOTTOM = 150, FOOD_TOP = 181, FOOD_BOTTOM = 249;
const fmtDate = (key: string) => parseKey(key).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(key.slice(0, 4) !== today().slice(0, 4) ? { year: "2-digit" } : {}) });
const signed = (n: number, digits = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}`;

export default function Trends() {
  const [range, setRange] = createSignal<Range>("1M");
  const [selected, setSelected] = createSignal<string>();
  const [reference, setReference] = createSignal<"target" | "expenditure">("target");
  const start = () => addDays(today(), 1 - DAYS[range()]);
  const goal = () => goalOn(state.events, today());
  const goalEnd = () => goal()?.targetDate;
  const end = () => {
    const goalDate = goalEnd() && goalEnd()! > today() ? goalEnd()! : addDays(today(), 30);
    const projectedDate = reach();
    return projectedDate && projectedDate > goalDate ? projectedDate : goalDate;
  };
  const history = createMemo(() => weightTrend().filter(w => w.date <= today()));
  const weights = createMemo(() => history().filter(w => w.date >= start()));
  const latest = () => history().at(-1);
  const prior = () => {
    const last = latest();
    if (!last) return undefined;
    return history().find(w => w.date >= addDays(last.date, -28) && daysBetween(w.date, last.date) >= 7);
  };
  // A straight-line extrapolation of the observed 28-day weight trend, shown as an estimate.
  const rate = () => {
    const first = prior(), last = latest();
    return first && last && daysBetween(last.date, today()) <= 14 ? (last.trend - first.trend) / daysBetween(first.date, last.date) : undefined;
  };
  const projected = (date: string) => {
    const last = latest(), r = rate();
    if (!last || r === undefined || date < last.date) return undefined;
    const value = last.trend + r * daysBetween(last.date, date);
    return value > 0 ? value : undefined;
  };
  const baselineFor = (g: NonNullable<ReturnType<typeof goalOn>>) => g.baseline?.kg ?? (g.targetKg !== undefined ? energyOn()(g.from).kg : undefined);
  const path = (date: string) => {
    const g = goalOn(state.events, date), initial = g && baselineFor(g);
    if (!g || g.targetKg === undefined || initial === undefined || date < g.from) return undefined;
    const elapsed = Math.min(daysBetween(g.from, date), daysBetween(g.from, g.targetDate));
    return initial + (g.targetKg - initial) * elapsed / Math.max(1, daysBetween(g.from, g.targetDate));
  };
  const actualAt = (date: string) => history().filter(w => w.date <= date).at(-1)?.trend;
  const readDate = () => selected() ?? today();
  const observed = () => readDate() > today() ? projected(readDate()) : actualAt(readDate());
  const planned = () => path(readDate());
  const delta = () => observed() !== undefined && planned() !== undefined ? observed()! - planned()! : undefined;
  const ahead = () => {
    const g = goalOn(state.events, readDate()), d = delta(), b = g && baselineFor(g);
    if (!g || g.targetKg === undefined || d === undefined || b === undefined) return undefined;
    if (Math.abs(d) < 0.05) return "On track";
    return (g.targetKg < b ? d < 0 : d > 0) ? "Ahead" : "Behind";
  };
  const readings = createMemo(() => diary().range(start(), DAYS[range()]));
  const coverage = (day: string) => energyOn().intake(day).status;
  // A day in progress can only count as complete when explicitly confirmed.
  const usable = (day: string) => {
    const status = coverage(day);
    return (status === "complete" || status === "inferred") && (day !== today() || status === "complete");
  };
  const logged = () => readings().filter(d => usable(d.date));
  const incomplete = () => readings().filter(d => coverage(d.date) !== "missing" && !usable(d.date));
  const comparable = () => logged().filter(d => d.target);
  const average = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined;
  const avgIntake = () => average((comparable().length ? comparable() : logged()).map(d => d.total.kcal));
  const avgTarget = () => average(comparable().map(d => d.target!.kcal));
  const comparedIntake = () => average(comparable().map(d => d.total.kcal));
  const avgExpenditure = () => average(logged().map(d => energyOn()(d.date).kcal));
  const energyBalance = () => avgIntake() === undefined || avgExpenditure() === undefined ? undefined : average(logged().map(d => d.total.kcal - energyOn()(d.date).kcal));
  const targetChanges = createMemo(() => {
    const days = readings(), changes: { date: string; previous: number; next: number; reason: string }[] = [];
    for (let i = 1; i < days.length; i++) {
      const a = days[i - 1].target?.kcal, b = days[i].target?.kcal;
      if (a !== undefined && b !== undefined && a !== b) changes.push({ date: days[i].date, previous: a, next: b, reason: days[i - 1].goal?.id === days[i].goal?.id ? "Weekly review" : "Goal changed" });
    }
    return changes.reverse().slice(0, 3);
  });
  const estimate = () => energyOn()(today());
  const remaining = () => {
    const g = goal(), current = latest(), initial = g && baselineFor(g);
    if (!g || g.targetKg === undefined || !current || initial === undefined) return undefined;
    const distance = g.targetKg < initial ? current.trend - g.targetKg : g.targetKg - current.trend;
    return Math.max(0, distance);
  };
  const reach = () => {
    const g = goal(), last = latest(), r = rate();
    if (!g || g.targetKg === undefined || !last || remaining() === 0 || r === undefined || !r || (g.targetKg - last.trend) / r < 0) return undefined;
    const days = Math.ceil((g.targetKg - last.trend) / r);
    if (days > 3650) return undefined;
    const date = addDays(last.date, days);
    return date >= today() ? date : undefined;
  };
  const chart = createMemo(() => {
    const allGoals = goals(state.events);
    const paths = allGoals.flatMap((g, index) => {
      if (g.targetKg === undefined) return [];
      const initial = baselineFor(g);
      if (initial === undefined) return [];
      const from = g.from > start() ? g.from : start();
      const next = allGoals[index + 1]?.from;
      const until = next && next < g.targetDate ? addDays(next, -1) : g.targetDate;
      const to = until < end() ? until : end();
      if (from > to) return [];
      const value = (day: string) => initial + (g.targetKg! - initial) * daysBetween(g.from, day) / Math.max(1, daysBetween(g.from, g.targetDate));
      if (from < today() && to > today()) {
        return [
          { from, to: today(), first: value(from), last: value(today()) },
          { from: today(), to, first: value(today()), last: value(to) },
        ];
      }
      return [{ from, to, first: value(from), last: value(to) }];
    });
    const forecastDate = reach() ?? end();
    const forecast = projected(forecastDate);
    const values = [...weights().flatMap(w => [w.kg, w.trend]), ...paths.flatMap(p => [p.first, p.last]), goal()?.targetKg, forecast].filter((v): v is number => v !== undefined && Number.isFinite(v));
    const low = values.length ? Math.floor((Math.min(...values) - 0.5) * 2) / 2 : 0;
    const high = values.length ? Math.ceil((Math.max(...values) + 0.5) * 2) / 2 : 1;
    const maxEnergy = Math.max(1, ...readings().map(d => Math.max(d.total.kcal, d.target?.kcal ?? 0, reference() === "expenditure" ? energyOn()(d.date).kcal : 0)));
    return { paths, forecastDate, forecast, low, high, maxEnergy };
  });
  // The historical and future portions have separate scales so recent detail remains readable.
  const x = (date: string) => date <= today()
    ? LEFT + daysBetween(start(), date) / Math.max(1, daysBetween(start(), today())) * (PRESENT - LEFT)
    : PRESENT + daysBetween(today(), date) / Math.max(1, daysBetween(today(), end())) * (RIGHT - PRESENT);
  const yWeight = (value: number) => WEIGHT_BOTTOM - (value - chart().low) / (chart().high - chart().low || 1) * (WEIGHT_BOTTOM - WEIGHT_TOP);
  const yFood = (value: number) => FOOD_BOTTOM - value / chart().maxEnergy * (FOOD_BOTTOM - FOOD_TOP);
  const foodGroups = createMemo(() => {
    const days = readings(), size = Math.max(1, Math.ceil(days.length / 30));
    const groups: { date: string; intake?: number; target?: number; count: number; incomplete: number }[] = [];
    for (let i = 0; i < days.length; i += size) {
      const chunk = days.slice(i, i + size);
      const meals = chunk.filter(d => usable(d.date));
      const targets = chunk.filter(d => d.target);
      const target = reference() === "target" ? average(targets.map(d => d.target!.kcal)) : average(chunk.map(d => energyOn()(d.date).kcal));
      groups.push({ date: chunk[Math.floor((chunk.length - 1) / 2)].date, intake: average(meals.map(d => d.total.kcal)), target, count: meals.length, incomplete: chunk.filter(d => coverage(d.date) !== "missing" && !usable(d.date)).length });
    }
    return groups;
  });
  const barWidth = () => Math.max(3, (PRESENT - LEFT) / Math.max(1, foodGroups().length) * 0.72);
  const targetSegments = createMemo(() => {
    const segments: string[] = []; let current: string[] = [];
    for (const group of foodGroups()) {
      if (group.target !== undefined) current.push(`${x(group.date)},${yFood(group.target)}`);
      else if (current.length) { segments.push(current.join(" ")); current = []; }
    }
    if (current.length) segments.push(current.join(" "));
    return segments;
  });
  let svg!: SVGSVGElement;
  const pick = (event: PointerEvent) => {
    const box = svg.getBoundingClientRect();
    const px = (event.clientX - box.left) / box.width * W;
    const date = px <= PRESENT
      ? addDays(start(), Math.round(Math.max(0, Math.min(1, (px - LEFT) / (PRESENT - LEFT))) * daysBetween(start(), today())))
      : addDays(today(), Math.round(Math.max(0, Math.min(1, (px - PRESENT) / (RIGHT - PRESENT))) * daysBetween(today(), end())));
    setSelected(date);
  };
  return <Page class="analysis-page" title="Trends">
    <div class="analysis-pane timeline-pane">
      <div class="timeline-heading"><div><div class="lbl">{selected() ? fmtDate(readDate()) : "Weight trend"}</div><div class="timeline-weight mono">{observed() !== undefined ? observed()!.toFixed(1) : "—"}<small> kg</small></div></div>
        <Show when={goal()?.targetKg !== undefined}><button class="timeline-goal" onClick={() => open({ name: "goals" })}><span class="lbl">Goal · {fmtDate(goal()!.targetDate!)}</span><b class="mono">{goal()!.targetKg!.toFixed(1)} <small>kg</small></b></button></Show>
      </div>
      <div class="timeline-status"><Show when={delta() !== undefined} fallback={<span>{goal()?.targetKg === undefined ? "Set a weight goal to see your trajectory" : "Choose a date within your goal to compare"}</span>}>
        <b data-state={ahead() === "Behind" ? "behind" : "ahead"}>{ahead()}</b><span>{Math.abs(delta()!).toFixed(1)} kg {ahead() === "On track" ? "from plan" : ahead() === "Ahead" ? "ahead of plan" : "behind plan"}</span>
      </Show><Show when={selected() && readDate() > today()}><span>Projected</span></Show></div>
      <div class="timeline-plot">
        <svg ref={svg} class="timeline-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weight, goal, projected weight and calorie intake over time"
          onPointerDown={(e) => { svg.setPointerCapture(e.pointerId); pick(e); }} onPointerMove={(e) => { if (e.buttons || e.pointerType === "mouse") pick(e); }} onPointerUp={(e) => { if (e.pointerType !== "mouse") setSelected(undefined); }} onPointerLeave={() => setSelected(undefined)}>
          <For each={[0, 0.5, 1]}>{f => { const value = () => chart().high - f * (chart().high - chart().low); return <><line x1={LEFT} x2={RIGHT} y1={yWeight(value())} y2={yWeight(value())} class="timeline-grid" /><text x={RIGHT + 5} y={yWeight(value()) + 3} class="timeline-axis">{value().toFixed(1)}</text></>; }}</For>
          <text x={LEFT} y="10" class="timeline-axis">WEIGHT · KG</text><text x={LEFT} y="174" class="timeline-axis">INTAKE · {unit().toUpperCase()}</text><text x={RIGHT + 5} y={FOOD_TOP + 3} class="timeline-axis">{E(chart().maxEnergy)}</text><text x={RIGHT + 5} y={FOOD_BOTTOM} class="timeline-axis">0</text>
          <line x1={x(today())} x2={x(today())} y1={WEIGHT_TOP} y2={FOOD_BOTTOM} class="timeline-today" />
          <For each={foodGroups()}>{d => <Show when={d.intake !== undefined}><rect x={x(d.date) - barWidth() / 2} y={Math.min(FOOD_BOTTOM - 2, yFood(d.intake!))} width={barWidth()} height={Math.max(2, FOOD_BOTTOM - yFood(d.intake!))} class="timeline-intake"><title>{fmtDate(d.date)} · average {E(d.intake!)} {unit()} · {d.count} complete or inferred days{d.incomplete ? ` · ${d.incomplete} partial` : ""}</title></rect></Show>}</For>
          <For each={targetSegments()}>{points => <polyline points={points} class="timeline-target" />}</For>
          <Show when={weights().length > 1}><polyline points={weights().map(w => `${x(w.date)},${yWeight(w.trend)}`).join(" ")} class="timeline-weight-line" /></Show>
          <For each={weights()}>{w => <circle cx={x(w.date)} cy={yWeight(w.kg)} r="1.8" class="timeline-reading" />}</For>
          <For each={chart().paths}>{p => <line x1={x(p.from)} y1={yWeight(p.first)} x2={x(p.to)} y2={yWeight(p.last)} class="timeline-plan" />}</For>
          <Show when={goal()?.targetKg !== undefined && goal()!.targetKg! >= chart().low && goal()!.targetKg! <= chart().high}><line x1={RIGHT - 7} x2={RIGHT + 2} y1={yWeight(goal()!.targetKg!)} y2={yWeight(goal()!.targetKg!)} class="timeline-goal-tick" /><text x={RIGHT + 5} y={yWeight(goal()!.targetKg!) + 3} class="timeline-goal-label">{goal()!.targetKg!.toFixed(1)}</text></Show>
          <Show when={reach() && goal()?.targetKg !== undefined}><circle cx={x(reach()!)} cy={yWeight(goal()!.targetKg!)} r="3" class="timeline-reach"><title>Projected goal on {fmtDate(reach()!)}</title></circle><text x={x(reach()!) - 5} y={yWeight(goal()!.targetKg!) - 7} text-anchor="end" class="timeline-reach-label">{fmtDate(reach()!)}</text><line x1={x(reach()!)} x2={x(reach()!)} y1={yWeight(goal()!.targetKg!)} y2={WEIGHT_BOTTOM} class="timeline-reach-guide" /></Show>
          <Show when={latest() && rate() !== undefined && chart().forecast !== undefined}>
            <Show when={latest()!.date < today() && projected(today()) !== undefined}><line x1={x(latest()!.date)} y1={yWeight(latest()!.trend)} x2={x(today())} y2={yWeight(projected(today())!)} class="timeline-projection" /></Show>
            <line x1={x(today())} y1={yWeight(projected(today()) ?? latest()!.trend)} x2={x(chart().forecastDate)} y2={yWeight(chart().forecast!)} class="timeline-projection" />
          </Show>
          <Show when={selected()}><line x1={x(readDate())} x2={x(readDate())} y1={WEIGHT_TOP} y2={FOOD_BOTTOM} class="timeline-cursor" /></Show>
          <text x={LEFT} y="269" class="timeline-axis">{fmtDate(start())}</text><text x={x(today())} y="269" text-anchor="middle" class="timeline-axis">TODAY</text><text x={RIGHT} y="269" text-anchor="end" class="timeline-axis">{fmtDate(end())}</text>
        </svg>
        <Show when={selected()}><div class="timeline-inspect">
          <b>{fmtDate(readDate())}{readDate() > today() ? " · projected" : ""}</b>
          <span>Weight <strong class="mono">{observed() === undefined ? "—" : `${observed()!.toFixed(1)} kg`}</strong></span>
          <span>Goal path <strong class="mono">{planned() === undefined ? "—" : `${planned()!.toFixed(1)} kg`}</strong></span>
          <Show when={goalOn(state.events, readDate())?.targetKg !== undefined && observed() !== undefined}><span>From goal <strong class="mono">{Math.abs(observed()! - goalOn(state.events, readDate())!.targetKg!).toFixed(1)} kg</strong></span></Show>
          <Show when={readDate() <= today()}><span>Intake <strong class="mono">{coverage(readDate()) !== "missing" ? `${E(diary().day(readDate()).total.kcal)} ${unit()}` : "—"}</strong>{coverage(readDate()) !== "missing" && !usable(readDate()) ? " · partial" : ""}</span><span>Target <strong class="mono">{diary().day(readDate()).target ? `${E(diary().day(readDate()).target!.kcal)} ${unit()}` : "—"}</strong></span></Show>
        </div></Show>
        <div class="timeline-scale-note">History and projection use different time scales</div><div class="timeline-legend"><span><i class="legend-weight" />Weight</span><span><i class="legend-plan" />Goal path</span><span><i class="legend-projection" />Projection</span><span><i class="legend-intake" />Intake</span><span><i class="legend-target" />{reference() === "target" ? "Target" : "Expenditure"}</span></div>
      </div>
      <Seg class="timeline-range" label="Lookback" value={range()} onChange={(v) => { setRange(v); setSelected(undefined); }} options={(["1M", "3M", "6M", "1Y"] as Range[]).map(v => ({ v, label: v }))} />
      <div class="timeline-section"><div class="timeline-section-head"><span class="lbl">Goal progress</span><button onClick={() => open({ name: "goals" })}>Edit goal ›</button></div>
        <div class="timeline-metrics"><div><span>Remaining</span><b class="mono">{remaining() !== undefined ? `${remaining()!.toFixed(1)} kg` : "—"}</b></div><div><span>Goal date</span><b class="mono">{goalEnd() ? fmtDate(goalEnd()!) : "—"}</b></div><div><span>At recent pace</span><b class="mono">{remaining() === 0 ? "Reached" : reach() ? fmtDate(reach()!) : "—"}</b></div></div>
        <p class="timeline-note">Projection extends the recent 28-day weight trend. {rate() === undefined ? "More recent weigh-ins are needed." : `${signed(rate()! * 7, 2)} kg / week.`}</p>
        <Show when={goal()?.targetKg !== undefined && !goal()?.baseline}><p class="timeline-note">This goal has no saved starting weight, so its path uses the model estimate at the start date.</p></Show>
      </div>
      <div class="timeline-reference" role="group" aria-label="Intake comparison">
        <span>Compare intake with</span><button aria-pressed={reference() === "target"} onClick={() => setReference("target")}>Target</button><button aria-pressed={reference() === "expenditure"} onClick={() => setReference("expenditure")}>Expenditure</button>
      </div>
      <div class="timeline-section"><div class="timeline-section-head"><span class="lbl">Nutrition · {range()}</span><span>{logged().length} / {readings().length} usable days</span></div>
        <div class="timeline-metrics"><div><span>Avg intake</span><b class="mono">{avgIntake() === undefined ? "—" : E(avgIntake()!)}<small> {unit()}</small></b></div><div><span>Avg target</span><b class="mono">{avgTarget() === undefined ? "—" : E(avgTarget()!)}<small> {unit()}</small></b></div><div><span>Difference</span><b class="mono">{comparedIntake() === undefined || avgTarget() === undefined ? "—" : `${comparedIntake()! >= avgTarget()! ? "+" : "−"}${E(Math.abs(comparedIntake()! - avgTarget()!))}`}<small> {unit()}</small></b></div></div>
        <p class="timeline-note">{comparable().length} {comparable().length === 1 ? "day" : "days"} with a target compared. {incomplete().length} partial or in-progress {incomplete().length === 1 ? "day" : "days"} excluded. Unmarked days are inferred from the log.</p>
        <Show when={energyBalance() !== undefined}><div class="timeline-response"><span>Intake vs expenditure</span><b class="mono">{energyBalance()! > 0 ? "+" : energyBalance()! < 0 ? "−" : ""}{E(Math.abs(energyBalance()!))} {unit()} / day</b></div><p class="timeline-note">Average of {logged().length} usable days against each day's expenditure estimate.</p></Show>
      </div>
      <div class="timeline-section"><div class="timeline-section-head"><span class="lbl">Your response</span><span>Estimated from your log</span></div>
        <div class="timeline-response"><span>Expenditure</span><b class="mono">{E(estimate().kcal)} {unit()} / day</b></div>
        <div class="timeline-response"><span>Profile estimate</span><b class="mono">{E(estimate().formula)} {unit()} / day</b></div>
        <p class="timeline-note">{estimate().confidence > 0 ? `Based on ${estimate().matchedDays} matched days and ${estimate().weighedDays} weigh-ins${estimate().evidenceAge !== undefined ? ` · latest evidence ${estimate().evidenceAge} days ago` : ""}.` : "Based on your profile. Log meals and weigh-ins to personalise this estimate."}</p>
        <For each={targetChanges()} fallback={<p class="timeline-note">No target changes in this period.</p>}>{change => <div class="timeline-change"><span>{fmtDate(change.date)} · {change.reason}</span><span class="mono">{E(change.previous)} → {E(change.next)} {unit()}</span></div>}</For>
        <Show when={goal()?.targetKg !== undefined}><p class="timeline-note">For a dated weight goal, the calorie target is reviewed weekly using the expenditure estimate and weight trend when sufficient evidence is available.</p></Show>
      </div>
    </div>
  </Page>;
}
