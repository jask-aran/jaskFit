import { saveScannedFood, state } from "../store/store";
import { logTime, backToEditor, replace } from "../ctx";
import { useEditors } from "./editors";
import { toast } from "../ui/kit";
import type { Entry, Food } from "../domain/types";
import { fromFood } from "../domain/entry";
import type { Target } from "../machines/app";

// Capture the owner during setup, before a scan or a write can suspend.
export function usePicker() {
  const { active, meal, kitchen } = useEditors();
  async function pickEntries(es: Entry[], target: Target) {
    if (!active()) return;
    if (target === "cook") {
      kitchen.setDraft("ingredients", list => [...list, ...es]);
      toast(es.length === 1 ? `Added ${es[0].name}` : `Added ${es.length} items`);
    } else if (target === "meal") {
      await meal.addItems(es);
    } else {
      replace({ name: "meal", at: logTime(), items: es });
      return;
    }
    if (active()) backToEditor();
  }
  async function pickFood(food: Food, target: Target) {
    if (!active()) return;
    // Into the kitchen: one you have opens; a new one opens filled in, and is kept once you save it.
    if (target === "library") return replace(state.foods.some(f => f.id === food.id) ? { name: "food", foodId: food.id } : { name: "food", found: food });
    const saved = await saveScannedFood(food);
    if (!active()) return;
    // How much, the same as picking it from a list.
    replace({ name: "amount", entry: fromFood(saved), target });
  }
  return { active, pickEntries, pickFood };
}
