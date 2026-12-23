import { Show, createSignal } from "solid-js";
import { UPDATE_URL } from "../machines/update";

// How an exercise is done: a looping figure with the muscles it works lit up, drawn for each built-in exercise by
// scripts/figures (from Open Exercise Figures, CC0). The stills ship with the app; an animation is fetched the first
// time it's shown and kept. An exercise of your own has none.
const still = (s: string) => `${import.meta.env.BASE_URL}figures/${s}.webp`, moving = (s: string) => `${UPDATE_URL}/figures/v2/${s}.webp`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The small still in a list. A row without one keeps the space, so names line up. */
export function Thumb(p: { figure: string | null }) {
  return <span class="fig-thumb" aria-hidden="true"><Show when={p.figure}>{(x) => <img src={still(x())} alt="" loading="lazy" />}</Show></span>;
}
export function Figure(p: { name: string; figure: string | null }) {
  const [on, setOn] = createSignal(false);
  return <Show when={p.figure} keyed>{(s) => { setOn(false); return <div class="fig" role="img" aria-label={`How to do ${p.name}`}>
    <img src={still(s)} alt="" data-off={on() ? "" : undefined} /><Show when={!calm()}><img src={moving(s)} alt="" data-off={on() ? undefined : ""} onLoad={() => setOn(true)} /></Show></div>; }}</Show>;
}
