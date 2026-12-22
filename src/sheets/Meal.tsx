import { Button } from "@/components/ui/controls";
import { For, Show, createMemo, onMount } from "solid-js";
import { state, putEvent, deleteEvent, putRecipe, moveMeal } from "../store/store";
import { BANDS, bandOf, bandTime, dateKey, findMeal, mealAtOf, mealTotal, mealTitle, parseKey, uid, addDays } from "../domain/calc";
import { copy, fromFood, fromRecipe, macrosOf, zero } from "../domain/entry";
import { amountText } from "../domain/amount";
import { close, open, E, unit, logTime, today } from "../ctx";
import { createSheetSubmission } from "./submit";
import { Full, toast, reportSaveError } from "../ui/kit";
import { DropMenu, MoreButton, RingPlus, type MenuItem } from "../ui/food";
import { AddRow, Discs, Figure, PaneRow } from "../ui/kitchen";
import { useEditors } from "./editors";
import { mealAtTime, takeBack } from "./mealDraft";
import type { Entry, Meal as MealT } from "../domain/types";

// A meal (canvas 3 · Meal): Breakfast, Lunch, Snack or Dinner of a day. What's in it, each food with its amount and
// energy; tap one to change how much. It saves as you go: Add food writes straight in, so there is nothing to commit.
// Under it, what you often have at this meal, one tap each.
export default function Meal(p: { mealId?: string; items?: Entry[]; at?: number }) {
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
  const keyOf = (e: Entry) => e.src.kind === "quick" ? `q:${e.name}` : e.src.id;
  const yesterday = createMemo(() => {
    const day = addDays(mealAt().day, -1), inMeal = new Set(items().map(keyOf));
    return state.events.flatMap(ev => ev.kind === "meal" && dateKey(ev.at) === day && bandOf(ev.at).name === mealAt().band ? ev.items : [])
      .filter(e => !inMeal.has(keyOf(e)));
  });
  const addAll = async () => {
    try {
      const entries = yesterday().map(copy), m = await addItems(entries);
      toast(`Yesterday's ${mealAt().band.toLowerCase()} added`, () => takeBack(m.id, entries));
    } catch (error) { reportSaveError(error); }
  };
  // Often at this meal: the foods and recipes you've had most at this band over the last eight weeks, not already in.
  const often = createMemo(() => {
    const since = addDays(mealAt().day, -56), count = new Map<string, { n: number; e: Entry }>();
    for (const ev of state.events) {
      if (ev.kind !== "meal" || bandOf(ev.at).name !== mealAt().band || dateKey(ev.at) < since) continue;
      for (const it of ev.items) if (it.src.kind === "food" || it.src.kind === "recipe") {
        const k = it.src.id, c = count.get(k);
        count.set(k, { n: (c?.n ?? 0) + 1, e: it });
      }
    }
    const inMeal = new Set([...items(), ...yesterday()].map(keyOf));
    return [...count.entries()].filter(([k]) => !inMeal.has(k)).sort((a, b) => b[1].n - a[1].n).slice(0, 3).flatMap(([k, { e }]) => {
      const f = state.foods.find(x => x.id === k), r = state.recipes.find(x => x.id === k);
      // The amount you usually have, at today's label.
      const fresh = f ? { ...fromFood(f), amt: e.amt, unit: e.unit, unitAmt: e.unitAmt } : r ? fromRecipe(r) : undefined;
      return fresh ? [fresh] : [];
    });
  });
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
  const del = () => {
    const m = meal();
    if (m) return submit(() => deleteEvent(m), () => { close(); toast(`${mealAt().band} deleted`, () => putEvent(m, "absent")); });
  };
  const menu = (): MenuItem[] => [
    ...(items().length ? [{ label: "Save as recipe", run: asRecipe }, { label: mealAt().day === today() ? "Log again now" : "Log again today", run: again }] : []),
    { label: "Cook something", run: () => open({ name: "cook", forMeal: true }) },
    ...BANDS.filter(b => b.name !== mealAt().band).map(b => ({ label: `Move to ${b.name}`, run: () => moveTo(b.name) })),
    ...(meal() ? [{ label: "Delete", danger: true, run: del }] : []),
  ];

  const from = (e: Entry) => ({ recipe: "Recipe", cook: "Fridge", quick: "Quick add", food: "" })[e.src.kind];
  // One you could add: a tap opens How much, its ring adds it as it was.
  const offer = (e: Entry) => <PaneRow name={e.name} sub={amountText(e, lib())} kcal={macrosOf(e).kcal} m={macrosOf(e)} label={e.name}
    onClick={() => open({ name: "amount", entry: copy(e), target: "meal" })} end={<RingPlus m={macrosOf(e)} label={`Add ${e.name}`} onClick={() => addNow(e)} />} />;
  return <Full title={mealAt().band} sub={dayLabel()} onBack={close} pane class="wo kt"
    action={<DropMenu label="Meal actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} />}>
    <section class="pn-sec"><Figure n={E(tot().kcal)} /><Discs m={tot()} /></section>
    <section class="pn-sec"><span class="lbl">Food · {items().length}</span>
      <For each={items()}>{(e) => <PaneRow name={e.name} sub={[amountText(e, lib()), from(e)].filter(Boolean).join(" · ")} kcal={macrosOf(e).kcal} m={macrosOf(e)} label={`${e.name}, ${amountText(e, lib())}`}
        onClick={() => { if (!busy()) open({ name: "amount", entry: e, target: "meal", editing: true }); }} />}</For>
      <AddRow onClick={() => { if (!busy()) open({ name: "add", target: "meal" }); }}>Add food</AddRow></section>
    <Show when={yesterday().length}><section class="pn-sec"><div class="kt-head"><span class="lbl">Yesterday</span><Show when={yesterday().length > 1}><Button variant="ghost" size="sm" onClick={addAll}>Add all</Button></Show></div>
      <For each={yesterday()}>{offer}</For></section></Show>
    <Show when={often().length}><section class="pn-sec"><span class="lbl">Often at {mealAt().band.toLowerCase()}</span><For each={often()}>{offer}</For></section></Show>
  </Full>;
}
