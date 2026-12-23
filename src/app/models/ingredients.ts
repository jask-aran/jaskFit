import { createEffect, createMemo, createSignal } from "solid-js";
import { type Food } from "../../domain/types";
import { state } from "../log";
import { matches, queryOf } from "../../domain/foodSearch";
import { loadFoodDb } from "../../services/foods";
import { staples } from "../../domain/starters";
import { haptic, reportSaveError, toast } from "../../port";
import { deleteFood, saveScannedFood } from "../../store/store";
import { open } from "../nav";

export const FEW = 10;

export function ingredientsModel() {
  const [q, setQ] = createSignal(""), [db, setDb] = createSignal<Food[]>([]);
  const foods = createMemo(() => state.foods.filter(f => matches(`${f.name} ${f.brand ?? ""}`, queryOf(q()))).sort((a, b) => a.name.localeCompare(b.name)));
  // A short list offers staples, from the bundled foods.
  createEffect(() => { if (state.foods.length < FEW) loadFoodDb().then(setDb).catch(() => {}); });
  const staple = createMemo(() => { if (state.foods.length >= FEW) return []; const mine = new Set(state.foods.map(f => f.id)); return staples(db()).filter(f => !mine.has(f.id)).slice(0, 8); });
  const keep = async (f: Food) => { haptic("confirm"); try { await saveScannedFood(f); toast(`${f.name} added`, () => deleteFood(f.id)); } catch (error) { reportSaveError(error); } };
  const custom = () => open({ name: "food", name0: q().trim() || undefined });
  return { q, setQ, foods, staple, keep, custom };
}
