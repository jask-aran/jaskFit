import { sure } from "../ui/sure";
import { numberField } from "../ui/NumberKeys";
import { For, Show, createEffect, createMemo, createSignal, onMount } from "solid-js";
import { haptic } from "@/components/ui/haptics";
import { Plus, ScanBarcode } from "lucide-solid";
import { state, putRecipe, deleteRecipe, saveScannedFood } from "../store/store";
import { byRecent, cookRemaining, ofGrams, uid } from "../domain/calc";
import { nameOf } from "../domain/recipeName";
import { loadFoodDb } from "../services/foods";
import { sumOf, rawG, cloneEntry, cookPer100, macrosOf, fromFood, fromRecipe, scale } from "../domain/entry";
import { fmt, portionG, potServes, round2 } from "../domain/amount";
import { sameJson } from "../domain/parse";
import { close, open, replace, logTime } from "../ctx";
import { createSheetSubmission } from "./submit";
import { Full, Seg, reportSaveError, toast } from "../ui/kit";
import { useEditors } from "./editors";
import { Btn, DropMenu, MoreButton, Ring, Stepper } from "../ui/food";
import { AddRow, Makeup, PaneName, PaneRow } from "../ui/kitchen";
import { mealAtTime } from "./mealDraft";
import IngredientList from "./IngredientList";
import { staples, type Starter } from "../domain/starters";
import type { Cook, Food, Recipe as R } from "../domain/types";

// A recipe (canvas B2, B6, B7): a name, its ingredients raw, and what it makes (servings, and optionally the cooked
// weight). The big number is a serving, or 100 g. You don't have to cook to make one; Cook it starts a pot from it.
const OFFERS = 8;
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
  // start: a starter, or what was here when it was closed without saving.
  const start = p.start;
  onMount(() => {
    resetDraft(opened ? { kind: "recipe", recipe: opened } : { kind: "blank", serves: 1 });
    if (start) { setDraft({ name: start.name, serves: start.serves, cookedG: start.yieldG }); setDraft("ingredients", start.ingredients.map(cloneEntry)); setYieldText(start.yieldG?.toString() ?? ""); }
    before = JSON.stringify(now());
  });
  const now = (): Starter => ({ name: draft.name, serves: draft.serves ?? 1, yieldG: draft.cookedG, ingredients: draft.ingredients.map(cloneEntry), foods: start?.foods ?? [] });
  let before = "";
  // Leaving with changes unsaved says so, and Undo opens it as it was.
  const leave = () => {
    const kept = now(), lost = JSON.stringify(kept) !== before && kept.ingredients.length > 0 && dirty();
    close();
    if (lost) toast(existing() ? "Changes not saved" : "Recipe not saved", () => open({ name: "recipe", recipeId: existing()?.id, start: kept }));
  };
  const recipeId = opened?.id ?? uid();
  const [per, setPer] = createSignal<"serving" | "100g">("serving");
  const tot = createMemo(() => sumOf(draft.ingredients));
  const yieldG = () => draft.cookedG || rawG(draft.ingredients) || 0;
  const shown = () => per() === "serving" ? scale(tot(), 1 / (draft.serves || 1)) : yieldG() ? cookPer100({ ingredients: draft.ingredients, cookedG: draft.cookedG }) : tot();
  const next = (): R => ({ id: recipeId, name: draft.name.trim() || nameOf(draft.ingredients), ingredients: draft.ingredients.map(cloneEntry), yieldG: draft.cookedG, serves: draft.serves });
  const dirty = () => { const o = existing(); return !o || invalidYield() || !sameJson(o, next()); };
  const ok = () => !busy() && draft.ingredients.length > 0 &&
    draft.ingredients.every(i => i.amt > 0 && Number.isFinite(i.amt)) &&
    !invalidYield();
  const save = (then?: "cook") => {
    if (!ok()) return;
    const old = existing(), r = next();
    return submit(async () => {
      // A starter's foods come into your ingredients with it.
      for (const f of p.start?.foods ?? []) if (r.ingredients.some(i => i.src.kind === "food" && i.src.id === f.id)) await saveScannedFood(f);
      await putRecipe(r, old ?? "absent");
    }, () => {
      setExisting(r); setDraft("name", r.name); before = JSON.stringify(now());
      toast(`${r.name} saved`);
      if (then) replace({ name: "cook", recipeId: r.id }); else if (!old) replace({ name: "recipe", recipeId: r.id });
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
  const del = async () => {
    const r = existing();
    if (r && await sure(`Delete the ${r.name} recipe?`, "Delete")) return submit(() => deleteRecipe(r.id, r), () => { close(); toast(`Deleted ${r.name}`, () => putRecipe(r, "absent")); });
  };
  const cooks = createMemo(() => opened ? state.events.filter((e): e is Cook => e.kind === "cook" && e.recipeId === opened.id && e.done !== false).map(c => ({ c, left: cookRemaining(c, state.events) })).sort((a, b) => b.c.at - a.c.at) : []);
  const cooked = () => opened ? state.events.filter((e) => e.kind === "cook" && e.recipeId === opened.id).length : 0;
  const sub = () => existing() ? [draft.serves ? `serves ${draft.serves}` : "", cooked() ? `cooked ${cooked()}×` : ""].filter(Boolean).join(" · ") : undefined;
  const addIng = (scan?: boolean) => { if (!busy()) open({ name: "add", target: "cook", scan }); };
  // A new recipe offers what you use most, then staples: a tap puts one in at its usual amount.
  const [db, setDb] = createSignal<Food[]>([]);
  createEffect(() => { if (!existing() && state.foods.length < OFFERS) loadFoodDb().then(setDb).catch(() => {}); });
  const offers = createMemo(() => { if (existing()) return []; const used = new Set(draft.ingredients.map(i => i.src.kind === "food" ? i.src.id : "")), seen = new Set<string>();
    return [...state.foods.slice().sort(byRecent(state.events)), ...staples(db())].filter(f => !used.has(f.id) && !seen.has(f.id) && !!seen.add(f.id)).slice(0, OFFERS); });
  const put = async (f: Food) => { haptic("confirm"); setDraft("ingredients", l => [...l, fromFood(f)]); if (!state.foods.some(x => x.id === f.id)) try { await saveScannedFood(f); } catch (error) { reportSaveError(error); } };
  const some = () => draft.ingredients.length > 0;

  return <Full title={existing() ? "Recipe" : "New recipe"} sub={sub()} onBack={leave} close={!existing()} pane class="wo kt"
    action={<Show when={existing()}><DropMenu label="Recipe actions" items={() => [{ label: "Delete recipe", danger: true, run: del }]} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></Show>}
    foot={<div class="wo-foot"><Show when={some()} fallback={<><Btn small onClick={() => addIng(true)}><ScanBarcode size={18} />Scan</Btn><Btn onClick={() => addIng()}>Add ingredient</Btn></>}>
      <Show when={existing() && !dirty()} fallback={<><Btn small onClick={() => save()} disabled={!ok()}>Save</Btn><Btn onClick={() => save("cook")} disabled={!ok()}>Save and cook</Btn></>}><Btn small onClick={addTo}>Add to {mealAtTime(logTime()).band}</Btn><Btn onClick={cookIt}>Cook it</Btn></Show></Show></div>}>
    <section class="pn-sec"><PaneName label="Recipe name" value={draft.name} placeholder={nameOf(draft.ingredients) || undefined} onInput={(v) => setDraft("name", v)} />
      <Show when={some()}><Makeup kcal={shown().kcal} m={shown()}><Seg label="Per" value={per()} onChange={setPer} options={[{ v: "serving", label: "serving" }, { v: "100g", label: "100 g" }]} /></Makeup>
        <div class="pn-tiles rc-makes"><div class="pn-tile"><span class="lbl">Serves</span><Stepper label="servings" value={draft.serves ?? 1} onChange={(n) => setDraft("serves", Math.max(1, n))} /></div>
          <label class="pn-tile"><span class="lbl">Cooked weight</span><span class="rc-g"><input {...numberField()} aria-label="Cooked weight" placeholder={fmt(rawG(draft.ingredients) || 0)} value={yieldText()} onInput={(e) => changeYield(e.currentTarget.value)} /><small class="mono">g</small></span></label></div></Show></section>
    <section class="pn-sec"><Show when={some()}><span class="lbl">Ingredients · {draft.ingredients.length}</span><IngredientList /><AddRow onClick={() => addIng()}>Add ingredient</AddRow></Show>
      <Show when={offers().length}><div class="kn-staples"><For each={offers()}>{(f) => <button aria-label={`Put in ${f.name}`} onClick={() => put(f)}><Ring m={macrosOf(fromFood(f))} /><span>{f.name}</span><Plus aria-hidden="true" /></button>}</For></div></Show></section>
    {/* Each cook of it is its own pot, with its own figures. */}
    <Show when={cooks().length}><section class="pn-sec"><span class="lbl">Cooks · {cooks().length}</span>
      <For each={cooks().slice(0, 5)}>{({ c, left }) => { const g = () => portionG(c, state.recipes) ?? c.cookedG, one = () => ofGrams(cookPer100(c), g());
        return <PaneRow name={new Date(c.at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} sub={left > 0 ? `${round2(left / g())} of ${potServes(c, state.recipes) ?? 1} in the fridge` : "finished"} kcal={one().kcal} m={one()}
          onClick={() => open(left > 0 ? { name: "eatCook", cookId: c.id } : { name: "cook", cookId: c.id })} />; }}</For></section></Show>
  </Full>;
}
