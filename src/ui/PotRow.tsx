import { Show } from "solid-js";
import { state } from "../store/store";
import { cookPer100, ofGrams, type fridge } from "../domain/calc";
import { macrosOf } from "../domain/entry";
import { fmt, portionG, potEntry, potServes, round2 } from "../domain/amount";
import { E, unit } from "../ctx";
import { RingPlus } from "./food";
import { HitBar } from "./kitchen";

/** A pot as the fridge lists it: one cook, with its own energy and what's left on its hit bar. A tap opens it, and the
    ring takes a portion. ended: it's finished, and this is when. */
export function PotRow(p: { it: Pick<ReturnType<typeof fridge>[number], "cook" | "left" | "ageDays">; label?: string; done?: boolean; ended?: string; onOpen: () => void; onEat?: () => void; eat?: string }) {
  const c = () => p.it.cook, n = () => potServes(c(), state.recipes) ?? 0, g = () => portionG(c(), state.recipes) ?? c().cookedG;
  const per = () => ofGrams(cookPer100(c()), g()), old = () => p.it.ageDays >= 4;
  const when = () => p.it.ageDays === 0 ? "Today" : p.it.ageDays === 1 ? "Yesterday" : `${p.it.ageDays} days`;
  return <div class="fr-pot" data-ended={p.ended ? "" : undefined}><button class="fr-open" aria-label={p.label ?? c().name} onClick={() => p.onOpen()}>
      <span class="fr-name"><b>{c().name}</b><span class="mono"><Show when={!p.ended} fallback={p.ended}><span data-warn={old() ? "" : undefined}>{when()}</span> · {E(n() ? per().kcal : ofGrams(cookPer100(c()), p.it.left).kcal)} {unit()}{n() ? " each" : ""}</Show></span></span>
      <span class="fr-left"><b>{n() ? round2(p.it.left / g()) : fmt(p.it.left)}</b><span class="mono">{n() ? `of ${n()}` : "g"}</span></span>
      <HitBar n={n() || 1} left={n() ? p.it.left / g() : p.it.left / c().cookedG} /></button>
    <Show when={p.onEat}><RingPlus m={macrosOf(potEntry(c(), { foods: state.foods, recipes: state.recipes, events: state.events }))} done={p.done} label={p.eat ?? `Eat a portion of ${c().name}`} onClick={() => p.onEat!()} /></Show></div>;
}
