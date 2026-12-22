import { For, Show, createMemo, createSignal } from "solid-js";
import { E, unit, today, open, toU } from "../../ctx";
import { parseKey, addDays, dateKey, daysBetween, weekStart } from "../../domain/calc";
import { whyItMoved } from "../../domain/expenditure";
import { strengthLine } from "../../domain/periods";
import { byWeekday, delta, goalWeeks, logVsScale, longest, macroAverages, macroDays, perWeek, rolling, streak, vsBudget, weekly } from "../../domain/trends";
import { workChange, workPerSet } from "../../domain/strength";
import { KCAL_PER_KG } from "../../domain/energy";
import { byDay, prCount, prsIn, sessions as liftSessions } from "../../domain/progress";
import { PARTS, sameName } from "../../domain/exercises";
import { fmtNum, fmtPair } from "../../domain/training";
import { twoPart } from "../../workout/names";
import { Spark } from "../../ui/Spark";
import { workouts } from "../../domain/workout";
import { state } from "../../store/store";
import { trendOn, catalog } from "../../store/derived";
import { Seg } from "../../ui/kit";
import { area, dateScale, fmtK, line, linear, nice, signed, steps, type Pt } from "../../ui/charts";
import "../../workout/workout.css";
import { ahead, budgetDays, current, expenditure, from, goalPath, habits, projection, rows, stage, standing, strength, timeScale, weightTrend, yearHabits } from "./data";
import { begin } from "../../workout/start";

const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
const W = 340, P = 30;
function Axis(p: { lo: string; hi: string; y: number }) {
  return <><text class="ax" x={0} y={p.y}>{p.lo}</text><text class="ax" x={W - P} y={p.y} text-anchor="end">{p.hi}</text></>;
}

const Tile = (p: { l: string; v: string; s?: string }) => <div class="tr-card"><span class="lbl">{p.l}</span><b class="tr-tile">{p.v}</b><Show when={p.s}><span class="tr-mono">{p.s}</span></Show></div>;
const Key = (p: { items: [string, string][] }) => <div class="tr-key"><For each={p.items}>{([l, c]) => <span><i style={{ background: c }} />{l}</span>}</For></div>;

// ---- Weight & goal: weigh-ins, trend, the goal's path and the projection, the changes, and the budget's history.
export function WeightView() {
  const H = 200, scale = createMemo(() => timeScale(W - P)), x = () => scale().x;
  const s = createMemo(() => { const vs = rows().flatMap(d => [d.kg, d.trend]).filter((v): v is number => v !== undefined); const g = goalPath()?.target; if (g !== undefined) vs.push(g); const o = projection()?.end; if (o) vs.push(o.lo, o.hi);
    const n = nice(Math.min(...vs), Math.max(...vs), 0.5, 0.2); return { ...n, y: linear(n.lo, n.hi, H - 18, 8) }; });
  const deltas = () => [["7 days", 7], ["14 days", 14], ["30 days", 30], ["90 days", 90], ["1 year", 364]].map(([l, n]) => ({ l, d: delta(weightTrend(), today(), n as number) }));
  const changes = createMemo(() => { const b = budgetDays(); return b.filter((d, i) => i && d.kcal !== b[i - 1].kcal).slice(-6).reverse(); });
  const month = () => delta(weightTrend(), today(), 28), weighed = () => rows().filter(d => d.kg !== undefined);
  const planWeek = () => { const p = goalPath()?.pts, t = today(), i = p?.findIndex(q => q.date > t) ?? -1; return p && i > 0 ? (p[i].kg - p[i - 1].kg) / Math.max(1, daysBetween(p[i - 1].date, p[i].date)) * 7 : undefined; };
  // The likely weight on the goal's date, while that's still ahead.
  const atEnd = () => { const g = goalPath(); return g && g.end > today() ? projection()?.end : undefined; };
  const closer = createMemo(() => {
    const c = current(), target = c?.g.targetKg; if (!c || target === undefined || c.startKg === undefined || Math.abs(c.startKg - target) < 0.3) return undefined;
    const pts = goalWeeks(trendOn(), c.g.from, c.startKg, target, today()); if (pts.length < 2) return undefined;
    const total = Math.max(...pts.map(q => q.left)), left = pts.at(-1)!.left, n = pts.length + 1, step = (W - P) / n, w = step * 0.7, y = linear(0, total, 132, 8);
    const bars = [{ x: 0, w, a: 0, b: pts[0].left, fill: "var(--c-plan)", o: 0.6 }, ...pts.slice(1).map((q, i) => ({ x: (i + 1) * step, w, a: pts[i].left, b: q.left, fill: q.left <= pts[i].left ? "var(--c-weight)" : "var(--c-warn)", o: 1 })), { x: (n - 1) * step, w, a: 0, b: left, fill: "var(--c-plan)", o: 0.35 }];
    return { total, left, bars, y, done: Math.max(0, Math.min(1, 1 - left / pts[0].left)) };
  });
  const budgets = createMemo(() => { const b = budgetDays(), v = b.map(d => d.kcal), n = nice(Math.min(...v), Math.max(...v), 100, 25), x = dateScale(b[0]?.date ?? today(), today(), 0, W - P); return { ...n, x, y: linear(n.lo, n.hi, 72, 8) }; });
  const before = (date: string) => budgetDays().filter(d => d.date < date).at(-1)?.kcal;
  const REASON: Record<string, string> = { burn: "Burn estimate moved", ahead: "Ahead of the path", behind: "Behind the path", adaptation: "Adaptation larger than planned", floor: "Held at the floor", hold: "Held: not enough evidence", reached: "Target reached", start: "Goal started" };
  // Changes over spans you've logged for; in your first week, just the one since you started.
  const spans = () => { const all = deltas(), full = all.filter(q => q.d?.full); return full.length ? full : all[0].d ? [{ l: "Since start", d: all[0].d }] : []; };
  if (!weightTrend().length) return <section class="tr-card" aria-label="No weigh-ins"><span class="tr-big">—<span class="tr-mono"> kg trend</span></span><button class="tr-none" onClick={() => open({ name: "weigh" })}><span>No weigh-ins yet</span><b>Weigh in</b></button></section>;
  return <>
    <section class="tr-card">
      <div class="tr-row"><span class="tr-big">{rows().at(-1)?.trend?.toFixed(1) ?? "—"}<span class="tr-mono"> kg trend</span></span>
        <Show when={projection()?.reach}><span class="tr-mono">Goal at this pace {fmtD(projection()!.reach!)}</span></Show></div>
      <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weight trend, weigh-ins and the projection to your goal">
        <For each={[s().lo, (s().lo + s().hi) / 2, s().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={s().y(v)} y2={s().y(v)} /><text class="ax" x={W - P + 4} y={s().y(v) + 3}>{v.toFixed(1)}</text></>}</For>
        <Show when={goalPath()}>{(g) => <path class="plan" d={line(g().pts.filter(q => q.date >= from()).map(q => [x()(q.date), s().y(q.kg)] as Pt))} />}</Show>
        <For each={rows().filter(d => d.kg !== undefined)}>{(d) => <circle class="w-dot" cx={x()(d.date)} cy={s().y(d.kg!)} r={2} />}</For>
        <Show when={weightTrend().length >= 7}><path class="w-line" d={line(rows().map(d => d.trend === undefined ? undefined : [x()(d.date), s().y(d.trend)] as Pt))} /></Show>
        <Show when={projection()?.end}>{(o) => <path class="w-cone" d={area([[scale().now, s().y(projection()!.pts[0].kg)], [x()(o().date), s().y(o().hi)]], [[scale().now, s().y(projection()!.pts[0].kg)], [x()(o().date), s().y(o().lo)]])} />}</Show>
        <Show when={projection() && projection()!.pts.length > 1}><path class="proj" d={line(projection()!.pts.map(q => [x()(q.date), s().y(q.kg)] as Pt))} /></Show>
        <Show when={ahead()}><line class="today" x1={scale().now} x2={scale().now} y1={2} y2={H - 14} /></Show>
        <text class="ax" x={0} y={H - 2}>{fmtD(from())}</text><text class="ax" x={scale().now} y={H - 2} text-anchor={ahead() ? "middle" : "end"}>Today</text><Show when={ahead()}><text class="ax" x={W} y={H - 2} text-anchor="end">{fmtD(ahead()!)}</text></Show>
      </svg>
    </section>
    <div class="tr-grid">
      <Tile l="Last 4 weeks" v={month() && !stage().early ? `${signed(month()!.kg / 4, 2)} kg/wk` : "—"} s={planWeek() !== undefined ? `plan ${signed(planWeek()!, 2)}` : undefined} />
      <Show when={standing()}>{(q) => <Tile l="Vs plan" v={q().state === "on" ? "On plan" : `${q().gap.toFixed(1)} kg ${q().state}`} />}</Show>
      <Show when={atEnd()}><Tile l={`Projected, ${fmtD(goalPath()!.end)}`} v={`${atEnd()!.kg.toFixed(1)} kg`} s={`${atEnd()!.lo.toFixed(1)}–${atEnd()!.hi.toFixed(1)}`} /></Show>
      <Tile l="Weigh-ins" v={`${weighed().length}/${rows().length} days`} s={weighed().length ? `average ${(weighed().reduce((n, d) => n + d.kg!, 0) / weighed().length).toFixed(1)} kg` : undefined} />
    </div>
    <Show when={closer()}>{(c) => <section class="tr-card" aria-label="Progress week by week">
      <div class="tr-row"><span class="tr-lbl">Week by week</span><span class="tr-mono">{Math.round(c().done * 100)}%</span></div>
      <span class="tr-big">{c().left.toFixed(1)}<span class="tr-mono"> kg to go</span></span>
      <i class="tr-prog"><b style={{ width: `${c().done * 100}%`, background: "var(--c-weight)" }} /></i>
      <svg class="tr-svg" viewBox={`0 0 ${W} 150`} role="img" aria-label="What was left to go at the end of each week">
        <For each={[0, c().total / 2, c().total]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={c().y(v)} y2={c().y(v)} /><text class="ax" x={W - P + 4} y={c().y(v) + 3}>{v.toFixed(1)}</text></>}</For>
        <For each={c().bars}>{(b) => <rect x={b.x} width={b.w} y={c().y(Math.max(b.a, b.b))} height={Math.max(1.5, Math.abs(c().y(b.a) - c().y(b.b)))} rx={1.5} fill={b.fill} opacity={b.o} />}</For>
        <text class="ax" x={0} y={148}>Goal</text><text class="ax" x={W - P} y={148} text-anchor="end">Left</text>
      </svg>
      <Key items={[["Week closer", "var(--c-weight)"], ["Week further", "var(--c-warn)"]]} />
    </section>}</Show>
    <section class="tr-card"><span class="tr-lbl">Change in trend weight</span>
      <div class="tr-list"><For each={spans()}>{(d) => <div><span>{d.l}<Show when={d.d && !d.d.full}><span class="tr-mono"> · since {fmtD(d.d!.since)}</span></Show></span><span class="mono">{d.d ? signed(d.d.kg) : "—"} kg</span></div>}</For></div>
    </section>
    <Show when={budgetDays().length}>
      <section class="tr-card" aria-label="Budget adjustments"><div class="tr-row"><span class="tr-lbl">Daily budget</span><span class="tr-mono">{E(budgetDays().at(-1)!.kcal)} {unit()}</span></div>
        <svg class="tr-svg" viewBox={`0 0 ${W} 90`} role="img" aria-label="Daily budget since the goal started">
          <For each={[budgets().lo, budgets().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={budgets().y(v)} y2={budgets().y(v)} /><text class="ax" x={W - P + 4} y={budgets().y(v) + 3}>{fmtK(toU(v))}</text></>}</For>
          <path class="b-line" d={steps(budgetDays().map(d => [budgets().x(d.date), budgets().y(d.kcal)] as Pt))} /><Axis lo={fmtD(budgetDays()[0].date)} hi="Today" y={88} />
        </svg>
        <div class="tr-list"><For each={changes()} fallback={<span class="tr-mono">No changes yet: the budget is on plan.</span>}>{(d) => <div><span>{fmtD(d.date)}<Show when={d.reason !== "burn"}><span class="tr-mono"> · {REASON[d.reason] ?? d.reason}</span></Show></span><span class="mono">{before(d.date) !== undefined ? `${E(before(d.date)!)} → ` : ""}{E(d.kcal)}</span></div>}</For></div>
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
    return ([["Body weight", w.body, "var(--c-weight)"], ["Adaptation", w.adaptation, "var(--c-energy)"], ["Learned from your log", w.learned, "var(--muted)"]] as const).map(([l, v, c]) => ({ l, v, c, w: `${Math.abs(v) / m * 100}%` })); };
  const H2 = 170, cmp = createMemo(() => vsBudget(rows().map(d => ({ kcal: d.logged ? d.eaten : undefined, budget: d.budget }))));
  const e2 = createMemo(() => { if (mode() === "eaten") { const hi = nice(0, Math.max(1000, ...rows().flatMap(d => [d.eaten ?? 0, d.budget ?? 0, d.burn ?? 0])), 500).hi; return { lo: 0, hi, y: linear(0, hi, H2 - 18, 8) }; }
    const m = Math.max(500, ...rows().map(d => d.logged && d.eaten !== undefined && d.budget !== undefined ? Math.abs(d.eaten - d.budget) : 0)); const r = Math.ceil(m / 250) * 250; return { lo: -r, hi: r, y: linear(-r, r, H2 - 18, 8) }; });
  const avgGap = createMemo(() => rolling(rows().map(d => d.logged && d.eaten !== undefined && d.budget !== undefined ? d.eaten - d.budget : undefined)));
  const bw = () => Math.max(1, (W - P) / rows().length * 0.62);
  // What you ate on logged days, whether or not a goal set a budget for them.
  const mean = () => { const d = rows().filter(q => q.logged && q.eaten !== undefined); return d.length ? d.reduce((n, q) => n + q.eaten!, 0) / d.length : undefined; };
  const [against, setAgainst] = createSignal<"budget" | "burn">("burn");
  const balance = createMemo(() => { const g = rows().map(d => { const b = against() === "burn" ? d.burn : d.budget; return d.logged && d.eaten !== undefined && b !== undefined ? d.eaten - b : undefined; }), weeks = weekly(g), v = g.filter((n): n is number => n !== undefined);
    const r = Math.ceil(Math.max(250, ...weeks.map(w => Math.abs(w.v ?? 0))) / 250) * 250; return { weeks, r, step: (W - P) / weeks.length, y: linear(-r, r, 112, 8), avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined }; });
  const scale = createMemo(() => { const q = logVsScale(rows(), KCAL_PER_KG); return q.some(d => d.scale !== undefined) ? q : []; });
  const s3 = createMemo(() => { const v = scale().flatMap(q => [q.log, q.scale ?? 0]), n = nice(Math.min(0, ...v), Math.max(0, ...v), 1); return { ...n, y: linear(n.lo, n.hi, 122, 8) }; });
  if (!rows().some(d => d.eaten !== undefined)) return <section class="tr-card" aria-label="No meals"><span class="tr-big">—<span class="tr-mono"> {unit()}/day</span></span><button class="tr-none" onClick={() => open({ name: "meal", at: Date.now() })}><span>No meals in this range</span><b>Add a meal</b></button></section>;
  return <>
    <section class="tr-card" aria-label="Calories eaten, budget and burn">
      <div class="tr-row"><span><span class="tr-big">{mode() === "eaten" ? mean() !== undefined ? E(mean()!) : "—" : cmp() ? signed(toU(cmp()!.gap), 0) : "—"}</span> <span class="tr-mono">{unit()}/day{mode() === "eaten" ? "" : " vs budget"}</span></span>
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
      <Key items={mode() === "eaten" ? [["Eaten", "var(--c-energy)"], ["Burn", "var(--c-burn)"]] : [["Over", "var(--c-warn)"], ["Under", "var(--c-good)"]]} />
      <Seg class="jf-fill" label="View" value={mode()} onChange={setMode} options={[{ v: "eaten", label: "Eaten" }, { v: "gap", label: "Vs budget" }]} />
    </section>
    <section class="tr-card" aria-label="Burn estimate">
      <div class="tr-row"><span><span class="tr-lbl">Burn estimate{stage().learning ? " · learning" : ""}</span><br /><span class="tr-big">{now() ? E(now()!.kcal) : "—"}</span> <span class="tr-mono">{now() ? `±${E(now()!.hi - now()!.kcal)} ` : ""}{unit()}/day</span></span>
        <span class="tr-mono">{why() ? `${signed(toU(why()!.total), 0)} since ${fmtD(ex()[0].date)}` : ""}</span></div>
      <Show when={ex().length > 1} >
        <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Estimated burn with its 80% range">
          <For each={[s().lo, s().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={s().y(v)} y2={s().y(v)} /><text class="ax" x={W - P + 4} y={s().y(v) + 3}>{fmtK(toU(v))}</text></>}</For>
          <path class="e-band" d={area(ex().map(d => [x()(d.date), s().y(d.hi)] as Pt), ex().map(d => [x()(d.date), s().y(d.lo)] as Pt))} />
          <path class="e-line" d={line(ex().map(d => [x()(d.date), s().y(d.kcal)] as Pt))} />
          <Axis lo={fmtD(ex()[0].date)} hi="Today" y={H - 2} />
        </svg>
        <For each={bars()}>{(b) => <div class="tr-bars"><span>{b.l}</span><i><b style={{ width: b.w, background: b.c }} /></i><span class="tr-mono" style={{ "text-align": "right" }}>{signed(toU(b.v), 0)}</span></div>}</For>
      </Show>
    </section>
    <section class="tr-card" aria-label="Balance by week">
      <div class="tr-row"><span><span class="tr-lbl">Balance · weekly average</span><br /><span class="tr-big">{balance().avg === undefined ? "—" : signed(toU(balance().avg!), 0)}</span> <span class="tr-mono">{unit()}/day</span></span>
        <Seg label="Balance against" value={against()} onChange={setAgainst} options={[{ v: "budget", label: "Budget" }, { v: "burn", label: "Burn" }]} /></div>
      <svg class="tr-svg" viewBox={`0 0 ${W} 130`} role="img" aria-label={`Weekly average intake minus ${against()}`}>
        <For each={[-balance().r, 0, balance().r]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={balance().y(v)} y2={balance().y(v)} /><text class="ax" x={W - P + 4} y={balance().y(v) + 3}>{signed(toU(v), 0).replace("±", "")}</text></>}</For>
        <For each={balance().weeks}>{(w, i) => <Show when={w.v !== undefined}><rect x={(i() + 0.18) * balance().step} width={balance().step * 0.64} y={balance().y(Math.max(0, w.v!))} height={Math.max(1, Math.abs(balance().y(w.v!) - balance().y(0)))} rx={1.5} fill="var(--c-energy)" /></Show>}</For>
        <Axis lo={fmtD(from())} hi="Today" y={128} />
      </svg>
    </section>
    <Show when={scale().length}><section class="tr-card" aria-label="Your log against the scale"><span class="tr-lbl">Your log against the scale</span>
      <div class="tr-grid"><div><Key items={[["Log predicts", "var(--c-energy)"]]} /><span class="tr-mid">{signed(scale().at(-1)!.log)}<span class="tr-mono"> kg</span></span></div><div><Key items={[["Trend weight moved", "var(--c-weight)"]]} /><span class="tr-mid">{signed(scale().filter(q => q.scale !== undefined).at(-1)!.scale!)}<span class="tr-mono"> kg</span></span></div></div>
      <svg class="tr-svg" viewBox={`0 0 ${W} 140`} role="img" aria-label="Predicted and actual weight change">
        <For each={[s3().hi, (s3().hi + s3().lo) / 2, s3().lo]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={s3().y(v)} y2={s3().y(v)} /><text class="ax" x={W - P + 4} y={s3().y(v) + 3}>{signed(v).replace("±", "")}</text></>}</For>
        <path class="l-line" d={line(scale().map((q, i) => [x()(rows()[i].date), s3().y(q.log)] as Pt))} /><path class="w-line" d={line(scale().map((q, i) => q.scale === undefined ? undefined : [x()(rows()[i].date), s3().y(q.scale)] as Pt))} />
        <Axis lo={fmtD(from())} hi="Today" y={138} />
      </svg></section></Show>
  </>;
}

// ---- Macros: calories from each macro per day against the budget, and the averages against their targets.
export function MacrosView() {
  const H = 170, x = createMemo(() => dateScale(from(), today(), 0, W - P));
  const hi = createMemo(() => nice(0, Math.max(1000, ...rows().flatMap(d => [d.total.kcal, d.budget ?? 0])), 500).hi), y = createMemo(() => linear(0, hi(), H - 18, 8));
  const avg = createMemo(() => macroAverages(rows().map(d => ({ total: d.total, target: d.target, logged: d.logged }))));
  const [by, setBy] = createSignal<"day" | "week">("day");
  const bars = createMemo(() => {
    if (by() === "day") { const w = Math.max(1, (W - P) / rows().length * 0.62); return rows().filter(d => d.eaten !== undefined).map(d => ({ p: d.total.p, c: d.total.c, f: d.total.f, x: x()(d.date) - w / 2, w, logged: d.logged })); }
    const g = (k: "p" | "c" | "f") => weekly(rows().map(d => d.logged ? d.total[k] : undefined)), [p, c, f] = [g("p"), g("c"), g("f")], step = (W - P) / p.length;
    return p.map((q, i) => ({ p: q.v ?? 0, c: c[i].v ?? 0, f: f[i].v ?? 0, x: (i + 0.18) * step, w: step * 0.64, logged: true }));
  });
  const onTarget = createMemo(() => macroDays(rows()));
  const M = [["p", "Protein", "var(--c-p)", 4], ["c", "Carbs", "var(--c-c)", 4], ["f", "Fat", "var(--c-f)", 9]] as const;
  return <>
    <section class="tr-card">
      <div class="tr-row"><span><span class="tr-big">{avg() ? E(avg()!.eaten.kcal) : "—"}</span> <span class="tr-mono">{unit()}/day</span></span><span class="tr-mono">{avg()?.logged ?? 0}/{rows().length} days logged</span></div>
      <div class="tr-mac"><For each={M}>{([k, l, c]) => <span><i style={{ background: c }}>{l[0]}</i>{avg() ? Math.round(avg()!.eaten[k]) : "—"} g</span>}</For></div>
      <div class="tr-row"><span class="tr-lbl">Calories from each macro</span><Seg label="Group" value={by()} onChange={setBy} options={[{ v: "day", label: "Daily" }, { v: "week", label: "Weekly" }]} /></div>
      <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Calories split into protein, carbs and fat, with budget">
        <For each={[0, hi() / 2, hi()]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={y()(v)} y2={y()(v)} /><text class="ax" x={W - P + 4} y={y()(v) + 3}>{fmtK(toU(v))}</text></>}</For>
        <For each={bars()}>{(d) => { let base = 0; return <For each={M}>{([k, , c, kc]) => { const v = d[k] * kc, y0 = base; base += v;
          return <rect x={d.x} y={y()(y0 + v)} width={d.w} height={Math.max(0, y()(y0) - y()(y0 + v))} fill={c} opacity={d.logged ? 0.85 : 0.4} />; }}</For>; }}</For>
        <path class="e-budget" d={steps(rows().filter(d => d.budget !== undefined).map(d => [x()(d.date), y()(d.budget!)] as Pt))} />
        <Axis lo={fmtD(from())} hi="Today" y={H - 2} />
      </svg>
    </section>
    <section class="tr-card" aria-label="Days on target"><span class="tr-lbl">Days on target</span>
      <Show when={onTarget().of} fallback={<span class="tr-mono">Nothing logged in this range.</span>}>
        <For each={M}>{([k, l, c]) => <div class="tr-day"><span class="tr-mac"><span><i style={{ background: c }}>{l[0]}</i>{l}</span></span><span class="tr-mono">{k === "p" ? "≥ 90%" : "± 10%"}</span><span class="mono">{onTarget()[k]}/{onTarget().of} days</span>
          <i class="tr-prog"><b style={{ width: `${onTarget()[k] / onTarget().of * 100}%`, background: c }} /></i></div>}</For>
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
  const inRange = createMemo(() => workouts(state.events).filter(w => w.status === "completed" && dateKey(w.at) >= from()));
  // Each lift you've done lately: its last best set, and its best estimated max each day over the range.
  const lifts = createMemo(() => [...work().lifts.entries()].sort((a, b) => b[1].sets - a[1].sets).slice(0, 8).map(([k]) => {
    const name = catalog().variant(k).variant.name, days = byDay(liftSessions(state.events, name)).filter(s => dateKey(s.at) >= from()), top = days.at(-1)?.top;
    return { name, top: top ? fmtPair(top) : "", pts: days.map(s => s.e1rm).filter((v): v is number => v !== undefined), prs: inRange().filter(w => prsIn(state.events, w).some(x => sameName(x.exercise, name))).length };
  }));
  // Work per hard set for each movement pattern, a point for every two weeks of the range.
  const groups = createMemo(() => { const n = Math.min(8, Math.max(2, Math.floor(rows().length / 14))), spans = Array.from({ length: n }, (_, i) => workPerSet(state.events, addDays(today(), -14 * (n - i) + 1), addDays(today(), -14 * (n - i - 1)), trendOn(), catalog()).by);
    return (["push", "pull", "legs", "hinge"] as const).map(g => ({ l: g[0].toUpperCase() + g.slice(1), now: work().by[g], pts: spans.map(b => b[g]).filter((v): v is number => v !== undefined) })); });
  // Hard sets a week for each body part, most first.
  const regions = createMemo(() => { const since = addDays(today(), -27), n = new Map<string, number>();
    for (const w of workouts(state.events)) if (w.status === "completed" && dateKey(w.at) >= since) for (const x of w.sets) if (x.kind === "strength" && !x.warmup) { const r = catalog().variant(x.exercise).movement.region; n.set(r, (n.get(r) ?? 0) + 0.25); }
    return PARTS.filter(p => n.has(p.v)).map(p => ({ l: p.label, n: n.get(p.v)! })).sort((a, b) => b.n - a.n); });
  const sessions = () => perWeek(habits(), "training", 4);
  const now = () => weeks().at(-1);
  if (!stage().trained) return <section class="tr-card" aria-label="No recent training"><span class="lbl">Sessions · 4 weeks</span><span class="tr-big">0</span>
    <button class="tr-none" onClick={() => begin()}><span>{stage().strength ? "Strength index paused" : "No workouts yet"}</span><b>Start a workout</b></button></section>;
  return <>
    <section class="tr-card" aria-label="Strength index">
      <div class="tr-row"><span><span class="tr-lbl">Strength index</span><br /><span class="tr-big">{now() && stage().strength ? now()!.index.toFixed(1) : "—"}</span></span>
        <span class="tr-mono">{!stage().strength ? "after 2 weeks" : now() ? `±${(now()!.hi - now()!.index).toFixed(1)} · ${now()!.lifts} lifts this week` : ""}</span></div>
      <Show when={weeks().length > 1}>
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
    <section class="tr-card" aria-label="Work per hard set">
      <div class="tr-row"><span><span class="tr-lbl">Work per hard set · 4 weeks</span><br /><span class="tr-mid">{work().headline ? fmtNum(Math.round(work().headline!)) : "—"}<span class="tr-mono"> kg × reps</span></span></span><span class="tr-mono">{change() !== undefined ? `${signed(change()! * 100)}% like for like` : ""}</span></div>
      <div class="tr-list"><For each={groups()}>{(g) => <div class="tr-lift"><span>{g.l}</span><Show when={g.pts.length > 1} fallback={<span />}><Spark values={g.pts} /></Show><span class="tr-end mono">{g.now ? fmtNum(Math.round(g.now)) : "—"}<Show when={g.pts.length > 1}><small>{signed((g.pts.at(-1)! / g.pts[0] - 1) * 100)}%</small></Show></span></div>}</For></div>
    </section>
    <section class="tr-card" aria-label="Consistency, last 4 weeks"><span class="tr-lbl">Consistency · 4 weeks</span>
      <div class="tr-grid"><div><span class="tr-mid">{sessions().toFixed(1)}<span class="tr-mono">{current()?.g.sessionsPerWeek ? ` / ${current()!.g.sessionsPerWeek} planned` : ""}</span></span><br /><span class="lbl">Sessions/wk</span></div>
        <div><span class="tr-mid">{Math.round(regions().reduce((n, x) => n + x.n, 0))}</span><br /><span class="lbl">Hard sets/wk</span></div></div></section>
    <section class="tr-card" aria-label="Lifts"><span class="tr-lbl">Lifts · estimated 1RM</span>
      <div class="tr-list"><For each={lifts()} fallback={<span class="tr-mono">No lifts logged in the last 4 weeks.</span>}>{(l) => <button class="tr-lift" onClick={() => open({ name: "exercisePage", exercise: l.name })}>
        <span class="pn-two"><span>{twoPart(l.name).move}</span><span class="tr-mono">{l.top}</span></span><Show when={l.pts.length > 1} fallback={<span />}><Spark values={l.pts} /></Show>
        <span class="tr-end mono">{l.pts.length ? l.pts.at(-1)!.toFixed(1) : "—"}<Show when={l.pts.length > 1}><small>{signed(l.pts.at(-1)! - l.pts[0])} kg</small></Show><Show when={l.prs}><small data-pr>{l.prs} PR{l.prs === 1 ? "" : "s"}</small></Show></span></button>}</For></div>
    </section>
    <Show when={regions().length}><section class="tr-card" aria-label="Sets a week by muscle"><span class="tr-lbl">Sets/wk by muscle · 4 weeks</span>
      <For each={regions()}>{(m) => <div class="tr-hbar"><span>{m.l}</span><i class="tr-prog"><b style={{ width: `${m.n / regions()[0].n * 100}%`, background: "var(--c-train)" }} /></i><span class="mono">{fmtNum(Math.round(m.n * 10) / 10)}</span></div>}</For></section></Show>
  </>;
}

// ---- Habits: the last 12 weeks as a grid for one habit, in its own colour, with its streaks and which days you miss.
export function HabitsView() {
  const [h, setH] = createSignal<"food" | "weight" | "training">("food");
  const LABEL = { food: "Logged", weight: "Weighed", training: "Trained" } as const, TONE = { food: "var(--c-energy)", weight: "var(--c-weight)", training: "var(--c-train)" } as const;
  const pad = () => { const d = habits(); const lead = (parseKey(d[0].date).getDay() + 6) % 7; return [...Array(lead).fill(undefined), ...d]; };
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  const facts = () => [["Current streak", h() === "training" ? undefined : days(streak(yearHabits(), h() as "food" | "weight"))], ["Longest streak", h() === "training" ? undefined : days(longest(yearHabits(), h()))], ["Last 12 months", days(yearHabits().filter(d => d[h()]).length)], ["A week", days(+perWeek(habits(), h(), 12).toFixed(1))]].filter(f => f[1]) as [string, string][];
  return <>
    <section class="tr-card" aria-label="Habits, last 12 weeks" style={{ "--tone": TONE[h()] }}>
      <Seg class="jf-fill" label="Habit" value={h()} onChange={setH} options={[{ v: "food", label: "Food" }, { v: "weight", label: "Weight" }, { v: "training", label: "Training" }]} />
      <div class="tr-cal" role="img" aria-label={`${LABEL[h()]} days, last 12 weeks`}><For each={pad()}>{(d) => <i data-on={d && d[h()] ? "" : undefined} style={{ visibility: d ? "visible" : "hidden" }} />}</For></div>
      <div class="tr-row"><span class="tr-mono">{fmtD(habits()[0].date)}</span><span class="tr-mono">Today</span></div>
      <div class="tr-grid"><For each={facts()}>{([l, v]) => <div><span class="lbl">{l}</span><br /><span class="tr-tile">{v}</span></div>}</For></div>
    </section>
    <section class="tr-card" aria-label="By day of the week"><span class="tr-lbl">By day of the week</span>
      <For each={byWeekday(yearHabits(), h())}>{(v, i) => <div class="tr-hbar"><span>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i()]}</span><i class="tr-prog"><b style={{ width: `${v * 100}%`, background: TONE[h()] }} /></i><span class="mono">{Math.round(v * 100)}%</span></div>}</For></section>
  </>;
}
