import { useEditors } from "../editors";
import { createSheetSubmission } from "../submit";
import { createMemo, onMount } from "solid-js";
import { state } from "../log";
import { type Entry, type Meal as MealT } from "../../domain/types";
import { BANDS, addDays, bandOf, bandTime, dateKey, findMeal, mealAtOf, mealTitle, mealTotal, parseKey, uid } from "../../domain/calc";
import { mealAtTime, takeBack } from "../mealEditor";
import { close, logTime, open, today } from "../nav";
import { reportSaveError, sure, toast, type Action as MenuItem } from "../../port";
import { copy, zero } from "../../domain/entry";
import { sourceKey, usualAt } from "../../domain/quick";
import { isEstimate } from "../../domain/estimate";
import { deleteEvent, moveMeal, putEvent, putRecipe } from "../../store/store";

export function mealModel(p: { mealId?: string; items?: Entry[]; at?: number }) {
  const { addItems, mealAt, setMealAt, currentMeal } = useEditors().meal;
  const { busy, submit } = createSheetSubmission();
  onMount(() => {
    const saved = p.mealId ? state.events.find((e): e is MealT => e.kind === "meal" && e.id === p.mealId) : undefined;
    const at = saved ? mealAtOf(saved) : mealAtTime(p.at ?? logTime());
    setMealAt({ ...at, id: findMeal(state.events, at)?.id });
    if (p.items?.length) addItems(p.items).catch(reportSaveError);
  });
  const meal = createMemo(currentMeal);
  const items = () => meal()?.items ?? [];
  const tot = createMemo(() => meal() ? mealTotal(meal()!) : zero());
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const d = () => parseKey(mealAt().day);
  const dayLabel = () => d().toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
  // What you had at this meal the day before, not already in: one tap each, or all of it.
  const yesterday = createMemo(() => {
    const day = addDays(mealAt().day, -1), inMeal = new Set(items().map(sourceKey));
    return state.events.flatMap(ev => ev.kind === "meal" && dateKey(ev.at) === day && bandOf(ev.at).name === mealAt().band ? ev.items : [])
      .filter(e => !isEstimate(e) && !inMeal.has(sourceKey(e)));
  });
  const addAll = async () => {
    try {
      const entries = yesterday().map(copy), m = await addItems(entries);
      toast(`Yesterday's ${mealAt().band.toLowerCase()} added`, () => takeBack(m.id, entries));
    } catch (error) { reportSaveError(error); }
  };
  // Often at this meal: the foods and recipes you've had most at this band over the last eight weeks, not already in.
  const often = createMemo(() => usualAt(lib(), mealAt(), new Set([...items(), ...yesterday()].map(sourceKey))).slice(0, 3));
  const addNow = async (e: Entry) => {
    try {
      const entry = copy(e), m = await addItems([entry]);
      toast(`${e.name} added to ${mealAt().band}`, () => takeBack(m.id, [entry]));
    } catch (error) { reportSaveError(error); }
  };
  const moveTo = (band: string) => {
    const m = meal();
    if (!m || band === mealAt().band) return setMealAt({ day: mealAt().day, band });
    const at = bandTime(mealAt().day, band);
    return submit(() => moveMeal(m.id, at, m.at), () => { setMealAt({ day: mealAt().day, band, id: m.id }); toast(`Moved to ${band}`, () => moveMeal(m.id, m.at, at)); });
  };
  const again = () => {
    const m = meal();
    if (!m) return;
    const n: MealT = { id: uid(), kind: "meal", at: Date.now(), items: m.items.map(copy) };
    return submit(() => putEvent(n, "absent"), () => { close(); toast(`Logged ${mealTitle(n)} today`, () => deleteEvent(n)); });
  };
  const asRecipe = () => {
    const m = meal();
    if (!m) return;
    const r = { id: uid(), name: mealTitle(m), ingredients: m.items.map(copy) };
    return submit(() => putRecipe(r, "absent"), () => { close(); open({ name: "recipe", recipeId: r.id }); });
  };
  const del = async () => {
    const m = meal();
    if (m && await sure(`Delete ${mealAt().band.toLowerCase()} and the ${items().length === 1 ? "food" : `${items().length} foods`} in it?`, "Delete")) return submit(() => deleteEvent(m), () => { close(); toast(`${mealAt().band} deleted`, () => putEvent(m, "absent")); });
  };
  const menu = (): MenuItem[] => [
    ...(items().length ? [{ label: "Save as recipe", run: asRecipe }, { label: mealAt().day === today() ? "Log again now" : "Log again today", run: again }] : []),
    { label: "Cook something", run: () => open({ name: "cook", forMeal: true }) },
    ...BANDS.filter(b => b.name !== mealAt().band).map(b => ({ label: `Move to ${b.name}`, run: () => moveTo(b.name) })),
    ...(meal() ? [{ label: "Delete", danger: true, run: del }] : []),
  ];
  const from = (e: Entry) => isEstimate(e) ? e.name.startsWith("Estimated ") ? "" : "Estimate" : ({ recipe: "Recipe", cook: "Fridge", quick: "Quick add", food: "" })[e.src.kind];
  const add = (scan?: boolean) => { if (!busy()) open({ name: "add", target: "meal", scan }); };
  return { mealAt, busy, meal, items, tot, lib, dayLabel, yesterday, addAll, often, addNow, menu, from, add, moveTo, again, asRecipe, del };
}
