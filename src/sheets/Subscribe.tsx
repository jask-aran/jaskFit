import { For, Show, createMemo, type JSX } from "solid-js";
import { CalendarCheck, Dumbbell, Flame, PieChart, Scale } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { subscription } from "../core/subscription";
import { every } from "../domain/access";
import { ProMark } from "../ui/ProBadge";
import { screen } from "../ui/screen";
import { fromMonday, heroLanes, openHome } from "../screens/trends/Home";
import { linear } from "../ui/charts";
import { LanePlot, type Lane } from "../ui/PlanChart";
import { today } from "../app/nav";
import { addDays, daysBetween } from "../domain/calc";
import "../ui/trends.css";
import "../ui/subscribe.css";

const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "long" });
// A line with too little logged to draw yet is a sample, and says so: evenly spaced from the start of the plot to today.
const SAMPLE: Record<string, number[]> = { Weight: [82.4, 82.1, 81.9, 81.3, 81.2, 80.6, 80.4, 79.9, 79.8, 79.2], Eaten: [2380, 2250, 2190, 2260, 2120, 2080, 2150, 2060, 2090, 2050], Strength: [100, 100.6, 100.3, 101.4, 102.1, 101.8, 103, 103.4, 104.4, 105.1] };
const sampled = (l: Lane, from: string): Lane => { const v = SAMPLE[l.name], days = daysBetween(from, today()); return l.you.filter(Boolean).length > 1 ? l
  : { ...l, sample: true, you: v.map((n, i) => ({ date: addDays(from, Math.round(days * i / (v.length - 1))), v: n })), dots: [], plan: undefined, ahead: undefined, range: undefined }; };
/** Each day's eating against what was burned, and their average. */
const Balance = (p: { days: (number | null)[]; avg: number }) => { const W = 190, H = 56, y = () => { const v = p.days.map(n => n ?? 0); return linear(Math.min(0, ...v), Math.max(0, ...v), H - 2, 2); }, step = () => W / p.days.length;
  return <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><line class="g" x1={0} x2={W} y1={y()(0)} y2={y()(0)} /><For each={p.days}>{(v, i) => <Show when={v !== null}><rect class="e-bar" x={(i() + 0.2) * step()} width={step() * 0.6} y={Math.min(y()(0), y()(v!))} height={Math.max(1, Math.abs(y()(v!) - y()(0)))} /></Show>}</For><line class="e-mean" x1={0} x2={W} y1={y()(p.avg)} y2={y()(p.avg)} /></svg>; };
/** jaskFit Pro, the subscription: what's in it, which is Trends' own plots of your own log without their figures, what it costs and how it ends. The Trends page is this once the free days are over.
    Google requires the price, how often it's charged, that it renews, how to cancel and what stays free, all in view. */
export function Subscribe() {
  const s = screen(subscription()), d = () => s.data, home = openHome(), h = () => home.data, until = () => h().until ?? undefined;
  // At least six weeks, so a new log's samples have room to be a line.
  const from = () => { const least = addDays(today(), -42); return h().since < least || home.line("days").filter(q => q.trend !== null).length > 6 ? h().since : least; };
  const lanes = createMemo(() => heroLanes(home).map(l => sampled(l, from()))), lane = (i: number) => () => <LanePlot of={lanes()[i]!} from={from()} today={today()} to={i ? undefined : until()} />;
  const inside: { name: string; icon: () => JSX.Element; tone: string; sample?: () => boolean | undefined; draw: () => JSX.Element }[] = [
    { name: "Weight & goal", icon: () => <Scale />, tone: "var(--c-weight)", sample: () => lanes()[0]!.sample, draw: lane(0) },
    { name: "Energy", icon: () => <Flame />, tone: "var(--c-energy)", sample: () => !home.line("balance") && lanes()[1]!.sample, draw: () => <Show when={home.line("balance")} fallback={lane(1)()}>{(b) => <Balance days={b().days} avg={b().avg} />}</Show> },
    { name: "Macros", icon: () => <PieChart />, tone: "var(--c-p)", draw: () => <span class="tr-week"><For each={home.line("week")}>{(q) => <span><span class="tr-day4" data-off={q.logged ? undefined : ""}>
      <For each={[["kcal", "var(--c-energy)"], ["p", "var(--c-p)"], ["c", "var(--c-c)"], ["f", "var(--c-f)"]] as const}>{([k, c]) => <i><b style={{ height: `${q.target?.[k] ? Math.min(100, q.total[k] / q.target[k] * 80) : 0}%`, background: c }} /></i>}</For></span></span>}</For></span> },
    { name: "Training", icon: () => <Dumbbell />, tone: "var(--c-train)", sample: () => lanes()[2]!.sample, draw: lane(2) },
    { name: "Habits", icon: () => <CalendarCheck />, tone: "var(--c-good)", draw: () => <span class="tr-cal"><For each={fromMonday(home.line("habitDays"))}>{(q) => <i data-on={q?.food ? "" : undefined} style={{ visibility: q ? "visible" : "hidden" }} />}</For></span> },
  ];
  return <>
    <section class="pn-sec pro-hero"><ProMark always /><div><h2>{d().is === "trial" ? `${d().daysLeft} ${d().daysLeft === 1 ? "day" : "days"} of Trends left` : d().is === "subscribed" ? "You have Pro" : "Get Trends back with Pro"}</h2><Show when={d().is === "trial"}><span>Free until {day(d().until!)}</span></Show></div></section>
    <section class="pn-sec pro-in"><For each={inside}>{(q) => <div class="pro-row" style={{ "--tone": q.tone }}>{q.icon()}<span><b>{q.name}</b><Show when={q.sample?.()}><small>Example</small></Show></span><span class="pro-draw" aria-hidden="true">{q.draw()}</span></div>}</For></section>
    <section class="pn-sec"><div class="sub">
      <Show when={d().is !== "subscribed"} fallback={<Button variant="secondary" onClick={() => s.act("manage")}>Manage in Google Play</Button>}>
        <Show when={!d().pending} fallback={<p>Waiting for your payment to go through.</p>}>
          <Show when={d().plans.length} fallback={<><p>Google Play can't be reached.</p><Button disabled={d().busy} onClick={() => s.act("restore")}>Try again</Button></>}>
            <For each={d().plans}>{(p) => <Button class="pro-buy" size="lg" disabled={d().busy} onClick={() => s.act("subscribe", { plan: p.id })}>{`Subscribe · ${p.price} ${every(p.period) ?? `every ${p.period.slice(1)}`}`}</Button>}</For>
            <p class="pro-terms">Charged today, then renews by itself until you cancel. Cancel any time in Google Play. The rest of jaskFit is free, and your log is kept either way.</p>
          </Show>
        </Show>
        <Show when={d().plans.length}><Button variant="ghost" disabled={d().busy} onClick={() => s.act("restore")}>Restore</Button></Show>
      </Show>
    </div></section>
  </>;
}
