import { copy } from "../domain/entry";
import type { Recipe } from "../domain/types";
import { deleteRecipe, putRecipe } from "../store/store";
import { reportSaveError, sure, toast } from "../port";
import { open } from "./nav";

/** A new recipe that starts as this one. It's saved only when you save it. */
export const duplicateRecipe = (r: Omit<Recipe, "id">) =>
  open({ name: "recipe", start: { name: `${r.name} copy`, serves: r.serves ?? 1, yieldG: r.yieldG, ingredients: r.ingredients.map(copy), foods: [] } });
export async function deleteRecipeAsking(r: Recipe) {
  if (!await sure(`Delete the ${r.name} recipe?`, "Delete")) return;
  try { await deleteRecipe(r.id, r); toast(`Deleted ${r.name}`, () => putRecipe(r, "absent")); } catch (error) { reportSaveError(error); }
}
