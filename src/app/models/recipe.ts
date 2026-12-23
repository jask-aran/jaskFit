import { useEditors } from "../editors";
import { createSheetSubmission } from "../submit";
import { state } from "../log";
import { createEffect, createMemo, createSignal, onMount } from "solid-js";
import { cloneEntry, cookPer100, fromFood, fromRecipe, rawG, scale, sumOf } from "../../domain/entry";
import { staples, type Starter } from "../../domain/starters";
import { close, open, replace } from "../nav";
import { haptic, reportSaveError, sure, toast } from "../../port";
import { byRecent, cookRemaining, uid } from "../../domain/calc";
import { type Cook, type Food, type Recipe as R } from "../../domain/types";
import { nameOf } from "../../domain/recipeName";
import { sameJson } from "../../domain/parse";
import { deleteRecipe, putRecipe, saveScannedFood } from "../../store/store";
import { loadFoodDb } from "../../services/foods";

// A recipe (canvas B2, B6, B7): a name, its ingredients raw, and what it makes (servings, and optionally the cooked
// weight). The big number is a serving, or 100 g. You don't have to cook to make one; Cook it starts a pot from it.
export const OFFERS = 8;

export function recipeModel(p: { recipeId?: string; start?: Starter }) {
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
  return { draft, setDraft, existing, yieldText, changeYield, leave, per, setPer, shown, dirty, ok, save, cookIt, addTo, del, cooks, sub, addIng, offers, put, some };
}
