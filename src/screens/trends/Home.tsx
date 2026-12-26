import { TRENDS, type TREND_PARTS } from "../../core/trends";
import { screen } from "../../ui/screen";
import { For, Show, createMemo, createSignal, type JSX } from "solid-js";
import { ChevronRight } from "lucide-solid";
import { E, unit, today, open, toU } from "../../app/nav";
import { Seg } from "../../ui/kit";
import { parseKey, addDays } from "../../domain/calc";
import { NoGoal } from "../../sheets/GoalPages";
import { dateScale, kgMark, line, linear, signed, nice, ticks, type Pt } from "../../ui/charts";
import { PlanChart, type Lane } from "../../ui/PlanChart";

export type View = typeof TREND_PARTS[number];
export const RANGES = (["1M", "3M", "6M", "1Y"] as const).map(v => ({ v, label: v }));
export const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
const fmtK2 = (v: number) => `${(v / 1000).toFixed(2).replace(/\.?0+$/, "")}k`;
/** Where a weight line's stages began: the goal's start, and the first day drawn. */
export const weightStarts = (days: { date: string; trend: number | null }[], since: string, plan: { from: string; startKg: number | null } | null) => { const a = days.find(q => q.date >= since && q.trend !== null); return [plan?.startKg != null ? { date: plan.from, v: plan.startKg } : undefined, a && { date: a.date, v: a.trend! }]; };
const kgBand = (o: { lo: number; hi: number }) => `${o.lo.toFixed(1)}–${o.hi.toFixed(1)} kg`;
const TONE = { weight: "var(--c-weight)", food: "var(--c-energy)", training: "var(--c-train)" } as const;
/** A year of days sits in the grid from its own weekday. */
export const fromMonday = <T extends { date: string }>(d: T[]): (T | undefined)[] => [...Array((parseKey(d[0].date).getDay() + 6) % 7).fill(undefined), ...d];

export const openHome = () => screen(TRENDS.home(), "days", "eatenAverage", "strength", "strengthPlan", "path", "projection", "week", "balance", "habitDays");
type S = { s: ReturnType<typeof openHome>; go: (v: View) => void };

/** Weight, eating and strength as lanes of one timeline: as they stand, or as they were on a day. */
export function heroLanes(s: ReturnType<typeof openHome>, day?: string): Lane[] {
  const d = () => s.data, r = () => s.line("days"), avg7 = () => s.line("eatenAverage"), weeks = () => s.line("strength"), lift = () => s.line("strengthPlan"), projection = () => s.line("projection"), end = () => projection()?.end;
  const from = () => d().since, ahead = () => d().until ?? undefined, arrives = () => d().arrives, week = (w: string) => w < from() ? from() : w;
  const i = day ? r().findIndex(q => q.date === day) : -1, on = i >= 0, at = on ? r()[i] : r().at(-1), avg = avg7()[on ? i : r().length - 1], q = d().standing, o = end(), g = s.line("path"), stage = d().stage, aims = d().aims;
  const idx = weeks().filter(w => !at || w.week <= at.date).at(-1)?.index, eaten = on ? at?.eaten ?? undefined : avg ?? undefined, gap = eaten !== undefined && at?.budget ? eaten - at.budget : undefined, budget = r().at(-1)?.budget, to = ahead();
  return [
    { name: "Weight", tone: "var(--c-weight)", h: 144, step: 0.5, span: 2, fmt: kgMark, value: at && at.trend !== null ? at.trend.toFixed(1) : "—", unit: "kg", aim: on ? "" : aims.weight,
      note: on ? at && at.kg !== null ? `weighed ${at.kg.toFixed(1)}` : "" : q ? q.state === "on" ? "on plan" : `${q.gap.toFixed(1)} ${q.state === "ahead" ? "ahead of" : "behind"} plan` : stage.weighIns < 7 ? `${stage.weighIns} of 7 weigh-ins` : "", warn: !on && q?.state === "behind",
      you: r().map(x => x.trend === null ? undefined : { date: x.date, v: x.trend }), dots: r().flatMap(x => x.kg === null ? [] : [{ date: x.date, v: x.kg }]),
      starts: weightStarts(r(), from(), d().plan), plan: g?.pts.map(x => ({ date: x.date, v: x.kg })), ahead: o && projection()!.pts.map((x, k) => ({ date: k ? x.date : today(), v: x.kg })),
      range: o && [{ date: today(), lo: projection()!.pts[0].kg, hi: projection()!.pts[0].kg }, { date: o.date, lo: o.lo, hi: o.hi }], goal: g && arrives() ? { date: arrives()!, v: g.target, label: String(g.target) } : undefined },
    { name: "Eaten", tone: "var(--c-energy)", h: 84, step: 250, span: 1200, fmt: v => fmtK2(toU(v)), value: eaten !== undefined ? E(eaten) : on ? "—" : E(d().eatenToday), unit: unit(), aim: at?.budget ? `Budget ${E(at.budget)}` : "", note: `${on ? "" : avg == null ? "today()" : "7-day avg"}${gap !== undefined ? ` ${signed(toU(gap), 0)}` : ""}`.trim(),
      you: r().map((x, k) => { const v = avg7()[k]; return v == null ? undefined : { date: x.date, v }; }), dots: r().flatMap(x => x.logged && x.eaten !== null ? [{ date: x.date, v: x.eaten }] : []),
      plan: [...r().flatMap(x => x.budget === null ? [] : [{ date: x.date, v: x.budget }]), ...(budget && to ? [{ date: to, v: budget }] : [])], goal: budget && arrives() ? { date: arrives()!, v: budget, label: fmtK2(toU(budget)) } : undefined },
    { name: "Strength", tone: "var(--c-train)", h: 84, step: 2, span: 8, fmt: String, value: idx !== undefined && stage.strength ? idx.toFixed(1) : "—", aim: on ? "" : aims.strength, note: on ? at?.trained ? "trained" : "" : stage.strength ? stage.trained ? aims.strengthIs : "paused" : `week ${Math.min(1, stage.trainedWeeks)} of 2`,
      you: stage.strength ? weeks().map(w => ({ date: week(w.week), v: w.index })) : [], plan: lift().map(x => ({ date: x.date, v: x.mid })), range: lift(), goal: lift().length && arrives() ? { date: arrives()!, v: lift().at(-1)!.mid, label: lift().at(-1)!.mid.toFixed(0) } : undefined },
  ];
}

// The timeline: weight, what you eat and strength, each under its own figures, on one run of days that carries on to the
// goal. The same chart plans a goal. Drag to read a day.
function Hero(p: S & { range: () => JSX.Element }) {
  const W = 340, P = 30, H = 298, TOP = 16, FOOT = 280, d = () => p.s.data, r = () => p.s.line("days"), avg7 = () => p.s.line("eatenAverage"), weeks = () => p.s.line("strength");
  const from = () => d().since, ahead = () => d().until ?? undefined, projection = () => p.s.line("projection"), end = () => projection()?.end, week = (w: string) => w < from() ? from() : w;
  const [day, setDay] = createSignal<string>(), [mode, setMode] = createSignal<"lanes" | "scale">("lanes");
  const lanes = createMemo(() => heroLanes(p.s, day()));
  // One scale: each line as its % change since the start of the range.
  const scale = createMemo(() => dateScale(from(), today(), 0, W - P));
  const share = createMemo(() => {
    const pct = (v: (number | null)[]) => { const base = v.find(n => n !== null); return v.map(n => n === null || !base ? undefined : (n / base - 1) * 100); };
    const kg = pct(r().map(x => x.trend)), eat = pct(avg7()), at = pct(weeks().map(w => w.index)), all = [...kg, ...eat, ...at].filter((n): n is number => n !== undefined), x = scale(), on = (date: string) => date >= from();
    const marks = ticks(Math.min(0, ...all), Math.max(0, ...all), 0.5, 8), y = linear(marks[0], marks.at(-1)!, FOOT, TOP);
    const daily = (v: (number | undefined)[]) => line(v.map((q, i) => q === undefined || !on(r()[i].date) ? undefined : [x(r()[i].date), y(q)] as Pt));
    return { marks, y, kg: daily(kg), eat: daily(eat), s: line(weeks().map((w, i) => at[i] === undefined ? undefined : [x(week(w.week)), y(at[i]!)] as Pt)) };
  });
  return <section class="tr-card" aria-label="Weight, goal, intake and training over time">
    <div class="tr-row"><span class="lbl">{day() ? fmtD(day()!) : "Timeline"}</span><Seg label="Scale" value={mode()} onChange={setMode} options={[{ v: "lanes", label: "Stacked" }, { v: "scale", label: "One scale" }]} /></div>
    <Show when={mode() === "lanes"} fallback={<><svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weight, intake and strength as their change since the start">
        <For each={share().marks}>{(v) => <><line class={v ? "g" : "plan"} x1={0} x2={W - P} y1={share().y(v)} y2={share().y(v)} /><text class="ax" x={W - P + 4} y={share().y(v) + 3}>{v > 0 ? "+" : v < 0 ? "−" : ""}{Math.abs(v)}%</text></>}</For>
        <text class="ax" x={0} y={H - 2}>{fmtD(from())}</text><text class="ax" x={W - P} y={H - 2} text-anchor="end">Today</text><path class="l-line" d={share().eat} /><path class="s-line" d={share().s} /><path class="w-line" d={share().kg} /></svg><div class="tr-key"><span><i data-line style={{ background: "var(--c-weight)" }} />Weight</span><span><i data-line style={{ background: "var(--c-energy)" }} />Eaten</span><span><i data-line style={{ background: "var(--c-train)" }} />Strength</span></div></>}>
      <PlanChart from={from()} today={today()} to={ahead()} lanes={lanes()} cursor={day()} onPick={setDay} label="Weight with goal, daily intake with budget, and strength, stacked on one timeline" />
      <Show when={p.s.line("path")}><div class="tr-key"><span><i data-dash style={{ color: "var(--c-plan)" }} />Plan</span><Show when={end()}>{(o) => <><span><i data-dash style={{ color: "var(--c-weight)" }} />At this pace</span><span><i data-band />{kgBand(o())}</span></>}</Show></div></Show></Show>
    {p.range()}
    <div class="tr-go"><For each={[["weight", "Weight & goal"], ["energy", "Energy"], ["training", "Training"]] as const}>{([v, l]) => <button aria-label={`Open ${l}`} onClick={() => p.go(v)}>{l}<ChevronRight /></button>}</For></div>
  </section>;
}

// ---- Home (V2 board): the month's change, today's energy, the timeline, then a card per question.
const planWord = (s: { state: "on" | "ahead" | "behind"; gap: number }) => s.state === "on" ? "▲ on plan" : s.state === "ahead" ? `▲ ${s.gap.toFixed(1)} kg ahead of plan` : `▼ ${s.gap.toFixed(1)} kg behind plan`;
const PHASE = { gain: "Gain", lose: "Cut", maintain: "Maintain" } as const;
const Head = (p: { l: string; tone: string; go: () => void; name: string; children?: JSX.Element }) => <div class="tr-row tr-head"><button onClick={p.go} aria-label={p.name}><i style={{ background: p.tone }} /><span class="lbl">{p.l}</span><ChevronRight /></button>{p.children}</div>;

// In place of the timeline until it has two days to draw: what each line needs, and a tap to add to it.
const Starting = (p: S) => <section class="tr-card" aria-label="What your trends need"><span class="lbl">Timeline</span><div><For each={p.s.data.starting}>{(l) => <button class="tr-start" onClick={() => p.s.act("begin", { what: l.of })}>
    <span>{l.what}</span><span class="tr-mono">{Math.min(l.have, l.need)} of {l.need} {l.unit}</span><i class="tr-prog"><b style={{ width: `${Math.min(1, l.have / l.need) * 100}%`, background: TONE[l.of] }} /></i></button>}</For></div></section>;

export function Home(p: { go: (v: View) => void; range: () => JSX.Element }) {
  const s = openHome(), d = () => s.data, stage = () => d().stage, goal = () => d().plan;
  const weighIn = () => open({ name: "weigh" }), week = () => d().changeKg.week, year = () => d().changeKg.year, between = () => d().betweenBudget;
  // A month's change once there is one; before that, what you weigh.
  const change = () => { const m = d().changeKg.month, kg = s.line("days").filter(q => q.trend !== null).at(-1)?.trend; return !m || kg == null || stage().early ? { l: "Weight", v: kg == null ? undefined : `${kg.toFixed(1)} kg` } : { l: stage().days < 30 ? "Weight since start" : "Weight · 1 month", v: `${signed(m.kg)} kg`, was: `${(kg - m.kg).toFixed(1)} → ${kg.toFixed(1)}` }; };
  return <>
    <Show when={d().noGoalDays !== null}><NoGoal days={d().noGoalDays!} /></Show>
    <div class="tr-top">
      <span><span class="lbl">{change().l}</span><Show when={change().v} fallback={<button class="tr-big" onClick={weighIn}>Weigh in</button>}><b class="tr-big">{change().v}</b></Show><Show when={change().was}><span class="tr-mono">{change().was}</span></Show></span>
      <span><Show when={d().standing} fallback={<Show when={goal()} fallback={<Show when={!d().betweenGoals}><button class="tr-pill mono" onClick={() => open({ name: "goals" })}>Set goal</button></Show>}>{(c) =>
          <span class="tr-pill mono">{c().targetKg !== null ? `${c().targetKg} kg by ${fmtD(c().targetDate!)}` : `${PHASE[c().phase]}${c().until ? ` to ${fmtD(c().until!)}` : ""}`}</span>}</Show>}>{(q) =>
          <span class="tr-pill mono" data-tone={q().state === "behind" ? "warn" : "good"}>{planWord(q())}</span>}</Show>
        <span class="tr-mono">{stage().weighIns < 7 ? `${stage().weighIns} of 7 weigh-ins` : [week()?.full && `1 wk ${signed(week()!.kg)}`, year()?.full && `1 yr ${signed(year()!.kg)}`].filter(Boolean).join(" · ")}</span></span>
    </div>
    <div class="tr-strip">
      <span><span class="lbl">Burn est.</span><b class="mono">{E(d().burn)}</b><Show when={stage().learning}><small>{d().burnMeasured ? "learning" : "from your profile"}</small></Show></span>
      <Show when={goal() || between() !== null} fallback={<span><span class="lbl">{d().averages ? "Eaten, 7-day" : "Eaten today"}</span><b class="mono">{E(d().averages?.eaten.kcal ?? d().eatenToday)}</b></span>}>
        <span><span class="lbl">Budget</span><b class="mono">{E(d().budget ?? goal()?.kcal ?? between()!)}</b><Show when={!goal() && Math.abs(d().burn - (d().budget ?? between()!)) >= 25}><small>→ {E(d().burn)}</small></Show></span></Show>
      <Show when={goal() ? d().gap : d().offBurn} fallback={<span><span class="lbl">Left today</span><b class="mono">{E((goal() ? d().budget ?? goal()!.kcal : d().burn) - d().eatenToday)}</b></span>}>{(g) =>
        <span><span class="lbl">{Math.abs(g()) < 25 ? "Balance" : g() < 0 ? "Deficit" : "Surplus"}</span><b class="mono" style={{ color: "var(--c-energy)" }}>{signed(toU(g()), 0)}</b></span>}</Show>
    </div>
    <Show when={stage().weighIns > 1 || stage().fed > 1} fallback={<Starting s={s} go={p.go} />}><Hero s={s} go={p.go} range={p.range} /></Show>
    <WeightCard s={s} go={p.go} />
    <EnergyCard s={s} go={p.go} />
    <TrainingCard s={s} go={p.go} />
    <HabitsCard s={s} go={p.go} />
  </>;
}

function WeightCard(p: S) {
  const d = () => p.s.data, stage = () => d().stage, goal = () => d().plan, kg = () => p.s.line("days").at(-1)?.trend ?? undefined, weeks = () => d().changeKg.fourWeeks, projection = () => p.s.line("projection"), setGoal = () => open({ name: "goals" });
  return <section class="tr-card" aria-label="Weight and goal summary">
    <Head l="Weight & goal" tone="var(--c-weight)" go={() => p.go("weight")} name="Weight and goal" />
    <Show when={kg() !== undefined} fallback={<button class="tr-none" onClick={() => open({ name: "weigh" })}><span>No weigh-ins yet</span><b>Weigh in</b></button>}><div class="tr-row"><span><span class="tr-big">{kg()!.toFixed(1)}<span class="tr-mono"> kg{stage().weighIns < 7 ? "" : " trend"}</span></span><br /><span class="tr-mono">{weeks() && !stage().early ? `${signed(weeks()!.kg / 4, 2)} kg/wk · 4 weeks` : stage().weighIns < 7 ? `${stage().weighIns} of 7 weigh-ins` : ""}</span></span>
      <Show when={projection()?.end}>{(o) => <span class="tr-end tr-by"><small>{fmtD(o().date)}</small><b class="mono">{o().kg.toFixed(1)} kg</b><small>{kgBand(o())}</small></span>}</Show></div></Show>
    <Show when={d().toGoal} fallback={<Show when={goal()} fallback={<button class="tr-none" onClick={setGoal}><span>No weight goal</span><b>Set goal</b></button>}>{(c) => <button class="tr-none" onClick={setGoal}><span>{PHASE[c().phase]}{c().until ? ` until ${fmtD(c().until!)}` : ""}</span><b class="mono">{E(c().kcal)} {unit()}</b></button>}</Show>}>{(b) => <>
      <div class="tr-goalbar"><i><b style={{ width: `${b().fill}%` }} /></i><Show when={b().plan !== undefined}><em style={{ left: `${b().plan}%` }} /></Show></div>
      <div class="tr-row"><span class="tr-mono">{b().start.toFixed(1)} start</span><Show when={d().standing}>{(q) => <span class="tr-mono" data-tone={q().state === "behind" ? "warn" : "good"}>{planWord(q())}</span>}</Show><span class="tr-mono">{b().target} goal</span></div>
      <Show when={d().standing}>{(q) => <button class="tr-facts" onClick={setGoal} aria-label="Edit goal">
        <span><span class="tr-lbl">Remaining</span><b>{q().left.toFixed(1)} kg</b></span><span><span class="tr-lbl">Goal date</span><b>{fmtD(p.s.line("path")!.end)}</b></span><span><span class="tr-lbl">At this pace</span><b>{projection()?.reach ? fmtD(projection()!.reach!) : "—"}</b></span></button>}</Show></>}</Show>
  </section>;
}

function EnergyCard(p: S) {
  const M = [["p", "Protein", "var(--c-p)"], ["c", "Carbs", "var(--c-c)"], ["f", "Fat", "var(--c-f)"]] as const;
  const d = () => p.s.data, avg = () => d().averages, now = () => d().today, goal = () => d().energyGoal, weeks = () => d().changeKg.fourWeeks, [mode, setMode] = createSignal<"eaten" | "left">("eaten");
  const kcal = () => mode() === "eaten" ? avg()?.eaten.kcal ?? now().total.kcal : d().budget !== null ? d().budget! - (p.s.line("days").at(-1)?.eaten ?? 0) : undefined;
  const grams = (k: "p" | "c" | "f") => mode() === "eaten" ? avg()?.eaten[k] ?? now().total[k] : now().target ? now().target![k] - now().total[k] : undefined;
  const month = createMemo(() => { const b = p.s.line("balance"); if (!b) return undefined; const v = b.days.filter(n => n !== null);
    const n = nice(Math.min(0, ...v), Math.max(0, ...v), 250); return { d: b.days, lo: n.lo, hi: n.hi, avg: b.avg, kgPerWeek: b.kgPerWeek, y: linear(n.lo, n.hi, 92, 8), step: 300 / b.days.length }; });
  return <section class="tr-card" aria-label="Energy summary">
    <Head l="Energy" tone="var(--c-energy)" go={() => p.go("energy")} name="Energy"><Show when={d().budget !== null}><Seg label="Show" value={mode()} onChange={setMode} options={[{ v: "eaten", label: "Eaten" }, { v: "left", label: "Left" }]} /></Show></Head>
    <span><span class="tr-lbl">{mode() === "left" ? "Left today" : avg() ? "7-day average" : "Today"}</span><br /><span class="tr-big">{kcal() !== undefined ? E(kcal()!) : "—"}</span> <span class="tr-mono">{mode() === "eaten" && goal() ? `/ ${E(goal()!.kcal)} ` : ""}{unit()}{mode() === "eaten" && avg() ? "/day" : ""}</span></span>
    <button class="tr-mac" onClick={() => p.go("macros")} aria-label="Macros"><For each={M}>{([k, l, c]) => <span><i style={{ background: c }}>{l[0]}</i><span>{grams(k) !== undefined ? Math.round(grams(k)!) : "—"} g<Show when={mode() === "eaten" && goal()?.[k]}><small class="mono"> of {Math.round(goal()![k])}</small></Show></span></span>}</For></button>
    <Show when={now().target}><div class="tr-week" role="img" aria-label="The last 7 days against target: energy, protein, carbs and fat"><For each={p.s.line("week")}>{(q) => <span><span class="tr-day4" data-off={q.logged ? undefined : ""}>
      <For each={[["kcal", "var(--c-energy)"], ...M.map(([k, , c]) => [k, c])] as ["kcal" | "p" | "c" | "f", string][]}>{([k, c]) => <i><b style={{ height: `${q.target?.[k] ? Math.min(100, q.total[k] / q.target[k] * 80) : 0}%`, background: c }} /></i>}</For></span>
      <span class="mono">{parseKey(q.date).toLocaleDateString("en-AU", { weekday: "narrow" })}<br /><b>{parseKey(q.date).getDate()}</b></span></span>}</For></div>
      <div class="tr-key"><span><i data-bar style={{ background: "var(--c-energy)" }} />{unit()}</span><For each={M}>{([, l, c]) => <span><i data-bar style={{ background: c }} />{l}</span>}</For><span><i data-line style={{ background: "var(--fg-faint)" }} />Target</span></div></Show>
    <Show when={month()}>{(m) => <><div class="tr-row tr-sub"><span class="lbl">Balance vs burn · 30 days</span><button class="tr-more" onClick={() => p.go("macros")}>Macros <ChevronRight /></button></div>
      <span><span class="tr-mono">30-day avg</span><br /><span class="tr-big">{signed(toU(m().avg), 0)}</span> <span class="tr-mono">{unit()}/day vs burn</span></span>
      <svg class="tr-svg" viewBox="0 0 340 110" role="img" aria-label="Each day's intake minus burn"><For each={[...new Set([m().hi, 0, m().lo])]}>{(v) => <><line class="g" x1={0} x2={300} y1={m().y(v)} y2={m().y(v)} /><text class="ax" x={306} y={m().y(v) + 3}>{v ? signed(toU(v), 0) : "0"}</text></>}</For>
        <For each={m().d}>{(v, i) => <Show when={v !== null}><rect class="e-bar" x={(i() + 0.2) * m().step} width={m().step * 0.6} y={m().y(Math.max(0, v!))} height={Math.max(1, Math.abs(m().y(v!) - m().y(0)))} /></Show>}</For><line class="e-mean" x1={0} x2={300} y1={m().y(m().avg)} y2={m().y(m().avg)} /><Show when={[m().hi, 0, m().lo].every(v => Math.abs(m().y(v) - m().y(m().avg)) > 10)}><text class="ax" data-mean x={306} y={m().y(m().avg) + 3}>{signed(toU(m().avg), 0)}</text></Show><text class="ax" x={0} y={107}>{fmtD(addDays(today(), 1 - m().d.length))}</text><text class="ax" x={300} y={107} text-anchor="end">Today</text></svg>
      <span class="tr-names">Predicts {signed(m().kgPerWeek, 2)} kg/wk<Show when={weeks() && !d().stage.early}> · trend {signed(weeks()!.kg / 4, 2)} kg/wk</Show></span></>}</Show>
  </section>;
}

const SINCE: Record<string, string> = { Bodyweight: "var(--c-weight)" };
function TrainingCard(p: S) {
  const d = () => p.s.data, t = () => d().training, stage = () => d().stage, span = () => Math.max(8, ...t().since.map(q => Math.abs(q.pct)));
  return <section class="tr-card" aria-label="Training summary">
    <Head l="Training" tone="var(--c-train)" go={() => p.go("training")} name="Training" />
    <Show when={stage().trained} fallback={<><span class="tr-big">0<span class="tr-mono"> sessions in 4 weeks</span></span><button class="tr-none" onClick={() => p.s.act("begin", { what: "training" })}><span>{stage().strength ? "Strength index paused" : "No workouts yet"}</span><b>Start a workout</b></button></>}>
      <div class="tr-row"><Show when={stage().strength && t().index !== null} fallback={<span class="tr-big">{t().sessionsPerWeek.toFixed(1)}<span class="tr-mono"> sessions/wk</span></span>}><span class="tr-big">{t().index!.toFixed(1)}</span></Show>
        <Show when={t().is}>{(q) => <span class="tr-pill mono" data-tone={q().good ? "good" : "warn"}>{q().t}</span>}</Show></div>
      <Show when={stage().strength}><span class="tr-mono">strength index · {t().sessionsPerWeek.toFixed(1)} sessions/wk</span></Show>
      <Show when={t().since.length}><span class="lbl">Since {fmtD(d().plan!.from)}</span><For each={t().since}>{(q) => <div class="tr-div"><span>{q.what}</span><i><b style={{ background: SINCE[q.what] ?? "var(--c-train)", width: `${Math.abs(q.pct) / span() * 50}%`, left: q.pct < 0 ? `${50 - Math.abs(q.pct) / span() * 50}%` : "50%" }} /></i><span class="mono">{signed(q.pct)}%</span></div>}</For><div class="tr-div tr-mono" aria-hidden="true"><span /><span class="tr-row"><span>−{Math.round(span())}%</span><span>+{Math.round(span())}%</span></span><span /></div></Show>
      <Show when={t().records.length}><span class="lbl">PRs in 4 weeks</span><span class="tr-names">{t().records.slice(0, 6).join(", ")}{t().records.length > 6 ? ` +${t().records.length - 6}` : ""}</span></Show>
    </Show>
  </section>;
}

export const HABITS = [{ v: "food", label: "Food" }, { v: "weight", label: "Weight" }, { v: "training", label: "Training" }] as const;
function HabitsCard(p: S) {
  const h = () => p.s.data.habit, days = () => p.s.line("habitDays");
  return <section class="tr-card" aria-label="Habits summary" style={{ "--tone": TONE[h().of] }}>
    <Head l="Habits" tone="var(--tone)" go={() => p.go("habits")} name="Habits"><Seg label="Habit" value={h().of} onChange={(of) => p.s.act("habit", { of })} options={[...HABITS]} /></Head>
    <div class="tr-cal" role="img" aria-label="Last 12 weeks"><For each={fromMonday(days())}>{(q) => <i data-on={q && q[h().of] ? "" : undefined} style={{ visibility: q ? "visible" : "hidden" }} />}</For></div>
    <div class="tr-row"><span>{h().run}</span><span class="tr-mono">{h().count}/{days().length} days</span></div>
  </section>;
}
