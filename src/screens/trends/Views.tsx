import { For, Show, createMemo, createSignal } from "solid-js";
import { E, unit, today, open, toU } from "../../ctx";
import { parseKey, addDays, dateKey, daysBetween, weekStart } from "../../domain/calc";
import { whyItMoved } from "../../domain/expenditure";
import { strengthLine } from "../../domain/periods";
import { delta, macroAverages, perWeek, rolling, streak, vsBudget } from "../../domain/trends";
import { workChange, workPerSet } from "../../domain/strength";
import { prCount } from "../../domain/progress";
import { workouts } from "../../domain/workout";
import { state } from "../../store/store";
import { trendOn, catalog } from "../../store/derived";
import { Seg } from "../../ui/kit";
import { area, dateScale, fmtK, line, linear, nice, signed, steps, type Pt } from "../../ui/charts";
import { ahead, budgetDays, current, expenditure, from, goalPath, habits, projection, rows, strength, timeScale, weightTrend } from "./data";

const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
const W = 340, P = 30;
function Axis(p: { lo: string; hi: string; y: number }) {
  return <><text class="ax" x={0} y={p.y}>{p.lo}</text><text class="ax" x={W - P} y={p.y} text-anchor="end">{p.hi}</text></>;
}

// ---- Weight & goal: weigh-ins, trend, the goal's path and the projection, the changes, and the budget's history.
export function WeightView() {
  const H = 200, scale = createMemo(() => timeScale(W - P)), x = () => scale().x;
  const s = createMemo(() => { const vs = rows().flatMap(d => [d.kg, d.trend]).filter((v): v is number => v !== undefined); const g = goalPath()?.target; if (g !== undefined) vs.push(g);
    const n = nice(Math.min(...vs), Math.max(...vs), 0.5, 0.2); return { ...n, y: linear(n.lo, n.hi, H - 18, 8) }; });
  const deltas = () => [["1 wk", 7], ["1 mo", 30], ["3 mo", 91], ["1 yr", 364]].map(([l, n]) => ({ l, d: delta(weightTrend(), today(), n as number) }));
  const changes = createMemo(() => { const b = budgetDays(); return b.filter((d, i) => i && d.kcal !== b[i - 1].kcal).slice(-6).reverse(); });
  const REASON: Record<string, string> = { burn: "Burn estimate moved", ahead: "Ahead of the path", behind: "Behind the path", adaptation: "Adaptation larger than planned", floor: "Held at the floor", hold: "Held: not enough evidence", reached: "Target reached", start: "Goal started" };
  return <>
    <section class="tr-card">
      <div class="tr-row"><span class="tr-big">{rows().at(-1)?.trend?.toFixed(1) ?? "—"}<span class="tr-mono"> kg trend</span></span>
        <Show when={projection()?.reach}><span class="tr-mono">Goal at this pace {fmtD(projection()!.reach!)}</span></Show></div>
      <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weight trend, weigh-ins and the projection to your goal">
        <For each={[s().lo, (s().lo + s().hi) / 2, s().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={s().y(v)} y2={s().y(v)} /><text class="ax" x={W - P + 4} y={s().y(v) + 3}>{v.toFixed(1)}</text></>}</For>
        <Show when={goalPath()}>{(g) => <path class="plan" d={line(g().pts.filter(q => q.date >= from()).map(q => [x()(q.date), s().y(q.kg)] as Pt))} />}</Show>
        <For each={rows().filter(d => d.kg !== undefined)}>{(d) => <circle class="w-dot" cx={x()(d.date)} cy={s().y(d.kg!)} r={2} />}</For>
        <path class="w-line" d={line(rows().map(d => d.trend === undefined ? undefined : [x()(d.date), s().y(d.trend)] as Pt))} />
        <Show when={projection() && projection()!.pts.length > 1}><path class="proj" d={line(projection()!.pts.map(q => [x()(q.date), s().y(q.kg)] as Pt))} /></Show>
        <Show when={ahead()}><line class="today" x1={scale().now} x2={scale().now} y1={2} y2={H - 14} /></Show>
        <text class="ax" x={0} y={H - 2}>{fmtD(from())}</text><text class="ax" x={scale().now} y={H - 2} text-anchor={ahead() ? "middle" : "end"}>Today</text><Show when={ahead()}><text class="ax" x={W} y={H - 2} text-anchor="end">{fmtD(ahead()!)}</text></Show>
      </svg>
    </section>
    <section class="tr-card"><span class="tr-lbl">Trend change</span>
      <div class="tr-grid"><For each={deltas()}>{(d) => <div><span class="tr-mono">{d.l}</span><div class="tr-mid">{d.d ? signed(d.d.kg) : "—"}<span class="tr-mono"> kg</span></div><Show when={d.d && !d.d.full}><span class="tr-mono">since {fmtD(d.d!.since)}</span></Show></div>}</For></div>
    </section>
    <Show when={budgetDays().length}>
      <section class="tr-card" aria-label="Budget adjustments"><span class="tr-lbl">Budget changes since the goal started</span>
        <div class="tr-list"><For each={changes()} fallback={<span class="tr-mono">No changes yet: the budget is on plan.</span>}>{(d) => <div><span>{fmtD(d.date)} · {REASON[d.reason] ?? d.reason}</span><span class="tr-mono">{E(d.kcal)} {unit()}</span></div>}</For></div>
      </section>
    </Show>
  </>;
}

// ---- Energy: the burn estimate with its 80% range and why it moved, then eaten against budget and burn.
export function EnergyView() {
  const [mode, setMode] = createSignal<"eaten" | "gap">("eaten");
  const H = 150, x = createMemo(() => dateScale(from(), today(), 0, W - P));
  const ex = createMemo(() => expenditure().smooth.filter(d => d.date >= from() && d.date <= today()));
  const s = createMemo(() => { const n = nice(Math.min(...ex().map(d => d.lo)), Math.max(...ex().map(d => d.hi)), 100, 40); return { ...n, y: linear(n.lo, n.hi, H - 18, 8) }; });
  const why = createMemo(() => ex().length > 1 ? whyItMoved(ex()[0], ex().at(-1)!) : undefined);
  const now = () => ex().at(-1);
  const bars = () => { const w = why(); if (!w) return []; const m = Math.max(1, ...[w.body, w.adaptation, w.learned].map(Math.abs));
    return [["Body weight", w.body], ["Adaptation", w.adaptation], ["Learned from your log", w.learned]].map(([l, v]) => ({ l: l as string, v: v as number, w: `${Math.abs(v as number) / m * 100}%` })); };
  const H2 = 170, cmp = createMemo(() => vsBudget(rows().map(d => ({ kcal: d.logged ? d.eaten : undefined, budget: d.budget }))));
  const e2 = createMemo(() => { if (mode() === "eaten") { const hi = nice(0, Math.max(1000, ...rows().flatMap(d => [d.eaten ?? 0, d.budget ?? 0, d.burn ?? 0])), 500).hi; return { lo: 0, hi, y: linear(0, hi, H2 - 18, 8) }; }
    const m = Math.max(500, ...rows().map(d => d.logged && d.eaten !== undefined && d.budget !== undefined ? Math.abs(d.eaten - d.budget) : 0)); const r = Math.ceil(m / 250) * 250; return { lo: -r, hi: r, y: linear(-r, r, H2 - 18, 8) }; });
  const avgGap = createMemo(() => rolling(rows().map(d => d.logged && d.eaten !== undefined && d.budget !== undefined ? d.eaten - d.budget : undefined)));
  const bw = () => Math.max(1, (W - P) / rows().length * 0.62);
  return <>
    <section class="tr-card" aria-label="Burn estimate">
      <div class="tr-row"><span><span class="tr-lbl">Burn estimate</span><br /><span class="tr-big">{now() ? E(now()!.kcal) : "—"}</span> <span class="tr-mono">±{now() ? E(now()!.hi - now()!.kcal) : "—"} {unit()}/day</span></span>
        <span class="tr-mono">{why() ? `${signed(toU(why()!.total), 0)} since ${fmtD(ex()[0].date)}` : ""}</span></div>
      <Show when={ex().length > 1} fallback={<span class="tr-mono">Weigh in and log meals for a few days to see your burn.</span>}>
        <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Estimated burn with its 80% range">
          <For each={[s().lo, s().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={s().y(v)} y2={s().y(v)} /><text class="ax" x={W - P + 4} y={s().y(v) + 3}>{fmtK(toU(v))}</text></>}</For>
          <path class="e-band" d={area(ex().map(d => [x()(d.date), s().y(d.hi)] as Pt), ex().map(d => [x()(d.date), s().y(d.lo)] as Pt))} />
          <path class="e-line" d={line(ex().map(d => [x()(d.date), s().y(d.kcal)] as Pt))} />
          <Axis lo={fmtD(ex()[0].date)} hi="Today" y={H - 2} />
        </svg>
        <For each={bars()}>{(b) => <div class="tr-bars"><span>{b.l}</span><i><b style={{ width: b.w, background: b.v < 0 ? "var(--c-warn)" : "var(--c-good)" }} /></i><span class="tr-mono" style={{ "text-align": "right" }}>{signed(toU(b.v), 0)}</span></div>}</For>
      </Show>
    </section>
    <section class="tr-card" aria-label="Calories eaten, budget and burn">
      <div class="tr-row"><span class="tr-lbl">{mode() === "eaten" ? "Eaten, budget and burn" : "Each day against budget"}</span>
        <Show when={cmp()}><span class="tr-mono">{cmp()!.within}/{cmp()!.logged} days within ±{E(150)}</span></Show></div>
      <svg class="tr-svg" viewBox={`0 0 ${W} ${H2}`} role="img" aria-label={mode() === "eaten" ? "Calories eaten with budget and estimated burn" : "Each day's intake minus the budget"}>
        <For each={[e2().lo, mode() === "gap" ? 0 : e2().hi / 2, e2().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={e2().y(v)} y2={e2().y(v)} /><text class="ax" x={W - P + 4} y={e2().y(v) + 3}>{fmtK(toU(v))}</text></>}</For>
        <Show when={mode() === "eaten"} fallback={<>
          <For each={rows().filter(d => d.logged && d.eaten !== undefined && d.budget !== undefined)}>{(d) => { const v = d.eaten! - d.budget!; return <rect class={v > 0 ? "up" : "down"} x={x()(d.date) - bw() / 2} y={e2().y(Math.max(0, v))} width={bw()} height={Math.abs(e2().y(v) - e2().y(0))} />; }}</For>
          <path class="e-avg" d={line(rows().map((d, i) => avgGap()[i] === undefined ? undefined : [x()(d.date), e2().y(avgGap()[i]!)] as Pt))} /></>}>
          <For each={rows().filter(d => d.eaten !== undefined)}>{(d) => <rect class="e-bar" x={x()(d.date) - bw() / 2} y={e2().y(d.eaten!)} width={bw()} height={Math.max(0, e2().y(0) - e2().y(d.eaten!))} opacity={d.logged ? 1 : 0.45} />}</For>
          <path class="e-budget" d={steps(rows().filter(d => d.budget !== undefined).map(d => [x()(d.date), e2().y(d.budget!)] as Pt))} />
          <path class="e-burn" d={line(rows().map(d => d.burn === undefined ? undefined : [x()(d.date), e2().y(d.burn)] as Pt))} />
        </Show>
        <Axis lo={fmtD(from())} hi="Today" y={H2 - 2} />
      </svg>
      <Seg class="jf-fill" label="View" value={mode()} onChange={setMode} options={[{ v: "eaten", label: "Eaten" }, { v: "gap", label: "Vs budget" }]} />
      <Show when={cmp()}><span class="tr-mono">Average {E(cmp()!.eaten)} eaten against {E(cmp()!.budget)} budget, {signed(toU(cmp()!.gap), 0)} a day</span></Show>
    </section>
  </>;
}

// ---- Macros: calories from each macro per day against the budget, and the averages against their targets.
export function MacrosView() {
  const H = 170, x = createMemo(() => dateScale(from(), today(), 0, W - P));
  const hi = createMemo(() => nice(0, Math.max(1000, ...rows().flatMap(d => [d.total.kcal, d.budget ?? 0])), 500).hi), y = createMemo(() => linear(0, hi(), H - 18, 8));
  const avg = createMemo(() => macroAverages(rows().map(d => ({ total: d.total, target: d.target, logged: d.logged }))));
  const bw = () => Math.max(1, (W - P) / rows().length * 0.62);
  const M = [["p", "Protein", "var(--c-p)", 4], ["c", "Carbs", "var(--c-c)", 4], ["f", "Fat", "var(--c-f)", 9]] as const;
  return <>
    <section class="tr-card"><span class="tr-lbl">Calories from each macro</span>
      <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Calories split into protein, carbs and fat, with budget">
        <For each={[0, hi() / 2, hi()]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={y()(v)} y2={y()(v)} /><text class="ax" x={W - P + 4} y={y()(v) + 3}>{fmtK(toU(v))}</text></>}</For>
        <For each={rows().filter(d => d.eaten !== undefined)}>{(d) => { let base = 0; return <For each={M}>{([k, , c, kc]) => { const v = d.total[k] * kc, y0 = base; base += v;
          return <rect x={x()(d.date) - bw() / 2} y={y()(y0 + v)} width={bw()} height={Math.max(0, y()(y0) - y()(y0 + v))} fill={c} opacity={d.logged ? 0.85 : 0.4} />; }}</For>; }}</For>
        <path class="e-budget" d={steps(rows().filter(d => d.budget !== undefined).map(d => [x()(d.date), y()(d.budget!)] as Pt))} />
        <Axis lo={fmtD(from())} hi="Today" y={H - 2} />
      </svg>
    </section>
    <section class="tr-card" aria-label="Days on target"><span class="tr-lbl">Average on logged days</span>
      <Show when={avg()} fallback={<span class="tr-mono">Nothing logged in this range.</span>}>
        <For each={M}>{([k, l, c]) => <div class="tr-bars"><span>{l}</span><i><b style={{ width: `${Math.min(100, avg()!.eaten[k] / Math.max(1, avg()!.target[k]) * 100)}%`, background: c }} /></i><span class="tr-mono" style={{ "text-align": "right" }}>{Math.round(avg()!.eaten[k])}/{Math.round(avg()!.target[k])} g</span></div>}</For>
        <span class="tr-mono">Protein within 10% of target on {avg()!.proteinDays} of {avg()!.logged} days</span>
      </Show>
    </section>
  </>;
}

// ---- Training: the strength index with its band and the goal's target, PR weeks, work per hard set, consistency, lifts.
export function TrainingView() {
  const H = 170, x = createMemo(() => dateScale(from(), today(), 0, W - P));
  const weeks = createMemo(() => strength().filter(w => w.week >= weekStart(from())));
  const s = createMemo(() => { const vs = weeks().flatMap(w => [w.lo, w.hi]); const n = nice(Math.min(97, ...vs), Math.max(103, ...vs), 2); return { ...n, y: linear(n.lo, n.hi, H - 18, 8) }; });
  const xw = (wk: string) => x()(wk < from() ? from() : wk);
  const target = createMemo(() => { const c = current(); if (!c) return undefined;
    const pts = weeks().filter(w => w.week >= c.g.from).map(w => ({ w, l: strengthLine(c.g.strength, c.phase, daysBetween(c.g.from, w.week) / 30.44) })).filter(q => q.l);
    return pts.length ? area(pts.map(q => [xw(q.w.week), s().y(q.l!.hi)] as Pt), pts.map(q => [xw(q.w.week), s().y(q.l!.lo)] as Pt)) : undefined; });
  const prWeeks = createMemo(() => { const set = new Set<string>(); for (const w of workouts(state.events)) if (w.status === "completed" && w.at >= parseKey(from()).getTime() && prCount(state.events, w)) set.add(weekStart(dateKey(w.at))); return set; });
  const work = createMemo(() => workPerSet(state.events, addDays(today(), -27), today(), trendOn(), catalog()));
  const change = createMemo(() => workChange(state.events, today(), 28, trendOn(), catalog()));
  const lifts = createMemo(() => [...work().lifts.entries()].sort((a, b) => b[1].sets - a[1].sets).slice(0, 8));
  const sessions = () => perWeek(habits(), "training", 4);
  const now = () => weeks().at(-1);
  return <>
    <section class="tr-card" aria-label="Strength index">
      <div class="tr-row"><span><span class="tr-lbl">Strength index</span><br /><span class="tr-big">{now() ? now()!.index.toFixed(1) : "—"}</span></span>
        <span class="tr-mono">{now() ? `±${(now()!.hi - now()!.index).toFixed(1)} · ${now()!.lifts} lifts this week` : ""}</span></div>
      <Show when={weeks().length > 1} fallback={<span class="tr-mono">Two sessions of a lift start the index.</span>}>
        <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Strength index by week">
          <For each={[s().lo, 100, s().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={s().y(v)} y2={s().y(v)} /><text class="ax" x={W - P + 4} y={s().y(v) + 3}>{v}</text></>}</For>
          <Show when={target()}><path class="s-target" d={target()!} /></Show>
          <path class="s-band" d={area(weeks().map(w => [xw(w.week), s().y(w.hi)] as Pt), weeks().map(w => [xw(w.week), s().y(w.lo)] as Pt))} />
          <path class="s-line" d={line(weeks().map(w => [xw(w.week), s().y(w.index)] as Pt))} />
          <For each={weeks().filter(w => prWeeks().has(w.week))}>{(w) => <circle class="pr" cx={xw(w.week)} cy={s().y(w.index)} r={3} />}</For>
          <Axis lo={fmtD(from())} hi="Today" y={H - 2} />
        </svg>
      </Show>
    </section>
    <section class="tr-card" aria-label="Work per hard set"><div class="tr-row"><span class="tr-lbl">Work per hard set · 4 weeks</span><span class="tr-mono">{change() !== undefined ? `${signed(change()! * 100)}% like for like` : ""}</span></div>
      <div class="tr-grid"><For each={["push", "pull", "legs", "hinge"] as const}>{(g) => <div><span class="tr-mono">{g[0].toUpperCase() + g.slice(1)}</span><div class="tr-mid">{work().by[g] ? fmtK(work().by[g]!) : "—"}<span class="tr-mono"> kg</span></div></div>}</For></div>
    </section>
    <section class="tr-card" aria-label="Consistency, last 4 weeks"><div class="tr-row"><span class="tr-lbl">Sessions a week</span><span class="tr-mid">{sessions().toFixed(1)}<Show when={current()?.g.sessionsPerWeek}><span class="tr-mono"> of {current()!.g.sessionsPerWeek}</span></Show></span></div></section>
    <section class="tr-card" aria-label="Lifts"><span class="tr-lbl">Lifts · 4 weeks</span>
      <div class="tr-list"><For each={lifts()} fallback={<span class="tr-mono">No lifts logged in the last 4 weeks.</span>}>{([name, l]) => <button onClick={() => open({ name: "exercisePage", exercise: catalog().variant(name).variant.name })}><span>{catalog().variant(name).variant.name}</span><span class="tr-mono">{l.sets} sets</span></button>}</For></div>
    </section>
  </>;
}

// ---- Habits: the last 12 weeks as a grid for one habit, with streaks and a weekly rate.
export function HabitsView() {
  const [h, setH] = createSignal<"food" | "weight" | "training">("food");
  const LABEL = { food: "Logged", weight: "Weighed", training: "Trained" } as const;
  const pad = () => { const d = habits(); const lead = (parseKey(d[0].date).getDay() + 6) % 7; return [...Array(lead).fill(undefined), ...d]; };
  return <section class="tr-card" aria-label="Habits, last 12 weeks">
    <Seg class="jf-fill" label="Habit" value={h()} onChange={setH} options={[{ v: "food", label: "Food" }, { v: "weight", label: "Weight" }, { v: "training", label: "Training" }]} />
    <div class="tr-row"><span class="tr-mid">{perWeek(habits(), h(), 4).toFixed(1)}<span class="tr-mono"> days a week</span></span>
      <Show when={h() !== "training"}><span class="tr-mono">{LABEL[h()]} {streak(habits(), h() as "food" | "weight")} days running</span></Show></div>
    <div class="tr-cal" role="img" aria-label={`${LABEL[h()]} days, last 12 weeks`}><For each={pad()}>{(d) => <i data-on={d && d[h()] ? "" : undefined} style={{ visibility: d ? "visible" : "hidden" }} />}</For></div>
  </section>;
}
