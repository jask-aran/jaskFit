import { createComputed, createSignal, on, onCleanup } from "solid-js";

/* Long lists in pieces (library): a list first builds the rows that fill the screen and then a few more each frame, so
   a new list (a search result, a group opened) shows at once, no frame is long, and the rows below arrive before you can
   scroll to them.
   A screenful is the screen's height over a row's (--size-button). */
const screenful = () => {
  const probe = document.body.appendChild(Object.assign(document.createElement("div"), { style: "position:absolute;visibility:hidden;height:var(--size-button)" }));
  const row = probe.getBoundingClientRect().height || 1; probe.remove();
  return Math.ceil(innerHeight / row) + 1;
};

const STEP = 8;
export function progressive<T>(list: () => T[]): () => T[] {
  const [n, setN] = createSignal(0);
  let frame = 0, first = 0;
  // Before the list renders, so a new list never builds whole.
  createComputed(on(list, () => {
    cancelAnimationFrame(frame); setN(first ||= screenful());
    const more = () => { if (n() < list().length) { setN(n() + STEP); frame = requestAnimationFrame(more); } };
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(more); });
  }));
  onCleanup(() => cancelAnimationFrame(frame));
  return () => list().slice(0, n());
}
