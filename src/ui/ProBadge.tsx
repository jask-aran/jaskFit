import { For, Show, createEffect, createUniqueId } from "solid-js";
import { reducedMotion } from "@/components/ui/motion";
import { subscription } from "../core/subscription";
import { open, view } from "../app/nav";
import { screen } from "./screen";
import "./subscribe.css";

/** Pro's mark: Lucide's sparkle, drawn with colours that move along it. It runs a few times as its page comes up, then rests. */
export function ProMark(p: { always?: boolean }) {
  const id = createUniqueId(); let flow: SVGAnimateTransformElement | undefined;
  createEffect(() => { view(); if (!reducedMotion()) flow?.beginElement(); });
  return <svg class="pro-mark" viewBox="0 0 24 24" fill="none" stroke={`url(#${id})`} stroke-width={p.always ? 1.6 : 2} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="64" y2="0" spreadMethod="repeat"><For each={["--c-p", "--c-energy", "--c-f", "--c-weight", "--c-p"]}>{(c, i) => <stop offset={i() / 4} style={{ "stop-color": `var(${c})` }} />}</For>
      <animateTransform ref={flow} attributeName="gradientTransform" type="translate" from="0 0" to="-64 0" dur="6s" begin="indefinite" repeatCount={p.always ? "indefinite" : 3} /></linearGradient>
    <path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>;
}
/** jaskFit Pro, said quietly in a page's header while it isn't yours: a mark, the free days left, and the way to it. */
export function ProBadge() {
  const s = screen(subscription()), is = () => s.data.is, days = () => is() === "trial" ? s.data.daysLeft : null;
  return <Show when={is() === "trial" || is() === "ended"}>
    <button class="pro-mini" data-soon={days() !== null && days()! <= 3 ? "" : undefined} aria-label={days() === null ? "jaskFit Pro" : `jaskFit Pro, ${days()} ${days() === 1 ? "day" : "days"} left`}
      onClick={() => open({ name: "settingsPart", part: "subscription" })}><ProMark /><Show when={days() !== null}><span>{days()}</span></Show></button>
  </Show>;
}
