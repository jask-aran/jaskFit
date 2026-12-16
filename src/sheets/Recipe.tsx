import { Button } from "@/components/ui/controls";
import { Show, createMemo, createSignal, onMount, onCleanup } from "solid-js";
import { Trash2, CookingPot } from "lucide-solid";
import { state, putRecipe, deleteRecipe } from "../store/store";
import { uid } from "../domain/calc";
import { sumOf, rawG, copy, cookPer100 } from "../domain/entry";
import { close, open, replace, E, unit } from "../ctx";
import { toast } from "../ui/kit";
import { draft, setDraft, resetDraft } from "./draft";
import { Items, Figures, BHead, Commit } from "./Builder";
import { setPendingPhoto } from "./Scan";
import { PhotoInput } from "./PhotoButton";
import type { Recipe as R } from "../domain/types";

// Add recipe (spec N2): the Add meal screen without a meal type or time. A recipe has a name; you don't have to cook to make one.
export default function Recipe(p: { recipeId?: string }) {
  const existing = () => p.recipeId ? state.recipes.find((r) => r.id === p.recipeId) : undefined;
  const [serves, setServes] = createSignal<number | undefined>(existing()?.serves);
  onMount(() => { const r = existing(); resetDraft(r ? { name: r.name, recipeId: r.id, ingredients: r.ingredients.map(copy), cookedG: r.yieldG } : {}); });
  const tot = createMemo(() => sumOf(draft.ingredients));
  const raw = () => rawG(draft.ingredients);
  const ok = () => draft.name.trim() && draft.ingredients.some(i => i.amt > 0) &&
    (draft.cookedG === undefined || draft.cookedG > 0) && (serves() === undefined || (serves() ?? 0) > 0);
  const save = async () => { if (!ok()) return; const r: R = { id: existing()?.id ?? uid(), name: draft.name.trim(), ingredients: draft.ingredients.filter((i) => i.amt > 0).map(copy), yieldG: draft.cookedG || undefined, serves: serves() };
    await putRecipe(r); close(); toast(`${existing() ? "Saved" : "Added"} ${r.name}`); };
  // Cook it now keeps your edits to the recipe, then the cook takes this screen's place (they share one draft).
  const cookNow = async () => { if (!ok()) return; await putRecipe({ ...existing()!, name: draft.name.trim(), ingredients: draft.ingredients.filter((i) => i.amt > 0).map(copy), yieldG: draft.cookedG || undefined, serves: serves() }); replace({ name: "cook", recipeId: existing()!.id }); };
  const per = () => cookPer100({ ingredients: draft.ingredients, cookedG: draft.cookedG });
  const cooked = () => existing() ? state.events.filter((e) => e.kind === "cook" && e.recipeId === existing()!.id).length : 0;
  const del = async () => { const r = existing(); if (!r) return; await deleteRecipe(r.id); close(); toast(`Deleted ${r.name}`, () => putRecipe(r)); };
  return <div class="full bld" role="dialog" aria-label={existing() ? "Recipe" : "Add recipe"}>
    <BHead onBack={close} label={existing() ? `Recipe${cooked() ? ` · cooked ${cooked()}×` : ""}` : "New recipe"}
      title={<input placeholder="Recipe name" value={draft.name} onInput={(e) => setDraft("name", e.currentTarget.value)} aria-label="Recipe name" />}
      action={<Show when={existing()}><button aria-label="Delete recipe" onClick={del}><Trash2 size={17} /></button></Show>} />
    <div class="bld-scroll">
      <Items head="Ingredients · raw" items={draft.ingredients} add={() => open({ name: "add", target: "cook" })} addLabel="Add ingredient"
        onChange={(i, e) => setDraft("ingredients", i, e)} onRemove={(i) => setDraft("ingredients", (l) => l.filter((_, j) => j !== i))} />
      <Show when={draft.ingredients.length}><div class="pot">
        <div class="pot-top"><div><div class="lbl">Makes (cooked)</div><small>{Math.round(raw()).toLocaleString()} g raw · a cook's pot weight wins</small></div>
          <label class="mono pot-g"><input inputmode="decimal" aria-label="Expected yield grams" value={draft.cookedG ?? ""} placeholder={String(Math.round(raw()) || "")} onInput={(e) => setDraft("cookedG", e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} />g</label></div>
        <div class="pot-top" style={{ "margin-top": "10px" }}><div><div class="lbl">Serves</div></div>
          <label class="mono pot-g"><input inputmode="numeric" aria-label="Serves" value={serves() ?? ""} placeholder="—" onInput={(e) => setServes(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value) || undefined)} /></label></div>
        <Figures items={[{ v: E(tot().kcal).replace(/ .*/, ""), l: unit() }, { v: E(per().kcal).replace(/ .*/, ""), l: "per 100 g" }, { v: `${Math.round(tot().p)}`, l: "P g", c: "var(--p)" }, { v: `${Math.round(tot().c)}`, l: "C g", c: "var(--c)" }]} />
      </div></Show>
    </div>
    <div class="bld-foot">
      <Show when={existing()}><Button variant="secondary" size="lg" class="block" onClick={cookNow}><CookingPot size={16} /> Cook it now</Button></Show>
      <Commit onClick={save} disabled={!ok()} label={existing() ? "Save recipe" : "Add recipe"} sub={ok() ? `${draft.ingredients.length} ingredient${draft.ingredients.length > 1 ? "s" : ""} · ${E(tot().kcal)}` : undefined} />
    </div>
  </div>;
}
