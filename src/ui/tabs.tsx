import { For, createComputed, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { arrive } from "./Paced";

/* Tabs (library): a tab, once made, stays mounted and laid out, and is only hidden while another shows, so switching
   back draws what's already there and lands where it was, scroll included. Nothing animates on a switch; the dock's
   thumb is the only move. A hidden tab is content-visibility: hidden (data-off, feel.css): not seen, tapped, focused or
   read out, and nothing in it is styled or laid out again until it shows. (inert or display: none would have the
   browser work the whole page out again on every switch.)

   warm: tabs made ahead, one at a time while the phone is idle, so there's no first visit to wait for. */
export function Tabs<K extends string>(p: { current: () => K; views: Record<K, () => JSX.Element>; warm?: K[] }) {
  const [seen, setSeen] = createSignal<K[]>([]), [warming, setWarming] = createSignal<K>();
  const see = (k: K) => { if (!seen().includes(k)) setSeen([...seen(), k]); };
  createComputed(() => see(p.current()));
  onMount(() => {
    let id = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const idle = (run: () => void) => typeof requestIdleCallback === "function" ? requestIdleCallback(run) : window.setTimeout(run, 200);
    const next = () => {
      setWarming(undefined);
      const k = p.warm?.find((w) => !seen().includes(w)); if (!k) return;
      // It's laid out unseen for as long as its sections take to arrive, then put away.
      id = idle(() => { setWarming(() => k); see(k); timer = setTimeout(next, 400); });
    };
    timer = setTimeout(next, 800);
    onCleanup(() => { clearTimeout(timer); if (typeof cancelIdleCallback === "function") cancelIdleCallback(id); else clearTimeout(id); });
  });
  return <For each={seen()}>{(k) =>
    <div class="tab-slot" data-off={p.current() === k ? undefined : warming() === k ? "warming" : ""} aria-hidden={p.current() !== k ? "true" : undefined}>{arrive(p.views[k])}</div>}</For>;
}
