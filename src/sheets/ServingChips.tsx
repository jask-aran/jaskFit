import { For, Show } from "solid-js";
import { state } from "../store/store";

// A food's saved servings as small chips under its row; tapping one sets the grams. Hidden when the food has none.
export function ServingChips(p: { foodId?: string; g: number; onPick: (label: string, g: number) => void }) {
  const servs = () => { const f = p.foodId ? state.foods.find((x) => x.id === p.foodId) : undefined; return f?.servings.length ? [...f.servings, { label: "100 g", g: 100 }] : []; };
  return <Show when={servs().length}><div class="schips"><For each={servs()}>{(s) => <button class="schip" aria-pressed={Math.abs(p.g - s.g) < 0.5} onClick={() => p.onPick(s.label, s.g)}>{s.label}</button>}</For></div></Show>;
}
