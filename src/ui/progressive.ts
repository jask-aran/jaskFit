import { createComputed, createSignal, on, onCleanup } from "solid-js";

/* Long lists in pieces (library): a list first builds the rows that fill the screen and the rest a frame later, so a
   new list (a search result, a group opened) shows at once and the rows below arrive before you can scroll to them.
   A screenful is the screen's height over a row's (--size-button). */
const screenful = () => {
  const probe = document.body.appendChild(Object.assign(document.createElement("div"), { style: "position:absolute;visibility:hidden;height:var(--size-button)" }));
  const row = probe.getBoundingClientRect().height || 1; probe.remove();
  return Math.ceil(innerHeight / row) + 1;
};

export function progressive<T>(list: () => T[]): () => T[] {
  const [all, setAll] = createSignal(false);
  let frame = 0, first = 0;
  // Before the list renders, so a new list never builds whole.
  createComputed(on(list, () => {
    cancelAnimationFrame(frame); setAll(false);
    frame = requestAnimationFrame(() => requestAnimationFrame(() => setAll(true)));
  }));
  onCleanup(() => cancelAnimationFrame(frame));
  return () => all() ? list() : list().slice(0, first ||= screenful());
}
