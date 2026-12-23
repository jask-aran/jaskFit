import { createEffect, createMemo, createSignal } from "solid-js";
import { byRecent, cookPer100, fridge, ofGrams } from "../../domain/calc";
import { state } from "../log";
import { finished } from "../../domain/fridge";
import { matches, queryOf } from "../../domain/foodSearch";
import { type Food, type Recipe } from "../../domain/types";
import { loadFoodDb } from "../../services/foods";
import { fmt, portionG } from "../../domain/amount";
import { fromRecipe, recipeYield } from "../../domain/entry";
import { logTime, open } from "../nav";
import { mealAtTime } from "../mealEditor";

export type Pot = ReturnType<typeof fridge>[number];

export function kitchenModel() {
  const [q, setQ] = createSignal("");
  // The oldest first: it's what to eat next.
  const pots = createMemo(() => fridge(state.events).sort((a, b) => a.cook.at - b.cook.at));
  const over = createMemo(() => finished(state.events));
  const mine = createMemo(() => state.recipes.slice().sort(byRecent(state.events)));
  const recipes = createMemo(() => mine().filter(r => matches(r.name, queryOf(q()))));
  // With no recipes yet, a few to start from, made of the bundled foods.
  const [db, setDb] = createSignal<Food[]>([]);
  createEffect(() => { if (!state.recipes.length) loadFoodDb().then(setDb).catch(() => {}); });
  const portions = (it: Pot) => { const g = portionG(it.cook, state.recipes); return g ? Math.floor(it.left / g + 1e-6) : 0; };
  const inFridge = createMemo(() => { const n = new Map<string, number>(); for (const it of pots()) if (it.cook.recipeId) n.set(it.cook.recipeId, (n.get(it.cook.recipeId) ?? 0) + portions(it)); return n; });
  const makes = (r: Recipe) => r.serves ? `Serves ${r.serves}` : `${fmt(recipeYield(r))} g`;
  const all = createMemo(() => pots().reduce((t, it) => t + ofGrams(cookPer100(it.cook), it.left).kcal, 0));
  const ready = createMemo(() => pots().reduce((t, it) => t + portions(it), 0));
  const recipeMenu = (r: Recipe) => [{ label: "Cook it", run: () => open({ name: "cook", recipeId: r.id }) }, { label: `Add to ${mealAtTime(logTime()).band}`, run: () => open({ name: "amount", entry: fromRecipe(r), target: "log" }) }];
  return { q, setQ, pots, over, recipes, db, inFridge, makes, all, ready, recipeMenu };
}
