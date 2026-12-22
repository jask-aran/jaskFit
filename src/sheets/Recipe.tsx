import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import { state, putRecipe, deleteRecipe, saveScannedFood } from "../store/store";
import { uid } from "../domain/calc";
import { sumOf, rawG, cloneEntry, cookPer100, macrosOf, fromRecipe, scale } from "../domain/entry";
import { amountText } from "../domain/amount";
import { sameJson } from "../domain/parse";
import { close, open, replace, logTime } from "../ctx";
import { createSheetSubmission } from "./submit";
import { Full, Seg, toast } from "../ui/kit";
import { useEditors } from "./editors";
import { Btn, DropMenu, MoreButton, Stepper } from "../ui/food";
import { AddRow, Makeup, PaneName, PaneRow } from "../ui/kitchen";
import { mealAtTime } from "./mealDraft";
import type { Starter } from "../domain/starters";
import type { Recipe as R } from "../domain/types";

// A recipe (canvas B2, B6, B7): a name, its ingredients raw, and what it makes (servings, and optionally the cooked
// weight). The big number is a serving, or 100 g. You don't have to cook to make one; Cook it starts a pot from it.
export default function Recipe(p: { recipeId?: string; start?: Starter }) {
  const { draft, setDraft, resetDraft } = useEditors().kitchen;
  const { busy, submit } = createSheetSubmission();
  // A live lookup is not the version used to build this draft. Advance
  // the expected revision only after this editor has saved successfully.
  const opened = state.recipes.find(r => r.id === p.recipeId);
  const [existing, setExisting] = createSignal(opened);
  const [yieldText, setYieldText] = createSignal(opened?.yieldG?.toString() ?? "");
  const invalidYield = () => yieldText() !== "" && !(Number.isFinite(Number(yieldText())) && Number(yieldText()) > 0);
  function changeYield(value: string) {
    setYieldText(value);
    setDraft("cookedG", value === "" || invalidYield() ? undefined : Number(value));
  }
  onMount(() => {
    resetDraft(opened ? { kind: "recipe", recipe: opened } : { kind: "blank", serves: p.start?.serves ?? 1 });
    if (!opened && p.start) { setDraft("name", p.start.name); setDraft("ingredients", p.start.ingredients.map(cloneEntry)); }
  });
  const recipeId = opened?.id ?? uid();
  const [per, setPer] = createSignal<"serving" | "100g">("serving");
  const tot = createMemo(() => sumOf(draft.ingredients));
  const yieldG = () => draft.cookedG || rawG(draft.ingredients) || 0;
  const shown = () => per() === "serving" ? scale(tot(), 1 / (draft.serves || 1)) : yieldG() ? cookPer100({ ingredients: draft.ingredients, cookedG: draft.cookedG }) : tot();
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const next = (): R => ({ id: recipeId, name: draft.name.trim(), ingredients: draft.ingredients.map(cloneEntry), yieldG: draft.cookedG, serves: draft.serves });
  const dirty = () => { const o = existing(); return !o || invalidYield() || !sameJson(o, next()); };
  const ok = () => !busy() && !!draft.name.trim() && draft.ingredients.length > 0 &&
    draft.ingredients.every(i => i.amt > 0 && Number.isFinite(i.amt)) &&
    !invalidYield();
  const save = () => {
    if (!ok()) return;
    const old = existing(), r = next();
    return submit(async () => {
      // A starter's foods come into your ingredients with it.
      for (const f of p.start?.foods ?? []) if (r.ingredients.some(i => i.src.kind === "food" && i.src.id === f.id)) await saveScannedFood(f);
      await putRecipe(r, old ?? "absent");
    }, () => {
      setExisting(r);
      toast(`${r.name} saved`);
      if (!old) replace({ name: "recipe", recipeId: r.id });
    });
  };
  function savedRecipe() {
    const r = existing();
    if (r && !sameJson(state.recipes.find(candidate => candidate.id === r.id), r)) {
      toast("This recipe has changed. Reopen it before continuing.");
      return;
    }
    return r;
  }
  const cookIt = () => { const r = savedRecipe(); if (r) replace({ name: "cook", recipeId: r.id }); };
  const addTo = () => { const r = savedRecipe(); if (r) open({ name: "amount", entry: fromRecipe(r), target: "log" }); };
  const del = () => {
    const r = existing();
    if (r) return submit(() => deleteRecipe(r.id, r), () => { close(); toast(`Deleted ${r.name}`, () => putRecipe(r, "absent")); });
  };
  const cooked = () => opened ? state.events.filter((e) => e.kind === "cook" && e.recipeId === opened.id).length : 0;
  const sub = () => existing() ? [draft.serves ? `serves ${draft.serves}` : "", cooked() ? `cooked ${cooked()}×` : ""].filter(Boolean).join(" · ") : undefined;
  const addIng = () => { if (!busy()) open({ name: "add", target: "cook" }); };

  return <Full title={existing() ? "Recipe" : "New recipe"} sub={sub()} onBack={close} close={!existing()} pane class="wo kt"
    action={<Show when={existing()}><DropMenu label="Recipe actions" items={() => [{ label: "Cook it", run: cookIt }, { label: "Delete recipe", danger: true, run: del }]} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></Show>}
    foot={<div class="wo-foot"><Show when={existing() && !dirty()} fallback={<Btn onClick={save} disabled={!ok()}>Save</Btn>}><Btn small onClick={cookIt}>Cook it</Btn><Btn onClick={addTo}>Add to {mealAtTime(logTime()).band}</Btn></Show></div>}>
    <section class="pn-sec"><PaneName label="Recipe name" value={draft.name} onInput={(v) => setDraft("name", v)} />
      <Makeup kcal={shown().kcal} m={shown()}><Seg label="Per" value={per()} onChange={setPer} options={[{ v: "serving", label: "serving" }, { v: "100g", label: "100 g" }]} /></Makeup></section>
    <section class="pn-sec"><span class="lbl">Ingredients · {draft.ingredients.length}</span>
      <For each={draft.ingredients}>{(e) => <PaneRow name={e.name} sub={amountText(e, lib())} kcal={macrosOf(e).kcal} m={macrosOf(e)} label={`${e.name}, ${amountText(e, lib())}`}
        onClick={() => open({ name: "amount", entry: e, target: "cook", editing: true })} />}</For>
      <AddRow onClick={addIng}>Add ingredient</AddRow></section>
    <section class="pn-sec"><span class="lbl">Makes</span>
      <div class="fline"><span>Serves</span><Stepper label="servings" value={draft.serves ?? 1} onChange={(n) => setDraft("serves", Math.max(1, n))} /></div>
      <label class="fline"><span>Cooked weight</span>
        <input class="quiet" inputmode="decimal" aria-label="Cooked weight" placeholder="optional" value={yieldText()} onInput={(e) => changeYield(e.currentTarget.value)} />
        <Show when={draft.cookedG}><span class="muted">g</span></Show></label></section>
  </Full>;
}
