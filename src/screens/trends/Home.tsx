import { For, Show, createMemo, createSignal, type JSX } from "solid-js";
import { ChevronRight } from "lucide-solid";
import { E, unit, today, open, toU } from "../../ctx";
import { Seg } from "../../ui/kit";
import { PRESETS, gramsFromSplit, parseKey, addDays, daysBetween, dateKey } from "../../domain/calc";
import { KCAL_PER_KG } from "../../domain/energy";
import { delta, macroAverages, perWeek, rolling, streak } from "../../domain/trends";
import { strengthLine } from "../../domain/periods";
import { workPerSet } from "../../domain/strength";
import { prsIn } from "../../domain/progress";
import { workouts } from "../../domain/workout";
import { state } from "../../store/store";
import { catalog, diary, energyOn, trendOn } from "../../store/derived";
import { lastGoal } from "../../store/goalPeriods";
import { GoalOver } from "../../sheets/GoalPages";
import { twoPart } from "../../workout/names";
import { begin } from "../../workout/start";
import { area, fmtK, line, linear, nice, signed, steps, type Pt } from "../../ui/charts";
import { RANGE_DAYS, range, setRange, type Range, current, expenditure, from, ahead, goalPath, habits, periods, projection, rows, stage, standing, strength, timeScale, weightTrend, type Row } from "./data";

export type View = "home" | "weight" | "energy" | "macros" | "training" | "habits";
const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });

// The hero timeline: weight on top (weigh-ins, trend, the goal's path and where today's pace lands), what you ate
// under it (each logged day as a bar, the budget step and the 7-day average), and strength at the bottom (the index
// against its target). Goal periods sit behind as bands. Drag to read a day.
const kgBand = (o: { lo: number; hi: number }) => `${o.lo.toFixed(1)}–${o.hi.toFixed(1)} kg`;
export function Hero(p: { go: (v: View) => void }) {
  const W = 340, P = 30, L1: Pt = [16, 114], L2: Pt = [134, 212], L3: Pt = [232, 280];
  // Without recent training the strength lane is gone, and the chart is that much shorter.
  const lifts = () => stage().strength && stage().trained, H = () => lifts() || mode() === "scale" ? 298 : 230;
  const [sel, setSel] = createSignal<number | undefined>();
  const r = rows;
  const to = () => today();
  const scale = createMemo(() => timeScale(W - P)), x = () => scale().x, now = () => scale().now;
  const wScale = createMemo(() => {
    const vs = r().flatMap(d => [d.kg, d.trend]).filter((v): v is number => v !== undefined);
    const g = goalPath()?.target; if (g !== undefined) vs.push(g);
    const o = projection()?.end; if (o) vs.push(o.lo, o.hi);
    const s = nice(Math.min(...vs), Math.max(...vs), 1, 0.2); return { ...s, y: linear(s.lo, s.hi, L1[1], L1[0]) };
  });
  const eScale = createMemo(() => { const hi = nice(0, Math.max(1000, ...r().flatMap(d => [d.eaten ?? 0, d.budget ?? 0])), 500).hi; return { hi, y: linear(0, hi, L2[1], L2[0]) }; });
  const sWeeks = createMemo(() => strength().filter(w => w.week >= addDays(from(), -6)));
  const sScale = createMemo(() => { const vs = sWeeks().flatMap(w => [w.lo, w.hi]); if (!vs.length) vs.push(97, 103); const s = nice(Math.min(...vs, 97), Math.max(...vs, 103), 2); return { ...s, y: linear(s.lo, s.hi, L3[1], L3[0]) }; });
  const avg7 = createMemo(() => rolling(r().map(d => d.logged ? d.eaten : undefined)));
  const bw = () => Math.max(1, now() / r().length * 0.62);
  const target = createMemo(() => { const p = current(); if (!p) return undefined;
    const months = (d: string) => Math.max(0, daysBetween(p.g.from, d)) / 30.44;
    const pts = sWeeks().filter(w => w.week >= p.g.from).map(w => ({ x: x()(w.week < from() ? from() : w.week), l: strengthLine(p.g.strength, p.phase, months(w.week)) })).filter(q => q.l);
    return pts.length ? area(pts.map(q => [q.x, sScale().y(q.l!.hi)]), pts.map(q => [q.x, sScale().y(q.l!.lo)])) : undefined; });
  let svg!: SVGSVGElement;
  const [mode, setMode] = createSignal<"lanes" | "scale">("lanes");
  const pick = (e: PointerEvent) => { const b = svg.getBoundingClientRect(), px = (e.clientX - b.left) / b.width * W; setSel(Math.max(0, Math.min(r().length - 1, Math.round(px / now() * (r().length - 1))))); };
  // The three figures over the chart: today's, or the day under your finger.
  const cells = () => {
    const i = sel(), d: Row | undefined = i === undefined ? r().at(-1) : r()[i], avg = avg7()[i ?? r().length - 1], day = i !== undefined;
    const idx = sWeeks().filter(w => !d || w.week <= d.date).at(-1)?.index, eaten = day ? d?.eaten : avg;
    const gap = eaten !== undefined && d?.budget ? eaten - d.budget : undefined;
    return [{ l: "Weight", c: "var(--c-weight)", v: d?.trend !== undefined ? `${d.trend.toFixed(1)} kg` : "—", s: day ? d?.kg !== undefined ? `weighed ${d.kg.toFixed(1)}` : "" : ((q) => q ? q.state === "on" ? "on plan" : `${q.gap.toFixed(1)} kg ${q.state === "ahead" ? "ahead of" : "behind"} plan` : stage().weighIns < 7 ? `${stage().weighIns} of 7 weigh-ins` : "trend")(standing()) },
      { l: day ? "Eaten" : "Intake", c: "var(--c-energy)", v: eaten !== undefined ? E(eaten) : day ? "—" : E(d?.total.kcal ?? 0), s: gap !== undefined ? `${day ? "" : "7-day avg · "}${signed(toU(gap), 0)} vs budget` : day ? "" : eaten === undefined ? "today" : "7-day average" },
      { l: "Strength", c: "var(--c-train)", v: idx !== undefined && stage().strength ? idx.toFixed(1) : "—", s: day ? d?.trained ? "trained" : "" : stage().strength ? stage().trained ? "index" : "paused" : `week ${Math.min(1, stage().trainedWeeks)} of 2` }];
  };
  // One scale: each line as its % change since the start of the range.
  const share = createMemo(() => {
    const pct = (v: (number | undefined)[]) => { const base = v.find(n => n !== undefined); return v.map(n => n === undefined || !base ? undefined : (n / base - 1) * 100); };
    const kg = pct(r().map(d => d.trend)), eat = pct(avg7()), at = sWeeks().map(w => w.index), s = pct(at), all = [...kg, ...eat, ...s].filter((n): n is number => n !== undefined);
    const n = nice(Math.min(0, ...all), Math.max(0, ...all), 5), y = linear(n.lo, n.hi, L3[1], L1[0]);
    const day = (v: (number | undefined)[]) => line(v.map((q, i) => q === undefined ? undefined : [x()(r()[i].date), y(q)] as Pt));
    return { ...n, y, kg: day(kg), eat: day(eat), s: line(sWeeks().map((w, i) => s[i] === undefined ? undefined : [x()(w.week < from() ? from() : w.week), y(s[i]!)] as Pt)) };
  });
  return <section class="tr-card" aria-label="Weight, goal, intake and training over time">
    <div class="tr-row"><span class="lbl">{sel() === undefined ? "Timeline" : fmtD(r()[sel()!].date)}</span><Seg label="Scale" value={mode()} onChange={setMode} options={[{ v: "lanes", label: "Stacked" }, { v: "scale", label: "One scale" }]} /></div>
    <div class="tr-cells"><For each={cells()}>{(c) => <span><span class="tr-key"><span><i data-line={c.c === "var(--c-energy)" ? undefined : ""} style={{ background: c.c }} />{c.l}</span></span><b>{c.v}</b><small class="mono">{c.s}</small></span>}</For></div>
    <svg ref={svg} class="tr-svg" viewBox={`0 0 ${W} ${H()}`} role="img" aria-label="Weight with goal, daily intake with budget, and strength, stacked on one timeline"
      onPointerDown={(e) => { svg.setPointerCapture(e.pointerId); pick(e); }} onPointerMove={(e) => { if (e.buttons || e.pointerType === "mouse") pick(e); }}
      onPointerUp={(e) => { if (e.pointerType !== "mouse") setSel(undefined); }} onPointerLeave={() => setSel(undefined)}>
      <For each={periods()}>{(p) => { const a = () => x()(p.start < from() ? from() : p.start), b = () => x()(p.stop), name = () => p.phase === "lose" ? "Cut" : p.phase === "gain" ? "Gain" : "Maintain";
        return <><rect class="goalband" x={a()} y={2} width={Math.max(0, b() - a())} height={H() - 14} /><Show when={b() - Math.max(a(), 78) > name().length * 7 + 6}><text class="lane" x={b() - 3} y={10} text-anchor="end">{name()}</text></Show></>; }}</For>
      <Show when={mode() === "lanes"} fallback={<>
        <For each={[share().hi, share().lo, 0]}>{(v) => <><line class={v ? "g" : "plan"} x1={0} x2={now()} y1={share().y(v)} y2={share().y(v)} /><text class="ax" x={W - P + 4} y={share().y(v) + 3}>{v > 0 ? "+" : v < 0 ? "−" : ""}{Math.abs(v)}%</text></>}</For>
        <path class="l-line" d={share().eat} /><path class="s-line" d={share().s} /><path class="w-line" d={share().kg} /></>}>
      <For each={[L1, L2, ...(lifts() ? [L3] : [])]}>{(l) => <><line class="g" x1={0} x2={W - P} y1={l[0]} y2={l[0]} /><line class="g" x1={0} x2={W - P} y1={l[1]} y2={l[1]} /></>}</For>
      <text class="lane" x={0} y={L1[0] - 4}>Weight · kg</text>
      <Show when={r().some(d => d.trend !== undefined)} fallback={<text class="ax" x={(W - P) / 2} y={(L1[0] + L1[1]) / 2 + 3} text-anchor="middle">No weigh-ins yet</text>}><text class="ax" x={W - P + 4} y={wScale().y(wScale().hi) + 3}>{wScale().hi}</text><text class="ax" x={W - P + 4} y={wScale().y(wScale().lo) + 3}>{wScale().lo}</text></Show>
      <Show when={goalPath()}>{(g) => <path class="plan" d={line(g().pts.filter(q => q.date >= from()).map(q => [x()(q.date), wScale().y(q.kg)] as Pt))} />}</Show>
      <Show when={ahead()}><line class="today" x1={now()} x2={now()} y1={2} y2={H() - 12} /></Show>
      <Show when={projection()?.end}>{(o) => <><path class="w-cone" d={area([[now(), wScale().y(projection()!.pts[0].kg)], [x()(o().date), wScale().y(o().hi)]], [[now(), wScale().y(projection()!.pts[0].kg)], [x()(o().date), wScale().y(o().lo)]])} />
        <path class="proj" d={line(projection()!.pts.map(q => [x()(q.date), wScale().y(q.kg)] as Pt))} /></>}</Show>
      <Show when={ahead() ? goalPath() : undefined}>{(g) => <><circle class="w-ring" cx={x()(ahead()!)} cy={wScale().y(g().target)} r={4} /><text class="lane" x={W - P} y={wScale().y(g().target) + (wScale().y(g().target) > L1[1] - 16 ? -9 : 14)} text-anchor="end">{g().target} · {fmtD(g().end)}</text></>}</Show>
      <For each={r().filter(d => d.kg !== undefined)}>{(d) => <circle class="w-dot" cx={x()(d.date)} cy={wScale().y(d.kg!)} r={1.8} />}</For>
      <Show when={weightTrend().length >= 7}><path class="w-line" d={line(r().map(d => d.trend === undefined ? undefined : [x()(d.date), wScale().y(d.trend)] as Pt))} /></Show>
      <text class="lane" x={0} y={L2[0] - 4}>Eaten · {unit()}/day</text>
      <Show when={r().some(d => d.eaten !== undefined)} fallback={<text class="ax" x={(W - P) / 2} y={(L2[0] + L2[1]) / 2 + 3} text-anchor="middle">No meals yet</text>}>
        <Show when={!r().at(-1)?.budget || eScale().y(r().at(-1)!.budget!) - L2[0] > 11}><text class="ax" x={W - P + 4} y={L2[0] + 3}>{fmtK(toU(eScale().hi))}</text></Show><text class="ax" x={W - P + 4} y={L2[1] + 3}>0</text></Show>
      <For each={r().filter(d => d.eaten !== undefined)}>{(d) => <rect class="e-bar" x={x()(d.date) - bw() / 2} y={eScale().y(d.eaten!)} width={bw()} height={Math.max(0, L2[1] - eScale().y(d.eaten!))} opacity={d.logged ? 1 : 0.45} />}</For>
      <Show when={r().at(-1)?.budget}><text class="ax" x={W - P + 4} y={eScale().y(r().at(-1)!.budget!) + 3}>budget</text></Show>
      <path class="e-budget" d={steps(r().filter(d => d.budget !== undefined).map(d => [x()(d.date), eScale().y(d.budget!)] as Pt))} />
      <Show when={stage().days >= 7}><path class="e-avg" d={line(r().map((d, i) => avg7()[i] === undefined ? undefined : [x()(d.date), eScale().y(avg7()[i]!)] as Pt))} /></Show>
      <Show when={lifts()}>
      <text class="lane" x={0} y={L3[0] - 4}>Strength index</text>
      <text class="ax" x={W - P + 4} y={L3[0] + 3}>{sScale().hi}</text><text class="ax" x={W - P + 4} y={L3[1] + 3}>{sScale().lo}</text>
      <Show when={target()}><path class="s-target" d={target()!} /></Show>
      <Show when={sWeeks().length > 1}><path class="s-line" d={line(sWeeks().map(w => [x()(w.week < from() ? from() : w.week), sScale().y(w.index)] as Pt))} /></Show>
      </Show>
      </Show>
      <Show when={mode() === "lanes" && sel() === undefined}>
        <Show when={weightTrend().length >= 7 && r().at(-1)?.trend}><circle class="t-end" style={{ fill: "var(--c-weight)" }} cx={now()} cy={wScale().y(r().at(-1)!.trend!)} r={4} /></Show>
        <Show when={stage().days >= 7 && avg7().at(-1) !== undefined}><circle class="t-end" style={{ fill: "var(--c-energy)" }} cx={now()} cy={eScale().y(avg7().at(-1)!)} r={4} /></Show>
        <Show when={lifts() && sWeeks().length > 1}><circle class="t-end" style={{ fill: "var(--c-train)" }} cx={x()(sWeeks().at(-1)!.week < from() ? from() : sWeeks().at(-1)!.week)} cy={sScale().y(sWeeks().at(-1)!.index)} r={4} /></Show></Show>
      <text class="ax" x={0} y={H() - 1}>{fmtD(from())}</text><text class="ax" x={now()} y={H() - 1} text-anchor={ahead() ? "middle" : "end"}>Today</text><Show when={ahead()}><text class="ax" x={W} y={H() - 1} text-anchor="end">{fmtD(ahead()!)}</text></Show>
      <Show when={sel() !== undefined}><line class="cursor" x1={x()(r()[sel()!].date)} x2={x()(r()[sel()!].date)} y1={4} y2={H() - 12} /></Show>
    </svg>
    <Show when={goalPath()}><div class="tr-key"><span><i data-dash style={{ color: "var(--c-plan)" }} />Plan</span><span><i data-dash style={{ color: "var(--c-weight)" }} />Projection</span><Show when={projection()?.end}>{(o) => <span><i data-band />{kgBand(o())} by {fmtD(o().date)}</span>}</Show></div></Show>
    <Seg class="jf-fill" label="Range" value={range()} onChange={(v) => setRange(v as Range)} options={(Object.keys(RANGE_DAYS) as Range[]).map(v => ({ v, label: v }))} />
    <div class="tr-go"><For each={[["weight", "Weight & goal"], ["energy", "Energy"], ["training", "Training"]] as const}>{([v, l]) => <button aria-label={`Open ${l}`} onClick={() => p.go(v)}>{l}<ChevronRight /></button>}</For></div>
  </section>;
}

// ---- Home (V2 board): the month's change, today's energy, the timeline, then a card per question.
const planWord = (s: NonNullable<ReturnType<typeof standing>>) => s.state === "on" ? "▲ on plan" : s.state === "ahead" ? `▲ ${s.gap.toFixed(1)} kg ahead of plan` : `▼ ${s.gap.toFixed(1)} kg behind plan`;
const Head = (p: { l: string; tone: string; go: () => void; name: string; children?: JSX.Element }) => <div class="tr-row tr-head"><button onClick={p.go} aria-label={p.name}><i style={{ background: p.tone }} /><span class="lbl">{p.l}</span><ChevronRight /></button>{p.children}</div>;

// In place of the timeline until it has two days to draw: what each line needs, and a tap to add to it.
function Starting() {
  const lines = () => [["Weight trend", stage().weighIns, 7, "weigh-ins", "var(--c-weight)", () => open({ name: "weigh" })], ["Burn estimate", stage().fed, 7, "days of meals", "var(--c-energy)", () => open({ name: "meal", at: Date.now() })],
    ["Strength index", stage().trainedWeeks, 2, "weeks of training", "var(--c-train)", () => begin()]] as const;
  return <section class="tr-card" aria-label="What your trends need"><span class="lbl">Timeline</span><div><For each={lines()}>{([l, n, of, what, tone, go]) => <button class="tr-start" onClick={go}>
    <span>{l}</span><span class="tr-mono">{Math.min(n, of)} of {of} {what}</span><i class="tr-prog"><b style={{ width: `${Math.min(1, n / of) * 100}%`, background: tone }} /></i></button>}</For></div></section>;
}

export function Home(p: { go: (v: View) => void }) {
  const burn = () => expenditure().on(today()), budget = () => rows().at(-1)?.budget, gap = () => budget() !== undefined && burn() ? budget()! - burn()!.kcal : undefined;
  const between = () => { const s = lastGoal(); return s ? diary().budget(s.g, s.to) : undefined; };
  // A month's change once there is one; before that, what you weigh.
  const change = () => { const d = delta(weightTrend(), today(), 30), kg = weightTrend().at(-1)?.trend; return !d || stage().early ? { l: "Weight", v: kg === undefined ? undefined : `${kg.toFixed(1)} kg` } : { l: stage().days < 30 ? "Weight since start" : "Weight · 1 month", v: `${signed(d.kg)} kg` }; };
  // Before a weigh-in the burn is your profile's; without a full day logged, eating is today's so far.
  const burnNow = () => burn()?.kcal ?? energyOn()(today()).kcal, fedToday = () => rows().at(-1)?.total.kcal ?? 0, off = () => avg() ? avg()!.eaten.kcal - burnNow() : undefined;
  const d7 = () => delta(weightTrend(), today(), 7), d365 = () => delta(weightTrend(), today(), 364);
  const week = createMemo(() => rows().slice(-7)), avg = createMemo(() => macroAverages(week().map(d => ({ total: d.total, target: d.target, logged: d.logged }))));
  return <>
    <GoalOver />
    <div class="tr-top">
      <span><span class="lbl">{change().l}</span><Show when={change().v} fallback={<button class="tr-big" onClick={() => open({ name: "weigh" })}>Weigh in</button>}><b class="tr-big">{change().v}</b></Show></span>
      <span><Show when={standing()} fallback={<Show when={current()} fallback={<Show when={!lastGoal()}><button class="tr-pill mono" onClick={() => open({ name: "goals" })}>Set goal</button></Show>}>{(c) =>
          <span class="tr-pill mono">{c().g.targetKg !== undefined ? `${c().g.targetKg} kg by ${fmtD(c().g.targetDate!)}` : `${c().phase === "gain" ? "Gain" : c().phase === "lose" ? "Cut" : "Maintain"}${c().g.until ? ` to ${fmtD(c().g.until!)}` : ""}`}</span>}</Show>}>{(s) =>
          <span class="tr-pill mono" data-tone={s().state === "behind" ? "warn" : "good"}>{planWord(s())}</span>}</Show>
        <span class="tr-mono">{stage().weighIns < 7 ? `${stage().weighIns} of 7 weigh-ins` : [d7()?.full && `1 wk ${signed(d7()!.kg)}`, d365()?.full && `1 yr ${signed(d365()!.kg)}`].filter(Boolean).join(" · ")}</span></span>
    </div>
    <div class="tr-strip">
      <span><span class="lbl">Burn est.</span><b class="mono">{E(burnNow())}</b><Show when={stage().learning}><small>{burn() ? "learning" : "from your profile"}</small></Show></span>
      <Show when={current() || between() !== undefined} fallback={<span><span class="lbl">{avg() ? "Eaten, 7-day" : "Eaten today"}</span><b class="mono">{E(avg()?.eaten.kcal ?? fedToday())}</b></span>}>
        <span><span class="lbl">Budget</span><b class="mono">{E(budget() ?? current()?.g.kcal ?? between()!)}</b><Show when={!current() && Math.abs(burnNow() - (budget() ?? between()!)) >= 25}><small>→ {E(burnNow())}</small></Show></span></Show>
      <Show when={current() ? gap() : off()} fallback={<span><span class="lbl">Left today</span><b class="mono">{E((current() ? budget() ?? current()!.g.kcal : burnNow()) - fedToday())}</b></span>}>{(g) =>
        <span><span class="lbl">{Math.abs(g()) < 25 ? "Balance" : g() < 0 ? "Deficit" : "Surplus"}</span><b class="mono" style={{ color: "var(--c-energy)" }}>{signed(toU(g()), 0)}</b></span>}</Show>
    </div>
    <Show when={stage().weighIns > 1 || stage().fed > 1} fallback={<Starting />}><Hero go={p.go} /></Show>
    <WeightCard go={() => p.go("weight")} />
    <EnergyCard go={p.go} avg={avg()} />
    <TrainingCard go={() => p.go("training")} />
    <HabitsCard go={() => p.go("habits")} />
  </>;
}

function WeightCard(p: { go: () => void }) {
  const kg = () => rows().at(-1)?.trend, month = () => delta(weightTrend(), today(), 28);
  const bar = () => { const c = current(), g = goalPath(); if (!c || !g || c.startKg === undefined || kg() === undefined || Math.abs(g.target - c.startKg) < 0.3) return undefined;
    const at = (v: number) => Math.max(0, Math.min(1, (v - c.startKg!) / (g.target - c.startKg!))) * 100, s = standing(), toward = Math.sign(g.target - c.startKg);
    return { start: c.startKg, target: g.target, fill: at(kg()!), plan: s ? at(kg()! - s.gap * toward * (s.state === "ahead" ? 1 : s.state === "behind" ? -1 : 0)) : undefined }; };
  return <section class="tr-card" aria-label="Weight and goal summary">
    <Head l="Weight & goal" tone="var(--c-weight)" go={p.go} name="Weight and goal" />
    <Show when={kg() !== undefined} fallback={<button class="tr-none" onClick={() => open({ name: "weigh" })}><span>No weigh-ins yet</span><b>Weigh in</b></button>}><div class="tr-row"><span><span class="tr-big">{kg()!.toFixed(1)}<span class="tr-mono"> kg{stage().weighIns < 7 ? "" : " trend"}</span></span><br /><span class="tr-mono">{month() && !stage().early ? `${signed(month()!.kg / 4, 2)} kg/wk · 4 weeks` : stage().weighIns < 7 ? `${stage().weighIns} of 7 weigh-ins` : ""}</span></span>
      <Show when={projection()?.end}>{(o) => <span class="tr-end tr-by"><small>{fmtD(o().date)}</small><b class="mono">{o().kg.toFixed(1)} kg</b><small>{kgBand(o())}</small></span>}</Show></div></Show>
    <Show when={bar()} fallback={<Show when={current()} fallback={<button class="tr-none" onClick={() => open({ name: "goals" })}><span>No weight goal</span><b>Set goal</b></button>}>{(c) => <button class="tr-none" onClick={() => open({ name: "goals" })}><span>{c().phase === "lose" ? "Cut" : c().phase === "gain" ? "Gain" : "Maintain"}{c().g.until ? ` until ${fmtD(c().g.until!)}` : ""}</span><b class="mono">{E(c().g.kcal)} {unit()}</b></button>}</Show>}>{(b) => <>
      <div class="tr-goalbar"><i><b style={{ width: `${b().fill}%` }} /></i><Show when={b().plan !== undefined}><em style={{ left: `${b().plan}%` }} /></Show></div>
      <div class="tr-row"><span class="tr-mono">{b().start.toFixed(1)} start</span><Show when={standing()}>{(s) => <span class="tr-mono" data-tone={s().state === "behind" ? "warn" : "good"}>{planWord(s())}</span>}</Show><span class="tr-mono">{b().target} goal</span></div>
      <Show when={standing()}>{(s) => <button class="tr-facts" onClick={() => open({ name: "goals" })} aria-label="Edit goal">
        <span><span class="tr-lbl">Remaining</span><b>{s().left.toFixed(1)} kg</b></span><span><span class="tr-lbl">Goal date</span><b>{fmtD(goalPath()!.end)}</b></span><span><span class="tr-lbl">At this pace</span><b>{projection()?.reach ? fmtD(projection()!.reach!) : "—"}</b></span></button>}</Show></>}</Show>
  </section>;
}

function EnergyCard(p: { go: (v: View) => void; avg: ReturnType<typeof macroAverages> }) {
  const [mode, setMode] = createSignal<"eaten" | "left">("eaten"), now = () => rows().at(-1);
  const M = [["p", "Protein", "var(--c-p)"], ["c", "Carbs", "var(--c-c)"], ["f", "Fat", "var(--c-f)"]] as const;
  // With no full day in the last week it's today so far, against your budget, or your burn without a goal.
  const aim = createMemo(() => { const t = now()?.target; if (t) return t; const k = energyOn()(today()).kcal; return { kcal: k, ...gramsFromSplit(k, PRESETS.Balanced) }; });
  const goal = () => p.avg ? p.avg.target.kcal ? p.avg.target : undefined : aim();
  const kcal = () => mode() === "eaten" ? p.avg?.eaten.kcal ?? now()?.total.kcal ?? 0 : now()?.budget !== undefined ? now()!.budget! - (now()!.eaten ?? 0) : undefined;
  const grams = (k: "p" | "c" | "f") => mode() === "eaten" ? p.avg?.eaten[k] ?? now()?.total[k] ?? 0 : now()?.target ? now()!.target![k] - now()!.total[k] : undefined;
  const month = createMemo(() => { const d = rows().slice(-30).map(q => q.logged && q.eaten !== undefined && q.burn !== undefined ? q.eaten - q.burn : undefined), v = d.filter((n): n is number => n !== undefined); if (!v.length) return undefined;
    const r = Math.ceil(Math.max(500, ...v.map(Math.abs)) / 500) * 500; return { d, r, avg: v.reduce((a, b) => a + b, 0) / v.length, y: linear(-r, r, 92, 6), step: 300 / d.length }; });
  const pace = () => delta(weightTrend(), today(), 28);
  return <section class="tr-card" aria-label="Energy summary">
    <Head l="Energy" tone="var(--c-energy)" go={() => p.go("energy")} name="Energy"><Show when={now()?.budget !== undefined}><Seg label="Show" value={mode()} onChange={setMode} options={[{ v: "eaten", label: "Eaten" }, { v: "left", label: "Left" }]} /></Show></Head>
    <span><span class="tr-lbl">{mode() === "left" ? "Left today" : p.avg ? "7-day average" : "Today"}</span><br /><span class="tr-big">{kcal() !== undefined ? E(kcal()!) : "—"}</span> <span class="tr-mono">{mode() === "eaten" && goal() ? `/ ${E(goal()!.kcal)} ` : ""}{unit()}{mode() === "eaten" && p.avg ? "/day" : ""}</span></span>
    <button class="tr-mac" onClick={() => p.go("macros")} aria-label="Macros"><For each={M}>{([k, l, c]) => <span><i style={{ background: c }}>{l[0]}</i><span>{grams(k) !== undefined ? Math.round(grams(k)!) : "—"} g<Show when={mode() === "eaten" && goal()?.[k]}><small class="mono"> of {Math.round(goal()![k])}</small></Show></span></span>}</For></button>
    <Show when={rows().at(-1)?.target}><div class="tr-week" role="img" aria-label="The last 7 days against target: energy, protein, carbs and fat"><For each={rows().slice(-7)}>{(d) => <span><span class="tr-day4" data-off={d.eaten === undefined ? "" : undefined}>
      <For each={[[d.eaten ?? 0, d.budget, "var(--c-energy)"], ...M.map(([k, , c]) => [d.total[k], d.target?.[k], c])] as [number, number | undefined, string][]}>{([v, t, c]) => <i><b style={{ height: `${t ? Math.min(100, v / t * 80) : 0}%`, background: c }} /></i>}</For></span>
      <span class="mono">{parseKey(d.date).toLocaleDateString("en-AU", { weekday: "narrow" })}<br /><b>{parseKey(d.date).getDate()}</b></span></span>}</For></div>
      <div class="tr-key"><span><i data-bar style={{ background: "var(--c-energy)" }} />{unit()}</span><For each={M}>{([, l, c]) => <span><i data-bar style={{ background: c }} />{l}</span>}</For><span><i data-line style={{ background: "var(--fg-faint)" }} />Target</span></div></Show>
    <Show when={month()}>{(m) => <><div class="tr-row tr-sub"><span class="lbl">Balance vs burn · 30 days</span><button class="tr-more" onClick={() => p.go("macros")}>Macros <ChevronRight /></button></div>
      <span><span class="tr-mono">30-day avg</span><br /><span class="tr-big">{signed(toU(m().avg), 0)}</span> <span class="tr-mono">{unit()}/day vs burn</span></span>
      <svg class="tr-svg" viewBox="0 0 340 110" role="img" aria-label="Each day's intake minus burn"><For each={[m().r, 0, -m().r]}>{(v) => <><line class="g" x1={0} x2={300} y1={m().y(v)} y2={m().y(v)} /><text class="ax" x={306} y={m().y(v) + 3}>{v ? signed(toU(v), 0) : "0"}</text></>}</For>
        <For each={m().d}>{(v, i) => <Show when={v !== undefined}><rect class="e-bar" x={(i() + 0.2) * m().step} width={m().step * 0.6} y={m().y(Math.max(0, v!))} height={Math.max(1, Math.abs(m().y(v!) - m().y(0)))} /></Show>}</For><line class="plan" x1={0} x2={300} y1={m().y(m().avg)} y2={m().y(m().avg)} /><text class="ax" x={0} y={107}>{fmtD(addDays(today(), 1 - m().d.length))}</text><text class="ax" x={300} y={107} text-anchor="end">Today</text></svg>
      <span class="tr-names">Predicts {signed(m().avg * 7 / KCAL_PER_KG, 2)} kg/wk<Show when={pace() && !stage().early}> · trend {signed(pace()!.kg / 4, 2)} kg/wk</Show></span></>}</Show>
  </section>;
}

function TrainingCard(p: { go: () => void }) {
  const now = () => strength().at(-1), c = () => current(), line = () => c() && now() ? strengthLine(c()!.g.strength, c()!.phase, Math.max(0, daysBetween(c()!.g.from, today())) / 30.44) : undefined;
  const state4 = () => { const l = line(); return !l || !now() ? undefined : now()!.index >= l.lo ? { good: true, t: c()!.phase === "lose" ? "Holding on the cut" : "On target" } : { good: false, t: "Below target" }; };
  // Since the goal began: each as a % change, drawn either side of nothing.
  const since = createMemo(() => { const g = c()?.g; if (!g || daysBetween(g.from, today()) < 14) return [];
    const a = trendOn()(g.from), b = trendOn()(today()), days = daysBetween(g.from, today()), w = (f: string, t: string) => workPerSet(state.events, f, t, trendOn(), catalog()).headline, w0 = days >= 42 ? w(g.from, addDays(g.from, 27)) : undefined, w1 = w(addDays(today(), -27), today());
    return [["Bodyweight", a && b ? (b / a - 1) * 100 : undefined, "var(--c-weight)"], ["Strength index", now() ? now()!.index - 100 : undefined, "var(--c-train)"], ["Work per set", w0 && w1 ? (w1 / w0 - 1) * 100 : undefined, "var(--c-train)"]].filter(q => q[1] !== undefined) as [string, number, string][]; });
  const span = () => Math.max(8, ...since().map(q => Math.abs(q[1])));
  const prs = createMemo(() => { const from = addDays(today(), -27), out = new Set<string>(); for (const w of workouts(state.events)) if (w.status === "completed" && dateKey(w.at) >= from) for (const x of prsIn(state.events, w)) out.add(twoPart(x.exercise).move); return [...out]; });
  const sessions = () => perWeek(habits(), "training", 4);
  return <section class="tr-card" aria-label="Training summary">
    <Head l="Training" tone="var(--c-train)" go={p.go} name="Training" />
    <Show when={stage().trained} fallback={<><span class="tr-big">0<span class="tr-mono"> sessions in 4 weeks</span></span><button class="tr-none" onClick={() => begin()}><span>{stage().strength ? "Strength index paused" : "No workouts yet"}</span><b>Start a workout</b></button></>}>
      <div class="tr-row"><Show when={stage().strength} fallback={<span class="tr-big">{sessions().toFixed(1)}<span class="tr-mono"> sessions/wk</span></span>}><span class="tr-big">{now()!.index.toFixed(1)}</span></Show>
        <Show when={state4()}>{(s) => <span class="tr-pill mono" data-tone={s().good ? "good" : "warn"}>{s().t}</span>}</Show></div>
      <Show when={stage().strength}><span class="tr-mono">strength index · {sessions().toFixed(1)} sessions/wk</span></Show>
      <Show when={since().length}><span class="lbl">Since {fmtD(c()!.g.from)}</span><For each={since()}>{([l, v, tone]) => <div class="tr-div"><span>{l}</span><i><b style={{ background: tone, width: `${Math.abs(v) / span() * 50}%`, left: v < 0 ? `${50 - Math.abs(v) / span() * 50}%` : "50%" }} /></i><span class="mono">{signed(v)}%</span></div>}</For><div class="tr-div tr-mono" aria-hidden="true"><span /><span class="tr-row"><span>−{Math.round(span())}%</span><span>+{Math.round(span())}%</span></span><span /></div></Show>
      <Show when={prs().length}><span class="lbl">PRs in 4 weeks</span><span class="tr-names">{prs().slice(0, 6).join(", ")}{prs().length > 6 ? ` +${prs().length - 6}` : ""}</span></Show>
    </Show>
  </section>;
}

function HabitsCard(p: { go: () => void }) {
  const [h, setH] = createSignal<"food" | "weight" | "training">("food"), TONE = { food: "var(--c-energy)", weight: "var(--c-weight)", training: "var(--c-train)" } as const;
  const pad = () => { const d = habits(), lead = (parseKey(d[0].date).getDay() + 6) % 7; return [...Array(lead).fill(undefined), ...d]; }, n = () => habits().filter(d => d[h()]).length;
  const run = () => { const k = h(); return k !== "training" && !n() ? "No streak yet" : k === "training" ? `${perWeek(habits(), k, 12).toFixed(1)} a week` : `${streak(habits(), k)}-day streak`; };
  return <section class="tr-card" aria-label="Habits summary" style={{ "--tone": TONE[h()] }}>
    <Head l="Habits" tone="var(--tone)" go={p.go} name="Habits"><Seg label="Habit" value={h()} onChange={setH} options={[{ v: "food", label: "Food" }, { v: "weight", label: "Weight" }, { v: "training", label: "Training" }]} /></Head>
    <div class="tr-cal" role="img" aria-label="Last 12 weeks"><For each={pad()}>{(d) => <i data-on={d && d[h()] ? "" : undefined} style={{ visibility: d ? "visible" : "hidden" }} />}</For></div>
    <div class="tr-row"><span>{run()}</span><span class="tr-mono">{n()}/{habits().length} days</span></div>
  </section>;
}
