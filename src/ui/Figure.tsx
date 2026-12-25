import { Show, createSignal } from "solid-js";
import { UPDATE_URL } from "../machines/update";

// How an exercise is done: a looping figure with the muscles it works lit up, drawn for each built-in exercise by
// scripts/figures. The stills ship with the app; an animation is fetched the first
// time it's shown and kept. An exercise of your own has none.
const still = (s: string) => `${import.meta.env.BASE_URL}figures/${s}.webp`, moving = (s: string) => `${UPDATE_URL}/figures/v3/${s}.webp`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What it works, in words: the main muscle in the colour the figure lights it, the rest named after it. */
export function Muscles(p: { muscles: string[] }) {
  return <Show when={p.muscles.length}><dl class="wo-muscles"><dt>Main</dt><dd data-main>{p.muscles[0]}</dd>
    <Show when={p.muscles.length > 1}><dt>Also</dt><dd>{p.muscles.slice(1).join(", ")}</dd></Show></dl></Show>;
}
/** The small still in a list. A row without one keeps the space, so names line up. */
export function Thumb(p: { figure: string | null }) {
  return <span class="fig-thumb" aria-hidden="true"><Show when={p.figure}>{(x) => <img src={still(x())} alt="" loading="lazy" />}</Show></span>;
}
export function Figure(p: { name: string; figure: string | null }) {
  const [on, setOn] = createSignal(false), [failed, setFailed] = createSignal(false);
  // The still is a pose from the middle of the lift, so it isn't shown ahead of a loop that starts at the beginning:
  // only where nothing moves, or the loop can't be had.
  const stood = () => calm() || failed();
  return <Show when={p.figure} keyed>{(s) => { setOn(false); setFailed(false); return <div class="fig" role="img" aria-label={`How to do ${p.name}`}>
    <img src={still(s)} alt="" data-off={stood() ? undefined : ""} /><Show when={!calm()}><img src={moving(s)} alt="" data-off={on() ? undefined : ""} onLoad={() => setOn(true)} onError={() => setFailed(true)} /></Show></div>; }}</Show>;
}
