import { TRENDS } from "../../core/trends";
import { screen } from "../../ui/screen";
import { For, Show, createMemo, createSignal } from "solid-js";
import { E, unit, today, open, toU } from "../../app/nav";
import { fmtNum } from "../../domain/training";
import { Spark } from "../../ui/Spark";
import { Seg } from "../../ui/kit";
import { area, aheadScale, dateScale, fmtK, line, linear, nice, signed, steps, type Pt } from "../../ui/charts";
import { HABITS, fmtD, fromMonday } from "./Home";
import "../../workout/workout.css";

const W = 340, P = 30;
function Axis(p: { lo: string; hi: string; y: number }) {
  return <><text class="ax" x={0} y={p.y}>{p.lo}</text><text class="ax" x={W - P} y={p.y} text-anchor="end">{p.hi}</text></>;
}

const Tile = (p: { l: string; v: string; s?: string }) => <div class="tr-card"><span class="lbl">{p.l}</span><b class="tr-tile">{p.v}</b><Show when={p.s}><span class="tr-mono">{p.s}</span></Show></div>;
const Key = (p: { items: [string, string][] }) => <div class="tr-key"><For each={p.items}>{([l, c]) => <span><i style={{ background: c }} />{l}</span>}</For></div>;

// ---- Weight & goal: weigh-ins, trend, the goal's path and the projection, the changes, and the budget's history.
export function WeightView() {
  const H = 200, q = screen(TRENDS.weight(), "days", "path", "projection", "weekByWeek", "budgets"), d = () => q.data, rows = () => q.line("days"), path = () => q.line("path"), projection = () => q.line("projection"), budgetDays = () => q.line("budgets"), from = () => rows()[0].date, ahead = () => d().until;
  const scale = createMemo(() => aheadScale(from(), today(), ahead(), W - P)), x = () => scale().x;
  const s = createMemo(() => { const vs = rows().flatMap(d => [d.kg, d.trend]).filter(v => v !== null); const g = path()?.target; if (g !== undefined) vs.push(g); const o = projection()?.end; if (o) vs.push(o.lo, o.hi);
    const n = nice(Math.min(...vs), Math.max(...vs), 0.5, 0.2); return { ...n, y: linear(n.lo, n.hi, H - 18, 8) }; });
  const closer = createMemo(() => {
    const c = q.line("weekByWeek"); if (!c) return undefined; const pts = c.left, total = Math.max(...pts), left = pts.at(-1)!, n = pts.length + 1, step = (W - P) / n, w = step * 0.7, y = linear(0, total, 132, 8);
    const bars = [{ x: 0, w, a: 0, b: pts[0], fill: "var(--c-plan)", o: 0.6 }, ...pts.slice(1).map((v, i) => ({ x: (i + 1) * step, w, a: pts[i], b: v, fill: v <= pts[i] ? "var(--c-weight)" : "var(--c-warn)", o: 1 })), { x: (n - 1) * step, w, a: 0, b: left, fill: "var(--c-plan)", o: 0.35 }];
    return { total, left, bars, y, done: c.done };
  });
  const budgets = createMemo(() => { const b = budgetDays(), v = b.map(d => d.kcal), n = nice(Math.min(...v), Math.max(...v), 100, 25), x = dateScale(b[0]?.date ?? today(), today(), 0, W - P); return { ...n, x, y: linear(n.lo, n.hi, 72, 8) }; });
  const REASON: Record<string, string> = { burn: "Burn estimate moved", ahead: "Ahead of the path", behind: "Behind the path", adaptation: "Adaptation larger than planned", floor: "Held at the floor", hold: "Held: not enough evidence", reached: "Target reached", start: "Goal started" };
  return <Show when={d().stage.weighIns} fallback={<section class="tr-card" aria-label="No weigh-ins"><span class="tr-big">—<span class="tr-mono"> kg trend</span></span><button class="tr-none" onClick={() => open({ name: "weigh" })}><span>No weigh-ins yet</span><b>Weigh in</b></button></section>}>
    <section class="tr-card">
      <div class="tr-row"><span class="tr-big">{rows().at(-1)!.trend?.toFixed(1) ?? "—"}<span class="tr-mono"> kg trend</span></span>
        <Show when={projection()?.reach}><span class="tr-mono">Goal at this pace {fmtD(projection()!.reach!)}</span></Show></div>
      <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weight trend, weigh-ins and the projection to your goal">
        <For each={[s().lo, (s().lo + s().hi) / 2, s().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={s().y(v)} y2={s().y(v)} /><text class="ax" x={W - P + 4} y={s().y(v) + 3}>{v.toFixed(1)}</text></>}</For>
        <Show when={path()}>{(g) => <path class="plan" d={line(g().pts.filter(q => q.date >= from()).map(q => [x()(q.date), s().y(q.kg)] as Pt))} />}</Show>
        <For each={rows().filter(d => d.kg !== null)}>{(d) => <circle class="w-dot" cx={x()(d.date)} cy={s().y(d.kg!)} r={2} />}</For>
        <Show when={d().stage.weighIns >= 7}><path class="w-line" d={line(rows().map(d => d.trend === null ? undefined : [x()(d.date), s().y(d.trend)] as Pt))} /></Show>
        <Show when={projection()?.end}>{(o) => <path class="w-cone" d={area([[scale().now, s().y(projection()!.pts[0].kg)], [x()(o().date), s().y(o().hi)]], [[scale().now, s().y(projection()!.pts[0].kg)], [x()(o().date), s().y(o().lo)]])} />}</Show>
        <Show when={projection() && projection()!.pts.length > 1}><path class="proj" d={line(projection()!.pts.map(q => [x()(q.date), s().y(q.kg)] as Pt))} /></Show>
        <Show when={ahead()}><line class="today" x1={scale().now} x2={scale().now} y1={2} y2={H - 14} /></Show>
        <text class="ax" x={0} y={H - 2}>{fmtD(from())}</text><text class="ax" x={scale().now} y={H - 2} text-anchor={ahead() ? "middle" : "end"}>Today</text><Show when={ahead()}><text class="ax" x={W} y={H - 2} text-anchor="end">{fmtD(ahead()!)}</text></Show>
      </svg>
    </section>
    <div class="tr-grid">
      <Tile l="Last 4 weeks" v={d().monthChange && !d().stage.early ? `${signed(d().monthChange!.kg / 4, 2)} kg/wk` : "—"} s={d().planPerWeek !== null ? `plan ${signed(d().planPerWeek!, 2)}` : undefined} />
      <Show when={d().standing}>{(q) => <Tile l="Vs plan" v={q().state === "on" ? "On plan" : `${q().gap.toFixed(1)} kg ${q().state}`} />}</Show>
      <Show when={d().atGoalDate}>{(o) => <Tile l={`Projected, ${fmtD(path()!.end)}`} v={`${o().kg.toFixed(1)} kg`} s={`${o().lo.toFixed(1)}–${o().hi.toFixed(1)}`} />}</Show>
      <Tile l="Weigh-ins" v={`${d().weighIns.days}/${rows().length} days`} s={d().weighIns.averageKg !== null ? `average ${d().weighIns.averageKg!.toFixed(1)} kg` : undefined} />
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
      <div class="tr-list"><For each={d().spans}>{(d) => <div><span>{d.name}<Show when={d.change && !d.change.full}><span class="tr-mono"> · since {fmtD(d.change!.since)}</span></Show></span><span class="mono">{d.change ? signed(d.change.kg) : "—"} kg</span></div>}</For></div>
    </section>
    <Show when={budgetDays().length}>
      <section class="tr-card" aria-label="Budget adjustments"><div class="tr-row"><span class="tr-lbl">Daily budget</span><span class="tr-mono">{E(budgetDays().at(-1)!.kcal)} {unit()}</span></div>
        <svg class="tr-svg" viewBox={`0 0 ${W} 90`} role="img" aria-label="Daily budget since the goal started">
          <For each={[budgets().lo, budgets().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={budgets().y(v)} y2={budgets().y(v)} /><text class="ax" x={W - P + 4} y={budgets().y(v) + 3}>{fmtK(toU(v))}</text></>}</For>
          <path class="b-line" d={steps(budgetDays().map(d => [budgets().x(d.date), budgets().y(d.kcal)] as Pt))} /><Axis lo={fmtD(budgetDays()[0].date)} hi="Today" y={88} />
        </svg>
        <div class="tr-list"><For each={d().budgetChanges} fallback={<span class="tr-mono">No changes yet: the budget is on plan.</span>}>{(d) => <div><span>{fmtD(d.date)}<Show when={d.reason !== "burn"}><span class="tr-mono"> · {REASON[d.reason] ?? d.reason}</span></Show></span><span class="mono">{d.before !== null ? `${E(d.before)} → ` : ""}{E(d.kcal)}</span></div>}</For></div>
      </section>
    </Show>
  </Show>;
}

// ---- Energy: the burn estimate with its 80% range and why it moved, then eaten against budget and burn.
export function EnergyView() {
  const q = screen(TRENDS.energy(), "days", "burn", "gapAverage", "balance", "logAgainstScale"), d = () => q.data, rows = () => q.line("days"), ex = () => q.line("burn"), now = () => ex().at(-1), avgGap = () => q.line("gapAverage"), scale = () => q.line("logAgainstScale"), cmp = () => d().againstBudget, why = () => d().why, from = () => rows()[0].date;
  const H2 = 170, bw = () => Math.max(1, (W - P) / rows().length * 0.62);
  const bars = () => { const w = why(); if (!w) return []; const m = Math.max(1, ...[w.body, w.adaptation, w.learned].map(Math.abs));
    return ([["Body weight", w.body, "var(--c-weight)"], ["Adaptation", w.adaptation, "var(--c-energy)"], ["Learned from your log", w.learned, "var(--muted)"]] as const).map(([l, v, c]) => ({ l, v, c, w: `${Math.abs(v) / m * 100}%` })); };
  const [mode, setMode] = createSignal<"eaten" | "gap">("eaten");
  const H = 150, x = createMemo(() => dateScale(from(), today(), 0, W - P));
  const s = createMemo(() => { const n = nice(Math.min(...ex().map(d => d.lo)), Math.max(...ex().map(d => d.hi)), 100, 40); return { ...n, y: linear(n.lo, n.hi, H - 18, 8) }; });
  const e2 = createMemo(() => { if (mode() === "eaten") { const hi = nice(0, Math.max(1000, ...rows().flatMap(d => [d.eaten ?? 0, d.budget ?? 0, d.burn ?? 0])), 500).hi; return { lo: 0, hi, y: linear(0, hi, H2 - 18, 8) }; }
    const m = Math.max(500, ...rows().map(d => d.logged && d.eaten !== null && d.budget !== null ? Math.abs(d.eaten - d.budget) : 0)); const r = Math.ceil(m / 250) * 250; return { lo: -r, hi: r, y: linear(-r, r, H2 - 18, 8) }; });
  const [against, setAgainst] = createSignal<"budget" | "burn">("burn");
  const balance = createMemo(() => { const { weeks, avg } = q.line("balance")[against()], r = Math.ceil(Math.max(250, ...weeks.map(w => Math.abs(w ?? 0))) / 250) * 250; return { weeks, r, step: (W - P) / weeks.length, y: linear(-r, r, 112, 8), avg }; });
  const s3 = createMemo(() => { const v = scale().flatMap(q => [q.log, q.scale ?? 0]), n = nice(Math.min(0, ...v), Math.max(0, ...v), 1); return { ...n, y: linear(n.lo, n.hi, 122, 8) }; });
  return <Show when={rows().some(d => d.eaten !== null)} fallback={<section class="tr-card" aria-label="No meals"><span class="tr-big">—<span class="tr-mono"> {unit()}/day</span></span><button class="tr-none" onClick={() => open({ name: "meal", at: Date.now() })}><span>No meals in this range</span><b>Add a meal</b></button></section>}>
    <section class="tr-card" aria-label="Calories eaten, budget and burn">
      <div class="tr-row"><span><span class="tr-big">{mode() === "eaten" ? d().mean !== null ? E(d().mean!) : "—" : cmp() ? signed(toU(cmp()!.gap), 0) : "—"}</span> <span class="tr-mono">{unit()}/day{mode() === "eaten" ? "" : " vs budget"}</span></span>
        <Show when={cmp()}><span class="tr-mono">{cmp()!.within}/{cmp()!.logged} days within ±{E(150)}</span></Show></div>
      <svg class="tr-svg" viewBox={`0 0 ${W} ${H2}`} role="img" aria-label={mode() === "eaten" ? "Calories eaten with budget and estimated burn" : "Each day's intake minus the budget"}>
        <For each={[e2().lo, mode() === "gap" ? 0 : e2().hi / 2, e2().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={e2().y(v)} y2={e2().y(v)} /><text class="ax" x={W - P + 4} y={e2().y(v) + 3}>{fmtK(toU(v))}</text></>}</For>
        <Show when={mode() === "eaten"} fallback={<>
          <For each={rows().filter(d => d.logged && d.eaten !== null && d.budget !== null)}>{(d) => { const v = d.eaten! - d.budget!; return <rect class={v > 0 ? "up" : "down"} x={x()(d.date) - bw() / 2} y={e2().y(Math.max(0, v))} width={bw()} height={Math.abs(e2().y(v) - e2().y(0))} />; }}</For>
          <path class="e-avg" d={line(rows().map((d, i) => avgGap()[i] === null ? undefined : [x()(d.date), e2().y(avgGap()[i]!)] as Pt))} /></>}>
          <For each={rows().filter(d => d.eaten !== null)}>{(d) => <rect class="e-bar" x={x()(d.date) - bw() / 2} y={e2().y(d.eaten!)} width={bw()} height={Math.max(0, e2().y(0) - e2().y(d.eaten!))} opacity={d.logged ? 1 : 0.45} />}</For>
          <path class="e-budget" d={steps(rows().filter(d => d.budget !== null).map(d => [x()(d.date), e2().y(d.budget!)] as Pt))} />
          <path class="e-burn" d={line(rows().map(d => d.burn === null ? undefined : [x()(d.date), e2().y(d.burn)] as Pt))} />
        </Show>
        <Axis lo={fmtD(from())} hi="Today" y={H2 - 2} />
      </svg>
      <Key items={mode() === "eaten" ? [["Eaten", "var(--c-energy)"], ["Burn", "var(--c-burn)"]] : [["Over", "var(--c-warn)"], ["Under", "var(--c-good)"]]} />
      <Seg class="jf-fill" label="View" value={mode()} onChange={setMode} options={[{ v: "eaten", label: "Eaten" }, { v: "gap", label: "Vs budget" }]} />
    </section>
    <section class="tr-card" aria-label="Burn estimate">
      <div class="tr-row"><span><span class="tr-lbl">Burn estimate{d().learning ? " · learning" : ""}</span><br /><span class="tr-big">{now() ? E(now()!.kcal) : "—"}</span> <span class="tr-mono">{now() ? `±${E(now()!.hi - now()!.kcal)} ` : ""}{unit()}/day</span></span>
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
      <div class="tr-row"><span><span class="tr-lbl">Balance · weekly average</span><br /><span class="tr-big">{balance().avg === null ? "—" : signed(toU(balance().avg!), 0)}</span> <span class="tr-mono">{unit()}/day</span></span>
        <Seg label="Balance against" value={against()} onChange={setAgainst} options={[{ v: "budget", label: "Budget" }, { v: "burn", label: "Burn" }]} /></div>
      <svg class="tr-svg" viewBox={`0 0 ${W} 130`} role="img" aria-label={`Weekly average intake minus ${against()}`}>
        <For each={[-balance().r, 0, balance().r]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={balance().y(v)} y2={balance().y(v)} /><text class="ax" x={W - P + 4} y={balance().y(v) + 3}>{signed(toU(v), 0).replace("±", "")}</text></>}</For>
        <For each={balance().weeks}>{(w, i) => <Show when={w !== null}><rect x={(i() + 0.18) * balance().step} width={balance().step * 0.64} y={balance().y(Math.max(0, w!))} height={Math.max(1, Math.abs(balance().y(w!) - balance().y(0)))} rx={1.5} fill="var(--c-energy)" /></Show>}</For>
        <Axis lo={fmtD(from())} hi="Today" y={128} />
      </svg>
    </section>
    <Show when={scale().length}><section class="tr-card" aria-label="Your log against the scale"><span class="tr-lbl">Your log against the scale</span>
      <div class="tr-grid"><div><Key items={[["Log predicts", "var(--c-energy)"]]} /><span class="tr-mid">{signed(scale().at(-1)!.log)}<span class="tr-mono"> kg</span></span></div><div><Key items={[["Trend weight moved", "var(--c-weight)"]]} /><span class="tr-mid">{signed(scale().filter(q => q.scale !== null).at(-1)!.scale!)}<span class="tr-mono"> kg</span></span></div></div>
      <svg class="tr-svg" viewBox={`0 0 ${W} 140`} role="img" aria-label="Predicted and actual weight change">
        <For each={[s3().hi, (s3().hi + s3().lo) / 2, s3().lo]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={s3().y(v)} y2={s3().y(v)} /><text class="ax" x={W - P + 4} y={s3().y(v) + 3}>{signed(v).replace("±", "")}</text></>}</For>
        <path class="l-line" d={line(scale().map((q, i) => [x()(rows()[i].date), s3().y(q.log)] as Pt))} /><path class="w-line" d={line(scale().map((q, i) => q.scale === null ? undefined : [x()(rows()[i].date), s3().y(q.scale)] as Pt))} />
        <Axis lo={fmtD(from())} hi="Today" y={138} />
      </svg></section></Show>
  </Show>;
}

// ---- Macros: calories from each macro per day against the budget, and the averages against their targets.
export function MacrosView() {
  const q = screen(TRENDS.macros(), "days", "weeks"), rows = () => q.line("days"), avg = () => q.data.averages, onTarget = () => q.data.onTarget, from = () => rows()[0].date;
  const H = 170, x = createMemo(() => dateScale(from(), today(), 0, W - P));
  const hi = createMemo(() => nice(0, Math.max(1000, ...rows().flatMap(d => [d.total.kcal, d.target?.kcal ?? 0])), 500).hi), y = createMemo(() => linear(0, hi(), H - 18, 8));
  const [by, setBy] = createSignal<"day" | "week">("day");
  const bars = createMemo(() => {
    if (by() === "day") { const w = Math.max(1, (W - P) / rows().length * 0.62); return rows().filter(d => d.any).map(d => ({ p: d.total.p, c: d.total.c, f: d.total.f, x: x()(d.date) - w / 2, w, logged: d.logged })); }
    const weeks = q.line("weeks"), step = (W - P) / weeks.length;
    return weeks.map((w, i) => ({ ...w, x: (i + 0.18) * step, w: step * 0.64, logged: true }));
  });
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
        <path class="e-budget" d={steps(rows().filter(d => d.target).map(d => [x()(d.date), y()(d.target!.kcal)] as Pt))} />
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
  const q = screen(TRENDS.training(), "strength", "target", "patterns", "lifts"), d = () => q.data, weeks = () => q.line("strength"), now = () => weeks().at(-1), stage = () => d().stage, from = () => d().from, regions = () => d().parts;
  const H = 170, x = createMemo(() => dateScale(from(), today(), 0, W - P));
  const s = createMemo(() => { const vs = weeks().flatMap(w => [w.lo, w.hi]); const n = nice(Math.min(97, ...vs), Math.max(103, ...vs), 2); return { ...n, y: linear(n.lo, n.hi, H - 18, 8) }; });
  const xw = (wk: string) => x()(wk < from() ? from() : wk);
  const target = createMemo(() => { const t = q.line("target"); return t.length ? area(t.map(w => [xw(w.week), s().y(w.hi)] as Pt), t.map(w => [xw(w.week), s().y(w.lo)] as Pt)) : undefined; });
  return <Show when={stage().trained} fallback={<section class="tr-card" aria-label="No recent training"><span class="lbl">Sessions · 4 weeks</span><span class="tr-big">0</span>
    <button class="tr-none" onClick={() => q.act("begin", { what: "training" })}><span>{stage().strength ? "Strength index paused" : "No workouts yet"}</span><b>Start a workout</b></button></section>}>
    <section class="tr-card" aria-label="Strength index">
      <div class="tr-row"><span><span class="tr-lbl">Strength index</span><br /><span class="tr-big">{now() && stage().strength ? now()!.index.toFixed(1) : "—"}</span></span>
        <span class="tr-mono">{!stage().strength ? "after 2 weeks" : now() ? `±${(now()!.hi - now()!.index).toFixed(1)} · ${now()!.lifts} lifts this week` : ""}</span></div>
      <Show when={weeks().length > 1}>
        <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Strength index by week">
          <For each={[s().lo, 100, s().hi]}>{(v) => <><line class="g" x1={0} x2={W - P} y1={s().y(v)} y2={s().y(v)} /><text class="ax" x={W - P + 4} y={s().y(v) + 3}>{v}</text></>}</For>
          <Show when={target()}><path class="s-target" d={target()!} /></Show>
          <path class="s-band" d={area(weeks().map(w => [xw(w.week), s().y(w.hi)] as Pt), weeks().map(w => [xw(w.week), s().y(w.lo)] as Pt))} />
          <path class="s-line" d={line(weeks().map(w => [xw(w.week), s().y(w.index)] as Pt))} />
          <For each={weeks().filter(w => w.records)}>{(w) => <circle class="pr" cx={xw(w.week)} cy={s().y(w.index)} r={3} />}</For>
          <Axis lo={fmtD(from())} hi="Today" y={H - 2} />
        </svg>
      </Show>
    </section>
    <section class="tr-card" aria-label="Work per hard set">
      <div class="tr-row"><span><span class="tr-lbl">Work per hard set · 4 weeks</span><br /><span class="tr-mid">{d().work.headline ? fmtNum(Math.round(d().work.headline!)) : "—"}<span class="tr-mono"> kg × reps</span></span></span><span class="tr-mono">{d().change !== null ? `${signed(d().change! * 100)}% like for like` : ""}</span></div>
      <div class="tr-list"><For each={q.line("patterns")}>{(g) => <div class="tr-lift"><span>{g.name}</span><Show when={g.points.length > 1} fallback={<span />}><Spark values={g.points} /></Show><span class="tr-end mono">{g.now ? fmtNum(Math.round(g.now)) : "—"}<Show when={g.points.length > 1}><small>{signed((g.points.at(-1)! / g.points[0] - 1) * 100)}%</small></Show></span></div>}</For></div>
    </section>
    <section class="tr-card" aria-label="Consistency, last 4 weeks"><span class="tr-lbl">Consistency · 4 weeks</span>
      <div class="tr-grid"><div><span class="tr-mid">{d().sessionsPerWeek.toFixed(1)}<span class="tr-mono">{d().sessionsPlanned ? ` / ${d().sessionsPlanned} planned` : ""}</span></span><br /><span class="lbl">Sessions/wk</span></div>
        <div><span class="tr-mid">{Math.round(regions().reduce((n, x) => n + x.setsPerWeek, 0))}</span><br /><span class="lbl">Hard sets/wk</span></div></div></section>
    <section class="tr-card" aria-label="Lifts"><span class="tr-lbl">Lifts · estimated 1RM</span>
      <div class="tr-list"><For each={q.line("lifts")} fallback={<span class="tr-mono">No lifts logged in the last 4 weeks.</span>}>{(l) => <button class="tr-lift" onClick={() => open({ name: "exercisePage", exercise: l.exercise })}>
        <span class="pn-two"><span>{l.move}</span><span class="tr-mono">{l.best}</span></span><Show when={l.points.length > 1} fallback={<span />}><Spark values={l.points} /></Show>
        <span class="tr-end mono">{l.points.length ? l.points.at(-1)!.toFixed(1) : "—"}<Show when={l.points.length > 1}><small>{signed(l.points.at(-1)! - l.points[0])} kg</small></Show><Show when={l.records}><small data-pr>{l.records} PR{l.records === 1 ? "" : "s"}</small></Show></span></button>}</For></div>
    </section>
    <Show when={regions().length}><section class="tr-card" aria-label="Sets a week by muscle"><span class="tr-lbl">Sets/wk by muscle · 4 weeks</span>
      <For each={regions()}>{(m) => <div class="tr-hbar"><span>{m.name}</span><i class="tr-prog"><b style={{ width: `${m.setsPerWeek / regions()[0].setsPerWeek * 100}%`, background: "var(--c-train)" }} /></i><span class="mono">{fmtNum(Math.round(m.setsPerWeek * 10) / 10)}</span></div>}</For></section></Show>
  </Show>;
}

// ---- Habits: the last 12 weeks as a grid for one habit, in its own colour, with its streaks and which days you miss.
export function HabitsView() {
  const q = screen(TRENDS.habits(), "days"), h = () => q.data.of, days = () => q.line("days");
  const LABEL = { food: "Logged", weight: "Weighed", training: "Trained" } as const, TONE = { food: "var(--c-energy)", weight: "var(--c-weight)", training: "var(--c-train)" } as const;
  return <>
    <section class="tr-card" aria-label="Habits, last 12 weeks" style={{ "--tone": TONE[h()] }}>
      <Seg class="jf-fill" label="Habit" value={h()} onChange={(of) => q.act("habit", { of })} options={[...HABITS]} />
      <div class="tr-cal" role="img" aria-label={`${LABEL[h()]} days, last 12 weeks`}><For each={fromMonday(days())}>{(d) => <i data-on={d && d[h()] ? "" : undefined} style={{ visibility: d ? "visible" : "hidden" }} />}</For></div>
      <div class="tr-row"><span class="tr-mono">{fmtD(days()[0].date)}</span><span class="tr-mono">Today</span></div>
      <div class="tr-grid"><For each={q.data.facts}>{(f) => <div><span class="lbl">{f.what}</span><br /><span class="tr-tile">{f.is}</span></div>}</For></div>
    </section>
    <section class="tr-card" aria-label="By day of the week"><span class="tr-lbl">By day of the week</span>
      <For each={q.data.byWeekday}>{(v, i) => <div class="tr-hbar"><span>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i()]}</span><i class="tr-prog"><b style={{ width: `${v * 100}%`, background: TONE[h()] }} /></i><span class="mono">{Math.round(v * 100)}%</span></div>}</For></section>
  </>;
}
