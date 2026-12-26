import { For, Show, createEffect, createUniqueId, on } from "solid-js";
import { subscription } from "../core/subscription";
import { open, view } from "../app/nav";
import { screen } from "./screen";
import "./subscribe.css";

/** Pro's mark: Lucide's sparkle, with colours that move along it. The colours are four stills, each a step further on, that
    fade into one another: fading costs the page nothing, where a moving gradient is drawn again every frame. It runs a few
    times as its page comes up, then rests. */
export function ProMark(p: { always?: boolean }) {
  const id = createUniqueId(); let mark!: HTMLSpanElement;
  createEffect(on(view, () => { for (const a of mark.getAnimations({ subtree: true })) { a.cancel(); a.play(); } }, { defer: true }));
  return <span class="pro-mark" ref={mark} data-always={p.always ? "" : undefined} aria-hidden="true"><For each={[0, 1, 2, 3]}>{(step) =>
    <svg viewBox="0 0 24 24" fill="none" stroke={`url(#${id}-${step})`} stroke-width={p.always ? 1.6 : 2} stroke-linecap="round" stroke-linejoin="round">
      <linearGradient id={`${id}-${step}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="64" y2="0" spreadMethod="repeat" gradientTransform={`translate(${-16 * step} 0)`}><For each={["--c-p", "--c-energy", "--c-f", "--c-weight", "--c-p"]}>{(c, i) => <stop offset={i() / 4} style={{ "stop-color": `var(${c})` }} />}</For></linearGradient>
      <path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>}</For></span>;
}
/** jaskFit Pro, said quietly in a page's header while it isn't yours: a mark, the free days left, and the way to it. */
export function ProBadge() {
  const s = screen(subscription()), is = () => s.data.is, days = () => is() === "trial" ? s.data.daysLeft : null;
  return <Show when={is() === "trial" || is() === "ended"}>
    <button class="pro-mini" data-soon={days() !== null && days()! <= 3 ? "" : undefined} aria-label={days() === null ? "jaskFit Pro" : `jaskFit Pro, ${days()} ${days() === 1 ? "day" : "days"} left`}
      onClick={() => open({ name: "settingsPart", part: "subscription" })}><ProMark /><Show when={days() !== null}><span>{days()}</span></Show></button>
  </Show>;
}
