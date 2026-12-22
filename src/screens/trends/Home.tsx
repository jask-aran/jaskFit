import { For, Show, createMemo, createSignal } from "solid-js";
import { ChevronRight } from "lucide-solid";
import { E, unit, today, open, toU } from "../../ctx";
import { parseKey, addDays, daysBetween } from "../../domain/calc";
import { delta, macroAverages, perWeek, rolling, streak } from "../../domain/trends";
import { GoalOver } from "../../sheets/GoalPages";
import { lastGoal } from "../../store/goalPeriods";
import { strengthLine } from "../../domain/periods";
import { area, fmtK, line, linear, nice, signed, steps, type Pt } from "../../ui/charts";
import { current, expenditure, from, ahead, goalPath, habits, periods, projection, rows, standing, strength, timeScale, weightTrend, type Row } from "./data";

export type View = "home" | "weight" | "energy" | "macros" | "training" | "habits";
const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });

// The hero timeline: weight on top (weigh-ins, trend, the goal's path and where today's pace lands), what you ate
// under it (each logged day as a bar, the budget step and the 7-day average), and strength at the bottom (the index
// against its target). Goal periods sit behind as bands. Drag to read a day.
export function Hero() {
  const W = 340, P = 30, L1: Pt = [14, 92], L2: Pt = [112, 172], L3: Pt = [192, 244], H = 262;
  const [sel, setSel] = createSignal<number | undefined>();
  const r = rows;
  const to = () => today();
  const scale = createMemo(() => timeScale(W - P)), x = () => scale().x, now = () => scale().now;
  const wScale = createMemo(() => {
    const vs = r().flatMap(d => [d.kg, d.trend]).filter((v): v is number => v !== undefined);
    const g = goalPath()?.target; if (g !== undefined) vs.push(g);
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
  const pick = (e: PointerEvent) => { const b = svg.getBoundingClientRect(), px = (e.clientX - b.left) / b.width * W; setSel(Math.max(0, Math.min(r().length - 1, Math.round(px / now() * (r().length - 1))))); };
  const head = () => {
    const i = sel(); const d: Row | undefined = i === undefined ? undefined : r()[i];
    if (!d) return { l: "Weight trend", kg: r().at(-1)?.trend, s: "" };
    return { l: fmtD(d.date), kg: d.trend, s: `${d.eaten !== undefined ? E(d.eaten) : "—"} eaten${d.budget ? ` of ${E(d.budget)}` : ""} ${unit()}${d.trained ? " · trained" : ""}` };
  };
  return <section class="tr-card" aria-label="Weight, goal, intake and training over time">
    <div class="tr-row"><span class="tr-lbl">{head().l}</span><Show when={goalPath()}>{(g) => <span class="tr-lbl">Goal · {fmtD(g().end)}</span>}</Show></div>
    <div class="tr-row"><span class="tr-big">{head().kg?.toFixed(1) ?? "—"}<span class="tr-mono"> kg</span></span>
      <Show when={goalPath()}>{(g) => <span class="tr-mid">{g().target}<span class="tr-mono"> kg</span></span>}</Show></div>
    <span class="tr-mono tr-status"><Show when={head().s} fallback={<Show when={standing()}>{(s) => <span class="tr-tone" data-tone={s().state === "behind" ? "warn" : "good"}>{s().state === "on" ? "On plan" : `${s().gap.toFixed(1)} kg ${s().state === "ahead" ? "ahead of" : "behind"} plan`}</span>}</Show>}>{head().s}</Show></span>
    <svg ref={svg} class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weight with goal, daily intake with budget, and strength, stacked on one timeline"
      onPointerDown={(e) => { svg.setPointerCapture(e.pointerId); pick(e); }} onPointerMove={(e) => { if (e.buttons || e.pointerType === "mouse") pick(e); }}
      onPointerUp={(e) => { if (e.pointerType !== "mouse") setSel(undefined); }} onPointerLeave={() => setSel(undefined)}>
      <For each={periods()}>{(p) => { const a = () => x()(p.start < from() ? from() : p.start), b = () => x()(p.stop), name = () => p.phase === "lose" ? "Cut" : p.phase === "gain" ? "Gain" : "Maintain";
        return <><rect class="goalband" x={a()} y={2} width={Math.max(0, b() - a())} height={H - 14} /><Show when={b() - Math.max(a(), 78) > name().length * 7 + 6}><text class="lane" x={b() - 3} y={10} text-anchor="end">{name()}</text></Show></>; }}</For>
      <text class="lane" x={0} y={L1[0] - 3}>Weight · kg</text>
      <text class="ax" x={W - P + 4} y={wScale().y(wScale().hi) + 3}>{wScale().hi}</text><text class="ax" x={W - P + 4} y={wScale().y(wScale().lo) + 3}>{wScale().lo}</text>
      <Show when={goalPath()}>{(g) => <path class="plan" d={line(g().pts.filter(q => q.date >= from()).map(q => [x()(q.date), wScale().y(q.kg)] as Pt))} />}</Show>
      <Show when={ahead()}><line class="today" x1={now()} x2={now()} y1={2} y2={H - 12} /></Show>
      <Show when={projection()?.reach}><path class="proj" d={line(projection()!.pts.map(q => [x()(q.date), wScale().y(q.kg)] as Pt))} /><circle class="w-dot" data-end cx={x()(projection()!.reach!)} cy={wScale().y(goalPath()!.target)} r={2.5} /></Show>
      <For each={r().filter(d => d.kg !== undefined)}>{(d) => <circle class="w-dot" cx={x()(d.date)} cy={wScale().y(d.kg!)} r={1.8} />}</For>
      <path class="w-line" d={line(r().map(d => d.trend === undefined ? undefined : [x()(d.date), wScale().y(d.trend)] as Pt))} />
      <text class="lane" x={0} y={L2[0] - 3}>Eaten · {unit()}</text>
      <text class="ax" x={W - P + 4} y={L2[0] + 3}>{fmtK(toU(eScale().hi))}</text><text class="ax" x={W - P + 4} y={L2[1] + 3}>0</text>
      <For each={r().filter(d => d.eaten !== undefined)}>{(d) => <rect class="e-bar" x={x()(d.date) - bw() / 2} y={eScale().y(d.eaten!)} width={bw()} height={Math.max(0, L2[1] - eScale().y(d.eaten!))} opacity={d.logged ? 1 : 0.45} />}</For>
      <path class="e-budget" d={steps(r().filter(d => d.budget !== undefined).map(d => [x()(d.date), eScale().y(d.budget!)] as Pt))} />
      <path class="e-avg" d={line(r().map((d, i) => avg7()[i] === undefined ? undefined : [x()(d.date), eScale().y(avg7()[i]!)] as Pt))} />
      <text class="lane" x={0} y={L3[0] - 3}>Strength index</text>
      <text class="ax" x={W - P + 4} y={L3[0] + 3}>{sScale().hi}</text><text class="ax" x={W - P + 4} y={L3[1] + 3}>{sScale().lo}</text>
      <Show when={target()}><path class="s-target" d={target()!} /></Show>
      <Show when={sWeeks().length > 1}><path class="s-line" d={line(sWeeks().map(w => [x()(w.week < from() ? from() : w.week), sScale().y(w.index)] as Pt))} /></Show>
      <text class="ax" x={0} y={H - 1}>{fmtD(from())}</text><text class="ax" x={now()} y={H - 1} text-anchor={ahead() ? "middle" : "end"}>Today</text><Show when={ahead()}><text class="ax" x={W} y={H - 1} text-anchor="end">{fmtD(ahead()!)}</text></Show>
      <Show when={sel() !== undefined}><line class="cursor" x1={x()(r()[sel()!].date)} x2={x()(r()[sel()!].date)} y1={4} y2={H - 12} /></Show>
    </svg>
    <Show when={standing()}>{(s) => <button class="tr-facts" onClick={() => open({ name: "goals" })} aria-label="Edit goal">
      <span><span class="tr-lbl">Remaining</span><b>{s().left.toFixed(1)} kg</b></span>
      <span><span class="tr-lbl">Goal date</span><b>{fmtD(goalPath()!.end)}</b></span>
      <span><span class="tr-lbl">At this pace</span><b>{projection()?.reach ? fmtD(projection()!.reach!) : "—"}</b></span>
    </button>}</Show>
  </section>;
}

export function Home(p: { go: (v: View) => void }) {
  const now = () => expenditure().on(today()), sNow = () => strength().at(-1);
  const d1 = () => delta(weightTrend(), today(), 30), d7 = () => delta(weightTrend(), today(), 7), d365 = () => delta(weightTrend(), today(), 364);
  const budget = () => rows().at(-1)?.budget;
  const gap = () => budget() !== undefined && now() ? budget()! - now()!.kcal : undefined;
  const target = () => { const c = current(); return c && sNow() ? strengthLine(c.g.strength, c.phase, Math.max(0, daysBetween(c.g.from, today())) / 30.44) : undefined; };
  const onTarget = () => target() && sNow() ? sNow()!.index >= target()!.lo : undefined;
  const macros = createMemo(() => macroAverages(rows().slice(-28).map(d => ({ total: d.total, target: d.target, logged: d.logged }))));
  const sessions = () => perWeek(habits(), "training", 4);
  return <>
    <GoalOver />
    <Hero />
    <div class="tr-grid">
      <button class="tr-card" onClick={() => p.go("weight")} aria-label="Weight and goal">
        <span class="tr-lbl">Weight · 1 month</span>
        <span class="tr-big">{d1() ? `${signed(d1()!.kg)}` : "—"}<span class="tr-mono"> kg</span></span>
        <span class="tr-mono">{d7() ? `1 wk ${signed(d7()!.kg)}` : ""}{d365()?.full ? ` · 1 yr ${signed(d365()!.kg)}` : ""}</span>
      </button>
      <button class="tr-card" onClick={() => p.go("energy")} aria-label="Energy">
        <span class="tr-lbl">Burn estimate</span>
        <span class="tr-big">{now() ? E(now()!.kcal) : "—"}<span class="tr-mono"> ±{now() ? E(now()!.hi - now()!.kcal) : "—"}</span></span>
        <span class="tr-mono">{budget() ? `Budget ${E(budget()!)}` : "No budget"}{gap() !== undefined && Math.abs(gap()!) >= 25 ? ` · ${gap()! < 0 ? "Deficit" : "Surplus"} ${E(Math.abs(gap()!))}` : ""}</span>
      </button>
      <button class="tr-card" onClick={() => p.go("training")} aria-label="Training">
        <span class="tr-lbl">Strength index</span>
        <span class="tr-big">{sNow() ? sNow()!.index.toFixed(1) : "—"}</span>
        <span class="tr-row"><span class="tr-mono">{sessions().toFixed(1)} sessions/wk</span>
          <Show when={onTarget() !== undefined}><span class="tr-chip" data-tone={onTarget() ? "good" : "warn"}>{onTarget() ? "On target" : "Below target"}</span></Show></span>
      </button>
      <button class="tr-card" onClick={() => p.go("macros")} aria-label="Macros">
        <span class="tr-lbl">Protein · 4 weeks</span>
        <span class="tr-big">{macros() ? Math.round(macros()!.eaten.p) : "—"}<span class="tr-mono"> g</span></span>
        <span class="tr-mono">{macros() ? macros()!.target.p ? `of ${Math.round(macros()!.target.p)} g · ${macros()!.proteinDays}/${macros()!.logged} days` : `${macros()!.logged} days logged` : "Nothing logged yet"}</span>
      </button>
    </div>
    <button class="tr-card" onClick={() => p.go("habits")} aria-label="Habits">
      <div class="tr-row"><span class="tr-lbl">Habits</span><ChevronRight size={16} /></div>
      <div class="tr-row"><span class="tr-mono">Logged {streak(habits(), "food")} days running</span><span class="tr-mono">Weighed {streak(habits(), "weight")} days running</span></div>
    </button>
    <Show when={current()} fallback={<Show when={!lastGoal()}><button class="tr-card" data-plan onClick={() => open({ name: "goals" })}><div class="tr-row"><span>Set goal</span><ChevronRight size={16} /></div></button></Show>}>
      {(c) => <Show when={c().g.targetKg === undefined}><button class="tr-card" onClick={() => open({ name: "goals" })} aria-label="Goal">
        <div class="tr-row"><span class="tr-lbl">Goal · {c().phase === "lose" ? "Cut" : c().phase === "gain" ? "Gain" : "Maintain"}</span><ChevronRight size={16} /></div>
        <span>{E(c().g.kcal)} {unit()} a day</span>
      </button></Show>}
    </Show>
  </>;
}
