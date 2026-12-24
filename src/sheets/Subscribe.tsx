import { For, Show } from "solid-js";
import { Button } from "@/components/ui/controls";
import { subscription } from "../core/subscription";
import { every } from "../domain/access";
import { screen } from "../ui/screen";
import "../ui/subscribe.css";

const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "long" });
/** jaskFit Pro, the subscription: what it is, what it costs and how it ends. The Trends page is this once the free days are over.
    Google requires the price, how often it's charged, that it renews, how to cancel and what stays free, all in view. */
export function Subscribe() {
  const s = screen(subscription()), d = () => s.data;
  return <div class="sub">
    <Show when={d().is !== "subscribed"} fallback={<><h2>You have Pro</h2><Button variant="secondary" onClick={() => s.act("manage")}>Manage in Google Play</Button></>}>
      <h2>{d().is === "trial" ? `Trends is free until ${day(d().until!)}` : "Get Trends back with Pro"}</h2>
      <p>Pro has Trends: weight and goal, energy, macros, training and habits over time. The rest of jaskFit is free, and your log is kept either way.</p>
      <Show when={!d().pending} fallback={<p>Waiting for your payment to go through.</p>}>
        <Show when={d().plans.length} fallback={<><p>Google Play can't be reached.</p><Button disabled={d().busy} onClick={() => s.act("restore")}>Try again</Button></>}>
          <For each={d().plans}>{(p) => <Button disabled={d().busy} onClick={() => s.act("subscribe", { plan: p.id })}>{`Subscribe · ${p.price} ${every(p.period) ?? `every ${p.period.slice(1)}`}`}</Button>}</For>
          <p class="faint">Charged today, then renews by itself until you cancel. Cancel any time in Google Play.</p>
        </Show>
      </Show>
      <Show when={d().plans.length}><Button variant="secondary" disabled={d().busy} onClick={() => s.act("restore")}>Restore</Button></Show>
    </Show>
  </div>;
}
