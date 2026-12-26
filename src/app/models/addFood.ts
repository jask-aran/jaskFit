import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { useEditors } from "../editors";
import { state } from "../log";
import { matches, queryOf } from "../../domain/foodSearch";
import { byRecent, fridge } from "../../domain/calc";
import { amountText, potEntry } from "../../domain/amount";
import { staples } from "../../domain/starters";
import { FEW } from "./ingredients";
import { excludedRecipes } from "../../domain/recipes";
import { type Entry, type Food, type Recipe } from "../../domain/types";
import { fromFood, fromRecipe } from "../../domain/entry";
import { loadFoodDb } from "../../services/foods";
import { lookupProduct } from "../../services/products";
import { haptic, reportSaveError, toast } from "../../port";
import { saveScannedFood } from "../../store/store";
import { takeBack } from "../mealEditor";
import { backToEditor, open } from "../nav";

export type Pick = { pot?: ReturnType<typeof fridge>[number]; key: string; name: string; label?: string; sub?: string; entry: () => Entry; food?: Food; inList?: boolean };

export function addFoodModel(p: { target: "meal" | "cook"; scan?: boolean; swap?: string }) {
  const forMeal = p.target === "meal", srcId = (e: Entry) => e.src.kind === "quick" ? e.id : e.src.id;
  const { active, meal: { mealAt, setMealAt, captureMeal, addItems }, kitchen: { draft: cookDraft, setDraft, putIn } } = useEditors();
  // Replacing an ingredient: others like it are looked up already, by the first word of its name.
  const swapping = p.swap ? cookDraft.ingredients.find(e => e.id === p.swap) : undefined;
  if (swapping) setDraft("swap", swapping.id);
  const [q, setQ] = createSignal(swapping?.name.split(",")[0].trim() ?? "");
  const [scanning, setScanning] = createSignal(!!p.scan);
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const ql = () => q().trim().toLowerCase();
  const query = createMemo(() => queryOf(q()));
  const has = (s: string) => matches(s, query());
  const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short" });
  // The fridge as the Kitchen lists it, the oldest first; the ring puts a portion in this meal, a tap chooses how much.
  const pots = createMemo<Pick[]>(() => forMeal ? fridge(state.events).filter(x => has(x.cook.name)).sort((a, b) => a.cook.at - b.cook.at).map(pot => ({ key: pot.cook.id, name: pot.cook.name, label: `${pot.cook.name} · ${day(pot.cook.at)}`, sub: "", entry: () => potEntry(pot.cook, lib()), pot })) : []);
  const excluded = createMemo(() => excludedRecipes(state.recipes, forMeal ? undefined : cookDraft.recipeId));
  // What replaces an ingredient goes in at the same weight.
  const inPlace = (e: Entry): Entry => swapping && swapping.base === e.base && e.base !== "serving" ? { ...e, amt: swapping.amt, unit: undefined, unitAmt: undefined } : e;
  const recipeRow = (r: Recipe): Pick => ({ key: r.id, name: r.name, entry: () => inPlace(fromRecipe(r)),
    sub: r.serves ? `Serves ${r.serves} · 1 serving` : `${r.ingredients.length} ingredient${r.ingredients.length === 1 ? "" : "s"}` });
  const recipes = createMemo(() => state.recipes.filter(r => !excluded().has(r.id) && has(r.name)).sort(byRecent(state.events)).map(recipeRow));
  // A food that's in the recipe already is that ingredient, at its amount there: a tap changes it, never adds another.
  const foodRow = (f: Food): Pick => { const there = forMeal || swapping ? undefined : cookDraft.ingredients.find(e => srcId(e) === f.id); return there ? { ...inRecipe(there), key: f.id } : newRow(f); };
  const inRecipe = (e: Entry): Pick => ({ key: e.id, name: e.name, sub: amountText(e, lib()), entry: () => e, inList: true });
  const newRow = (f: Food): Pick => ({ key: f.id, name: f.name, food: f, entry: () => inPlace(fromFood(f)),
    sub: [f.brand, amountText(inPlace(fromFood(f)), lib())].filter(Boolean).join(" · ") });
  const foods = createMemo(() => state.foods.filter(f => !(swapping && srcId(swapping) === f.id) && has(`${f.name} ${f.brand ?? ""}`)).sort(byRecent(state.events)).map(foodRow));
  // Common foods once you type, leaving out the ones you already saved.
  const [db, setDb] = createSignal<Food[]>([]);
  const few = forMeal && state.foods.length < FEW;
  createEffect(() => { if (ql() || few) loadFoodDb().then(setDb).catch(() => {}); });
  const savedFoods = createMemo(() => new Set(state.foods.map(f => f.id)));
  // With little of your own yet, some common foods to start from. They're picked once, and stay put as you add them.
  const offered = createMemo<Food[]>((was) => was.length || !few || !db().length ? was : staples(db()).filter(f => !savedFoods().has(f.id)).slice(0, FEW - 2), []);
  const inList = createMemo<Pick[]>(() => forMeal ? [] : cookDraft.ingredients.map(inRecipe));
  // What you've put in a recipe or a pot before: what a new one is likely to need, unlike what you ate last.
  const cookedWith = createMemo(() => new Set(forMeal ? [] : [...state.recipes, ...state.events.filter(e => e.kind === "cook")].flatMap(r => r.ingredients.map(srcId))));
  // Ticks: what went in on this trip (a meal), or what's already in the recipe.
  const [added, setAdded] = createSignal<string[]>([]);
  const done = (x: Pick) => !swapping && (x.inList || added().includes(x.key) || (!forMeal && cookDraft.ingredients.some(e => srcId(e) === x.key)));
  const unAdd = (key: string) => setAdded(l => { const i = l.lastIndexOf(key); return i < 0 ? l : [...l.slice(0, i), ...l.slice(i + 1)]; });
  const saveGeneric = async (food?: Food) => { if (food && food.id.startsWith("gen-") && !savedFoods().has(food.id)) await saveScannedFood(food); };
  // A ring tap is a finished decision: it lands even if the screen is left before a common food's first save ends.
  async function put(e: Entry, food?: Food) {
    const key = srcId(e);
    setAdded(l => [...l, key]);
    if (!forMeal) {
      if (putIn([e])) { haptic("confirm"); backToEditor(); }
      return saveGeneric(food);
    }
    try {
      const target = captureMeal();
      await saveGeneric(food);
      const meal = await addItems([e], target);
      toast(`${e.name} added to ${target.at.band}`, async () => { await takeBack(meal.id, [e]); unAdd(key); });
    } catch (error) { unAdd(key); reportSaveError(error); }
  }
  const quickPut = (x: Pick) => { if (x.inList) return editInList(x); put(x.entry(), x.food).catch(reportSaveError); };
  const openAmount = async (x: Pick) => {
    if (x.inList) return editInList(x);
    if (swapping) return quickPut(x);
    await saveGeneric(x.food);
    if (active()) open({ name: "amount", entry: x.entry(), target: p.target });
  };
  // What a barcode turned up is kept, as any scanned food is, and opens How much.
  const scanned = async (f: Food) => { const saved = await saveScannedFood(f); if (!active()) return; setScanning(false); open({ name: "amount", entry: newRow(saved).entry(), target: p.target }); };
  // A barcode the camera read: one you have, one the shared list knows, or its own screen to fill in. The last one read wins.
  const [looking, setLooking] = createSignal<string>();
  let ask: AbortController | undefined;
  const quit = () => { ask?.abort(); setLooking(undefined); };
  onCleanup(() => ask?.abort());
  const setScan = (on: boolean) => { quit(); setScanning(on); };
  const barcode = async (code: string) => {
    quit(); const mine = ask = new AbortController(); setLooking(code);
    const found = state.foods.find(f => f.barcode === code) ?? await lookupProduct(code, mine.signal).catch(() => null);
    if (mine.signal.aborted) return;
    setLooking(undefined); return found ? scanned(found) : custom(code);
  };
  // What no list has, or a barcode nobody knows: its own screen.
  const custom = (barcode?: string) => { setScan(false); open({ name: "food", barcode, name0: barcode ? undefined : q().trim() || undefined, then: p.target }); };
  const editInList = (x: Pick) => open({ name: "amount", entry: x.entry(), target: "cook", editing: true });
  return { swapping, forMeal, q, setQ, scanning, mealAt, setMealAt, cookDraft, lib, ql, pots, recipes, foodRow, foods, db, savedFoods, offered, inList, cookedWith, done, quickPut, openAmount, scanned, custom, looking, barcode, setScan };
}
