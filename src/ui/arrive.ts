import { createEffect, createMemo, createSignal, on, onCleanup, onMount, useContext } from "solid-js";
import { duration, easing, reducedMotion } from "@/components/ui/motion";
import { EditorContext } from "../app/editors";
import { sheets } from "../app/nav";
import { tween } from "./tween";

/* Things that change while another screen covers them wait to be seen: you add a food, come back, and then its row
   arrives and the total rolls up, where you can watch it. */

/** Whether this screen is the one you're looking at, once the one over it has slid off. */
function seen() {
  const active = useContext(EditorContext)?.active ?? (() => !sheets().length), [v, setV] = createSignal(true);
  let t: ReturnType<typeof setTimeout> | undefined;
  createEffect(on(active, (now) => { clearTimeout(t); if (!now) setV(false); else if (!v()) t = setTimeout(() => setV(true), reducedMotion() ? 0 : duration("--duration-gentle")); }));
  onCleanup(() => clearTimeout(t));
  return v;
}

/** Numbers that roll to their new value, together, once they can be seen. */
export function rolling<K extends string>(source: () => Record<K, number>, keys: readonly K[]): Record<K, () => number> {
  const on = seen();
  return Object.fromEntries(keys.map(k => { const held = createMemo<number>((was) => on() ? source()[k] : was, source()[k]); return [k, tween(held)]; })) as Record<K, () => number>;
}

/** Marks a list's rows, as their ref: one that joins a list already there slides in. of: what the list is of; a change
    of that (another day) is a new list, not arrivals. */
export function arrivals(of: () => unknown = () => 0) {
  const on = seen(); let settled = false, t: ReturnType<typeof setTimeout> | undefined;
  const settle = () => { settled = false; clearTimeout(t); t = setTimeout(() => { settled = true; }, duration("--duration-gentle") * 2); };
  createMemo(() => { of(); settle(); });
  onMount(settle); onCleanup(() => clearTimeout(t));
  return (el: HTMLElement) => {
    if (!settled || reducedMotion()) return;
    let done = false; if (!on()) el.style.opacity = "0";
    createEffect(() => { if (done || !on()) return; done = true; el.style.opacity = "";
      el.animate([{ opacity: 0, transform: "translateY(calc(-1 * var(--space-xl))) scale(0.96)" }, { opacity: 1, transform: "none" }], { duration: duration("--duration-gentle") * 1.4, easing: easing("--ease-arrive") }); });
  };
}

/** A number just stepped: it comes up from below going up, and down from above going down. */
export function stepped(el: Element | undefined, dir: 1 | -1) {
  if (!el || reducedMotion()) return;
  el.animate([{ transform: `translateY(${dir * 30}%)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: duration("--duration-quick"), easing: easing("--ease-arrive") });
}
/** A quick swell, for something that just changed under your finger. */
export function swell(el: Element | undefined, by = 1.25) {
  if (!el || reducedMotion()) return;
  el.animate([{ transform: `scale(${by})` }, { transform: "none" }], { duration: duration("--duration-gentle"), easing: easing("--ease-arrive") });
}
