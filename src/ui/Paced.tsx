import { children, createSignal, onCleanup, type JSX } from "solid-js";

let arriving = 0;
/** Makes a page that's about to come in. Anything made later, in a page already open, is drawn whole: it must not blink. */
export function arrive<T>(make: () => T): T { arriving++; try { return make(); } finally { arriving--; } }

/** A page's sections, put on it one a frame, the first at once: the page starts moving on the first frame and fills in
    before it lands. Building them all in one frame is what makes a push stutter. */
export function Paced(p: { children: JSX.Element }) {
  const all = children(() => p.children), [n, setN] = createSignal(arriving ? 1 : Infinity);
  let frame = n() === Infinity ? 0 : requestAnimationFrame(function next() {
    if (n() >= all.toArray().length) return void setN(Infinity);
    setN(n() + 1); frame = requestAnimationFrame(next);
  });
  onCleanup(() => cancelAnimationFrame(frame));
  return <>{n() === Infinity ? all() : all.toArray().slice(0, n())}</>;
}
