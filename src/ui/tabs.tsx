import { For, createComputed, createSignal, type JSX } from "solid-js";

/* Tabs (library): a tab, once visited, stays mounted and is only hidden while another shows, so switching back is
   instant and lands where it was, scroll included. Nothing animates on a switch; the dock's thumb is the only move.
   A hidden tab is display: none (the [hidden] attribute) and inert, so it is neither seen, tapped nor read out. */
export function Tabs<K extends string>(p: { current: () => K; views: Record<K, () => JSX.Element> }) {
  const [seen, setSeen] = createSignal<K[]>([]);
  createComputed(() => { const k = p.current(); if (!seen().includes(k)) setSeen([...seen(), k]); });
  // Scroll offsets of a tab's scrollers, kept when it hides and put back when it shows again: display: none drops them.
  const saved = new Map<K, [Element, number][]>();
  const slot = (k: K, el: HTMLElement) => {
    createComputed<boolean>((was) => {
      const on = p.current() === k;
      if (was && !on) saved.set(k, [...el.querySelectorAll("*")].filter((e) => e.scrollTop > 0).map((e) => [e, e.scrollTop]));
      if (on && !was) requestAnimationFrame(() => { for (const [e, top] of saved.get(k) ?? []) e.scrollTop = top; });
      return on;
    }, false);
  };
  return <For each={seen()}>{(k) =>
    <div class="tab-slot" hidden={p.current() !== k} inert={p.current() !== k ? true : undefined} ref={(el) => slot(k, el)}>{p.views[k]()}</div>}</For>;
}
