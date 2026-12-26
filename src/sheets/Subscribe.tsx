import { For, Show, type JSX } from "solid-js";
import { CalendarCheck, Dumbbell, Flame, PieChart, Scale } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { subscription } from "../core/subscription";
import { every } from "../domain/access";
import { ProMark } from "../ui/ProBadge";
import { screen } from "../ui/screen";
import "../ui/subscribe.css";

const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "long" });
const Line = (p: { of: number[] }) => <Show when={p.of.length > 1} fallback={<span class="pro-none"><i /></span>}><svg viewBox="0 0 100 40" preserveAspectRatio="none"><polyline pathLength="1" points={p.of.map((v, i) => `${i / (p.of.length - 1) * 100},${37 - v * 34}`).join(" ")} /></svg></Show>;
/** jaskFit Pro, the subscription: what's in it, drawn from your own log, what it costs and how it ends. The Trends page is this once the free days are over.
    Google requires the price, how often it's charged, that it renews, how to cancel and what stays free, all in view. */
export function Subscribe() {
  const s = screen(subscription(true)), d = () => s.data, x = () => d().shapes!;
  const inside: { name: string; icon: () => JSX.Element; tone: string; draw: () => JSX.Element }[] = [
    { name: "Weight & goal", icon: () => <Scale />, tone: "var(--c-weight)", draw: () => <Line of={x().weight} /> },
    { name: "Energy", icon: () => <Flame />, tone: "var(--c-energy)", draw: () => <span class="pro-bars"><For each={x().eaten}>{(v) => <i style={{ "--v": v }} />}</For></span> },
    { name: "Macros", icon: () => <PieChart />, tone: "var(--c-p)", draw: () => <Show when={x().macros}>{(m) => <span class="pro-split"><For each={["p", "c", "f"] as const}>{(k) => <i style={{ "flex-grow": m()[k], background: `var(--c-${k})` }} />}</For></span>}</Show> },
    { name: "Training", icon: () => <Dumbbell />, tone: "var(--c-train)", draw: () => <Line of={x().strength} /> },
    { name: "Habits", icon: () => <CalendarCheck />, tone: "var(--c-good)", draw: () => <span class="pro-days"><For each={x().logged}>{(on) => <i data-on={on ? "" : undefined} />}</For></span> },
  ];
  return <>
    <section class="pn-sec pro-hero"><ProMark />
      <Show when={d().is === "trial"} fallback={<h2>{d().is === "subscribed" ? "You have Pro" : "Get Trends back with Pro"}</h2>}>
        <div><b>{d().daysLeft}</b><span>{d().daysLeft === 1 ? "day" : "days"} of Trends left, free until {day(d().until!)}</span></div></Show></section>
    <section class="pn-sec pro-in"><For each={inside}>{(q) => <div class="pro-row" style={{ "--tone": q.tone }}>{q.icon()}<b>{q.name}</b><span class="pro-draw" aria-hidden="true">{q.draw()}</span></div>}</For></section>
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
