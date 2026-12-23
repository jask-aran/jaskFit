import { heroModel, startingModel, homeModel, weightCardModel, energyCardModel, trainingCardModel, habitsCardModel, type View } from "../../app/models/trendsHome";
import { state } from "../../app/log";
import { For, Show, createMemo, createSignal, type JSX } from "solid-js";
import { ChevronRight } from "lucide-solid";
import { E, unit, today, open, toU } from "../../app/nav";
import { Seg } from "../../ui/kit";
import { parseKey, addDays } from "../../domain/calc";
import { KCAL_PER_KG } from "../../domain/energy";
import { delta, macroAverages } from "../../domain/trends";
import { lastGoal } from "../../app/goals";
import { GoalOver } from "../../sheets/GoalPages";
import { begin } from "../../app/start";
import { line, linear, nice, signed, type Pt } from "../../ui/charts";
import { PlanChart, type Lane } from "../../ui/PlanChart";
import { RANGE_DAYS, range, setRange, type Range, current, from, ahead, goalPath, habits, projection, rows, stage, standing, strength, weightTrend, type Row } from "../../app/trends";
const fmtK2 = (v: number) => `${(v / 1000).toFixed(2).replace(/0$/, "")}k`;
const fmtD = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });

// The timeline: weight, what you eat and strength, each under its own figures, on one run of days that carries on to the
// goal. The same chart plans a goal. Drag to read a day.
const kgBand = (o: { lo: number; hi: number }) => `${o.lo.toFixed(1)}–${o.hi.toFixed(1)} kg`;
export function Hero(p: { go: (v: View) => void }) {
  const { W, P, L1, L3, H, r, x, now, avg7, sWeeks, week, lift, liftNote, regime, liftAim } = heroModel();
  const [day, setDay] = createSignal<string>(), [mode, setMode] = createSignal<"lanes" | "scale">("lanes");
  const lanes = createMemo((): Lane[] => {
    const i = day() ? r().findIndex(d => d.date === day()) : -1, on = i >= 0, d: Row | undefined = on ? r()[i] : r().at(-1), avg = avg7()[on ? i : r().length - 1], q = standing(), o = projection()?.end, g = goalPath();
    const idx = sWeeks().filter(w => !d || w.week <= d.date).at(-1)?.index, eaten = on ? d?.eaten : avg, gap = eaten !== undefined && d?.budget ? eaten - d.budget : undefined, budget = r().at(-1)?.budget;
    return [
      { name: "Weight", tone: "var(--c-weight)", h: 112, step: 1, fmt: String, value: d?.trend !== undefined ? d.trend.toFixed(1) : "—", unit: "kg", aim: on ? "" : regime(),
        note: on ? d?.kg !== undefined ? `weighed ${d.kg.toFixed(1)}` : "" : q ? q.state === "on" ? "on plan" : `${q.gap.toFixed(1)} ${q.state === "ahead" ? "ahead of" : "behind"} plan` : stage().weighIns < 7 ? `${stage().weighIns} of 7 weigh-ins` : "", warn: !on && q?.state === "behind",
        you: r().map(d => d.trend === undefined ? undefined : { date: d.date, v: d.trend }), dots: r().flatMap(d => d.kg === undefined ? [] : [{ date: d.date, v: d.kg }]),
        plan: g?.pts.filter(q => q.date >= from()).map(q => ({ date: q.date, v: q.kg })), ahead: o && projection()!.pts.map((q, i) => ({ date: i ? q.date : today(), v: q.kg })),
        range: o && [{ date: today(), lo: projection()!.pts[0].kg, hi: projection()!.pts[0].kg }, { date: o.date, lo: o.lo, hi: o.hi }], goal: g && ahead() ? { date: ahead()!, v: g.target, label: String(g.target) } : undefined },
      { name: "Eaten", tone: "var(--c-energy)", h: 84, step: 250, span: 1200, fmt: v => fmtK2(toU(v)), value: eaten !== undefined ? E(eaten) : on ? "—" : E(d?.total.kcal ?? 0), unit: unit(), aim: d?.budget ? `Budget ${E(d.budget)}` : "", note: `${on ? "" : avg === undefined ? "today" : "7-day avg"}${gap !== undefined ? ` ${signed(toU(gap), 0)}` : ""}`.trim(),
        you: r().map((d, i) => avg7()[i] === undefined ? undefined : { date: d.date, v: avg7()[i]! }), dots: r().flatMap(d => d.logged && d.eaten !== undefined ? [{ date: d.date, v: d.eaten }] : []),
        plan: [...r().flatMap(d => d.budget === undefined ? [] : [{ date: d.date, v: d.budget }]), ...(budget && ahead() ? [{ date: ahead()!, v: budget }] : [])], goal: budget && ahead() ? { date: ahead()!, v: budget, label: fmtK2(toU(budget)) } : undefined },
      { name: "Strength", tone: "var(--c-train)", h: 84, step: 2, span: 8, fmt: String, value: idx !== undefined && stage().strength ? idx.toFixed(1) : "—", aim: on ? "" : liftAim(), note: on ? d?.trained ? "trained" : "" : stage().strength ? stage().trained ? liftNote() : "paused" : `week ${Math.min(1, stage().trainedWeeks)} of 2`,
        you: stage().strength ? sWeeks().map(w => ({ date: week(w.week), v: w.index })) : [], plan: lift().map(q => ({ date: q.date, v: q.mid })), range: lift(), goal: lift().length && ahead() ? { date: ahead()!, v: lift().at(-1)!.mid, label: lift().at(-1)!.mid.toFixed(0) } : undefined },
    ]; });
  // One scale: each line as its % change since the start of the range.
  const share = createMemo(() => {
    const pct = (v: (number | undefined)[]) => { const base = v.find(n => n !== undefined); return v.map(n => n === undefined || !base ? undefined : (n / base - 1) * 100); };
    const kg = pct(r().map(d => d.trend)), eat = pct(avg7()), at = sWeeks().map(w => w.index), s = pct(at), all = [...kg, ...eat, ...s].filter((n): n is number => n !== undefined);
    const n = nice(Math.min(0, ...all), Math.max(0, ...all), 5), y = linear(n.lo, n.hi, L3[1], L1[0]);
    const day = (v: (number | undefined)[]) => line(v.map((q, i) => q === undefined ? undefined : [x()(r()[i].date), y(q)] as Pt));
    return { ...n, y, kg: day(kg), eat: day(eat), s: line(sWeeks().map((w, i) => s[i] === undefined ? undefined : [x()(w.week < from() ? from() : w.week), y(s[i]!)] as Pt)) };
  });
  return <section class="tr-card" aria-label="Weight, goal, intake and training over time">
    <div class="tr-row"><span class="lbl">{day() ? fmtD(day()!) : "Timeline"}</span><Seg label="Scale" value={mode()} onChange={setMode} options={[{ v: "lanes", label: "Stacked" }, { v: "scale", label: "One scale" }]} /></div>
    <Show when={mode() === "lanes"} fallback={<><svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weight, intake and strength as their change since the start">
        <For each={[share().hi, share().lo, 0]}>{(v) => <><line class={v ? "g" : "plan"} x1={0} x2={now()} y1={share().y(v)} y2={share().y(v)} /><text class="ax" x={W - P + 4} y={share().y(v) + 3}>{v > 0 ? "+" : v < 0 ? "−" : ""}{Math.abs(v)}%</text></>}</For>
        <path class="l-line" d={share().eat} /><path class="s-line" d={share().s} /><path class="w-line" d={share().kg} /></svg><div class="tr-key"><span><i data-line style={{ background: "var(--c-weight)" }} />Weight</span><span><i data-line style={{ background: "var(--c-energy)" }} />Eaten</span><span><i data-line style={{ background: "var(--c-train)" }} />Strength</span></div></>}>
      <PlanChart from={from()} today={today()} to={ahead()} lanes={lanes()} cursor={day()} onPick={setDay} label="Weight with goal, daily intake with budget, and strength, stacked on one timeline" />
      <Show when={goalPath()}><div class="tr-key"><span><i data-dash style={{ color: "var(--c-plan)" }} />Plan</span><Show when={projection()?.end}>{(o) => <><span><i data-dash style={{ color: "var(--c-weight)" }} />At this pace</span><span><i data-band />{kgBand(o())}</span></>}</Show></div></Show></Show>
    <Seg class="jf-fill" label="Range" value={range()} onChange={(v) => setRange(v as Range)} options={(Object.keys(RANGE_DAYS) as Range[]).map(v => ({ v, label: v }))} />
    <div class="tr-go"><For each={[["weight", "Weight & goal"], ["energy", "Energy"], ["training", "Training"]] as const}>{([v, l]) => <button aria-label={`Open ${l}`} onClick={() => p.go(v)}>{l}<ChevronRight /></button>}</For></div>
  </section>;
}

// ---- Home (V2 board): the month's change, today's energy, the timeline, then a card per question.
const planWord = (s: NonNullable<ReturnType<typeof standing>>) => s.state === "on" ? "▲ on plan" : s.state === "ahead" ? `▲ ${s.gap.toFixed(1)} kg ahead of plan` : `▼ ${s.gap.toFixed(1)} kg behind plan`;
const Head = (p: { l: string; tone: string; go: () => void; name: string; children?: JSX.Element }) => <div class="tr-row tr-head"><button onClick={p.go} aria-label={p.name}><i style={{ background: p.tone }} /><span class="lbl">{p.l}</span><ChevronRight /></button>{p.children}</div>;

// In place of the timeline until it has two days to draw: what each line needs, and a tap to add to it.
function Starting() {
  const { lines } = startingModel();
  return <section class="tr-card" aria-label="What your trends need"><span class="lbl">Timeline</span><div><For each={lines()}>{([l, n, of, what, tone, go]) => <button class="tr-start" onClick={go}>
    <span>{l}</span><span class="tr-mono">{Math.min(n, of)} of {of} {what}</span><i class="tr-prog"><b style={{ width: `${Math.min(1, n / of) * 100}%`, background: tone }} /></i></button>}</For></div></section>;
}

export function Home(p: { go: (v: View) => void }) {
  const { burn, budget, gap, between, burnNow, fedToday, off, d7, d365, avg } = homeModel();
  // A month's change once there is one; before that, what you weigh.
  const change = () => { const d = delta(weightTrend(), today(), 30), kg = weightTrend().at(-1)?.trend; return !d || stage().early ? { l: "Weight", v: kg === undefined ? undefined : `${kg.toFixed(1)} kg` } : { l: stage().days < 30 ? "Weight since start" : "Weight · 1 month", v: `${signed(d.kg)} kg` }; };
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
  const { kg, month, bar } = weightCardModel();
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
  const { mode, setMode, now, goal, kcal, grams, pace } = energyCardModel(p);
  const M = [["p", "Protein", "var(--c-p)"], ["c", "Carbs", "var(--c-c)"], ["f", "Fat", "var(--c-f)"]] as const;
  const month = createMemo(() => { const d = rows().slice(-30).map(q => q.logged && q.eaten !== undefined && q.burn !== undefined ? q.eaten - q.burn : undefined), v = d.filter((n): n is number => n !== undefined); if (!v.length) return undefined;
    const n = nice(Math.min(0, ...v), Math.max(0, ...v), 250); return { d, lo: n.lo, hi: n.hi, avg: v.reduce((a, b) => a + b, 0) / v.length, y: linear(n.lo, n.hi, 92, 8), step: 300 / d.length }; });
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
      <svg class="tr-svg" viewBox="0 0 340 110" role="img" aria-label="Each day's intake minus burn"><For each={[...new Set([m().hi, 0, m().lo])]}>{(v) => <><line class="g" x1={0} x2={300} y1={m().y(v)} y2={m().y(v)} /><text class="ax" x={306} y={m().y(v) + 3}>{v ? signed(toU(v), 0) : "0"}</text></>}</For>
        <For each={m().d}>{(v, i) => <Show when={v !== undefined}><rect class="e-bar" x={(i() + 0.2) * m().step} width={m().step * 0.6} y={m().y(Math.max(0, v!))} height={Math.max(1, Math.abs(m().y(v!) - m().y(0)))} /></Show>}</For><line class="e-mean" x1={0} x2={300} y1={m().y(m().avg)} y2={m().y(m().avg)} /><Show when={[m().hi, 0, m().lo].every(v => Math.abs(m().y(v) - m().y(m().avg)) > 10)}><text class="ax" data-mean x={306} y={m().y(m().avg) + 3}>{signed(toU(m().avg), 0)}</text></Show><text class="ax" x={0} y={107}>{fmtD(addDays(today(), 1 - m().d.length))}</text><text class="ax" x={300} y={107} text-anchor="end">Today</text></svg>
      <span class="tr-names">Predicts {signed(m().avg * 7 / KCAL_PER_KG, 2)} kg/wk<Show when={pace() && !stage().early}> · trend {signed(pace()!.kg / 4, 2)} kg/wk</Show></span></>}</Show>
  </section>;
}

function TrainingCard(p: { go: () => void }) {
  const { now, c, state4, since, span, prs, sessions } = trainingCardModel();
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
  const { h, setH, TONE, pad, n, run } = habitsCardModel();
  return <section class="tr-card" aria-label="Habits summary" style={{ "--tone": TONE[h()] }}>
    <Head l="Habits" tone="var(--tone)" go={p.go} name="Habits"><Seg label="Habit" value={h()} onChange={setH} options={[{ v: "food", label: "Food" }, { v: "weight", label: "Weight" }, { v: "training", label: "Training" }]} /></Head>
    <div class="tr-cal" role="img" aria-label="Last 12 weeks"><For each={pad()}>{(d) => <i data-on={d && d[h()] ? "" : undefined} style={{ visibility: d ? "visible" : "hidden" }} />}</For></div>
    <div class="tr-row"><span>{run()}</span><span class="tr-mono">{n()}/{habits().length} days</span></div>
  </section>;
}
export { type View } from "../../app/models/trendsHome";
