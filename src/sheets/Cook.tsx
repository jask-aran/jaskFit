import { For, Show, createMemo, onMount } from "solid-js";
import { Plus, Trash2 } from "lucide-solid";
import { state, putEvent, putRecipe, deleteEvent } from "../store/store";
import { uid, cookRemaining, oneItemMeal } from "../domain/calc";
import { cookPer100, sumOf, rawG, fromCook, copy } from "../domain/entry";
import { addItem } from "./mealDraft";
import { back, close, open, E, unit } from "../ctx";
import { SwitchRow, toast } from "../ui/kit";
import { BuilderPanel, Totals, Lines, SetRow, GramField } from "./Builder";
import { Picker } from "./Picker";
import { picking, setPicking } from "./pick";
import { draft, setDraft, resetDraft } from "./draft";
import type { Cook as CookT } from "../domain/types";

// A cook: raw ingredients in, weigh the pot, done. It lands in the fridge; save it as a recipe and/or eat some now.
export default function Cook(p: { cookId?: string; recipeId?: string; forMeal?: boolean }) {
  const existing = () => p.cookId ? state.events.find((e) => e.id === p.cookId) as CookT | undefined : undefined;
  onMount(() => {
    const c = existing();
    if (c) resetDraft({ id: c.id, at: c.at, name: c.name, recipeId: c.recipeId, ingredients: c.ingredients.map(copy), cookedG: c.cookedG, saveRecipe: false });
    else if (p.recipeId) { const r = state.recipes.find((x) => x.id === p.recipeId); if (r) resetDraft({ name: r.name, recipeId: r.id, ingredients: r.ingredients.map(copy), cookedG: r.yieldG, eatNowG: p.forMeal ? r.yieldG : undefined, saveRecipe: false }); }
    setPicking(draft.ingredients.length ? null : "cook");
  });
  const raw = createMemo(() => rawG(draft.ingredients));
  const tot = createMemo(() => sumOf(draft.ingredients));
  const per = createMemo(() => cookPer100({ ingredients: draft.ingredients, cookedG: draft.cookedG ?? raw() }));
  const recipe = () => draft.recipeId ? state.recipes.find((r) => r.id === draft.recipeId) : undefined;
  const eaten = () => existing() ? existing()!.cookedG - cookRemaining(existing()!, state.events) : 0;
  const canFinish = () => draft.name.trim() && draft.ingredients.length && (draft.cookedG ?? 0) > 0;
  const finish = async () => {
    const cook: CookT = { id: draft.id ?? uid(), kind: "cook", at: draft.at, name: draft.name.trim(), recipeId: draft.recipeId, ingredients: draft.ingredients.filter((i) => i.amt > 0).map(copy), cookedG: draft.cookedG!, done: true };
    if (draft.saveRecipe) {
      // Saving (or updating) the recipe stores what was actually cooked this time.
      const rid = draft.recipeId ?? uid();
      await putRecipe({ id: rid, name: cook.name, ingredients: cook.ingredients.map(copy), yieldG: cook.cookedG });
      cook.recipeId = rid;
    }
    await putEvent(cook);
    if (draft.eatNowG && !existing()) {
      const item = fromCook(cook, Math.min(draft.eatNowG, cook.cookedG));
      if (p.forMeal) { addItem(item); back(); toast(item.amt < cook.cookedG ? `Added ${item.amt} g, ${cook.cookedG - item.amt} g to the fridge` : `Added ${cook.name}`); resetDraft(); return; }
      await putEvent(oneItemMeal(Date.now(), item));
    }
    if (p.forMeal) { back(); toast(`${cook.name} → fridge`); resetDraft(); return; }
    close(); toast(existing() ? "Cook updated" : draft.eatNowG ? `Logged ${draft.eatNowG} g, rest to the fridge` : `${cook.name} → fridge`);
    resetDraft();
  };
  const del = async () => { const c = existing(); if (!c) return; await deleteEvent(c); close(); toast(`Deleted ${c.name}`, () => putEvent(c)); };
  return <BuilderPanel label={existing() ? "Cook" : "New cook"} onClose={() => { if (!existing()) resetDraft(); setPicking(null); back(); }}
    head={<input class="mealname" placeholder="What are you cooking?" value={draft.name} onInput={(e) => setDraft("name", e.currentTarget.value)} aria-label="Cook name" />}
    foot={<><div class="ck-done">
      <span class="lbl">When it's done</span>
      <div class="ck-f">
        <label><span>Cooked</span><GramField label="Cooked weight" value={draft.cookedG} placeholder={String(recipe()?.yieldG ?? (Math.round(raw()) || ""))} onInput={(v) => setDraft("cookedG", v)} /></label>
        <Show when={!existing()}><label><span>{p.forMeal ? "Eat" : "Eat now"}</span><GramField label="Eat now grams" value={draft.eatNowG} onInput={(v) => setDraft("eatNowG", v)} /></label>
          <button class="ck-rec" aria-pressed={draft.saveRecipe} onClick={() => setDraft("saveRecipe", !draft.saveRecipe)}><span>{recipe() ? "Update recipe" : "Save recipe"}</span><i /></button></Show>
      </div>
      <Show when={(draft.cookedG ?? 0) > 0}><span class="ck-per mono">{E(per().kcal)} {unit()}/100 g</span></Show>
    </div><button class="btn primary block" disabled={!canFinish()} onClick={finish}>{existing() ? "Save" : !draft.name.trim() ? "Name it first" : !draft.ingredients.length ? "Add ingredients" : !draft.cookedG ? "Weigh it when it's done" : p.forMeal ? (draft.eatNowG ? `Add ${draft.eatNowG} g to meal` : "Finish · to the fridge") : draft.eatNowG ? `Finish · eat ${draft.eatNowG} g` : "Finish · to the fridge"}</button></>}>
    <Show when={draft.ingredients.length}><Totals m={tot()} note={`${Math.round(raw())} g raw`} /></Show>
    <Show when={!existing() && !recipe() && !draft.ingredients.length && state.recipes.length}>
      <div class="lbl" style={{ "margin-top": "18px" }}>Cook again</div>
      <div class="list"><For each={state.recipes.slice(0, 4)}>{(r) => <button class="row tap" onClick={() => { resetDraft({ name: r.name, recipeId: r.id, ingredients: r.ingredients.map(copy), cookedG: r.yieldG, eatNowG: p.forMeal ? r.yieldG : undefined, saveRecipe: false }); setPicking(null); }}><span class="main">{r.name}<div class="sub">{r.ingredients.length} ingredients{r.yieldG ? ` · makes ${r.yieldG} g` : ""}</div></span></button>}</For></div>
    </Show>
    <Lines items={draft.ingredients}
      onChange={(i, e) => setDraft("ingredients", i, e)}
      onRemove={(i) => setDraft("ingredients", (l) => l.filter((_, j) => j !== i))}
      after={<Show when={picking() === "cook"} fallback={<button class="pk-add" onClick={() => setPicking("cook")}><Plus size={18} />Add ingredient</button>}><Picker target="cook" canClose={draft.ingredients.length > 0} /></Show>} />
    <Show when={existing() && eaten() > 0}><div class="muted" style={{ "font-size": "13px", "margin-top": "10px" }}>{Math.round(eaten())} g already eaten or thrown out. Changes apply to what's left.</div></Show>
    <Show when={existing()}><button class="bld-del" onClick={del}><Trash2 size={15} /> Delete cook</button></Show>
  </BuilderPanel>;
}
