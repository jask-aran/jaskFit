import { Show, createSignal } from "solid-js";
import { catalog } from "../store/derived";
import { figureSlug, findExercise } from "../domain/exercises";
import type { Movement } from "../domain/catalog";
import { UPDATE_URL } from "../machines/update";

// How an exercise is done: a looping figure with the muscles it works lit up, drawn for each built-in exercise by
// scripts/figures (from Open Exercise Figures, CC0). The stills ship with the app; an animation is fetched the first
// time it's shown and kept. An exercise of your own has none.
export const figureOf = (name: string) => { const e = findExercise(catalog().variant(name).variant.name); return e && figureSlug(e.name); };
const still = (s: string) => `${import.meta.env.BASE_URL}figures/${s}.webp`, moving = (s: string) => `${UPDATE_URL}/figures/v2/${s}.webp`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The small still in a list. A row without one keeps the space, so names line up. */
export function Thumb(p: { name?: string; movement?: Movement }) {
  const s = () => p.name ? figureOf(p.name) : p.movement?.variants.map(v => figureOf(v.name)).find(Boolean);
  return <span class="fig-thumb" aria-hidden="true"><Show when={s()}>{(x) => <img src={still(x())} alt="" loading="lazy" />}</Show></span>;
}
export function Figure(p: { name: string }) {
  const [on, setOn] = createSignal(false);
  return <Show when={figureOf(p.name)} keyed>{(s) => { setOn(false); return <div class="fig" role="img" aria-label={`How to do ${p.name}`}>
    <img src={still(s)} alt="" data-off={on() ? "" : undefined} /><Show when={!calm()}><img src={moving(s)} alt="" data-off={on() ? undefined : ""} onLoad={() => setOn(true)} /></Show></div>; }}</Show>;
}
/** Fetches the animations of exercises you do ahead of time, so they're there without reception. */
export function keepFigures(names: Iterable<string>) {
  if (calm() || import.meta.env.DEV) return;
  for (const s of new Set([...names].map(figureOf))) if (s) new Image().src = moving(s);
}
