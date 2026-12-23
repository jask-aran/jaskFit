import { useEditors } from "../editors";
import { createSheetSubmission } from "../submit";
import { state } from "../log";
import { type Cook as CookT } from "../../domain/types";
import { createMemo, onMount } from "solid-js";
import { cloneEntry, sumOf } from "../../domain/entry";
import { cookRemaining, grams } from "../../domain/calc";
import { sameJson } from "../../domain/parse";
import { mealAtTime, takeBack } from "../mealEditor";
import { back, close, logTime, open } from "../nav";
import { canFinishCook, cookName, createCookFlow, createCookPlan } from "../../machines/cook";
import { deleteEvent, putEvent, saveCook } from "../../store/store";
import { sure, toast } from "../../port";
import { fmt } from "../../domain/amount";

export const fmtDay = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });

export function cookModel(p: { cookId?: string; recipeId?: string; forMeal?: boolean }) {
  const { kitchen: { draft, setDraft, resetDraft }, meal: { captureMeal, mealAt } } = useEditors();
  const { busy, submit } = createSheetSubmission();
  const existing = state.events.find((e): e is CookT => e.kind === "cook" && e.id === p.cookId);
  const opened = state.recipes.find(r => r.id === (existing?.recipeId ?? p.recipeId));
  onMount(() => {
    if (existing) resetDraft({ kind: "cook", cook: existing });
    else if (opened) resetDraft({ kind: "recipe", recipe: opened });
    else resetDraft({ kind: "blank", serves: 4 });
  });
  const tot = createMemo(() => sumOf(draft.ingredients));
  const eaten = () => existing ? existing.cookedG - cookRemaining(existing, state.events) : 0;
  // A cook from a recipe that came out different can update the recipe.
  const changed = () => { const r = opened; return !!r && !sameJson(r.ingredients.map(i => ({ ...i, id: "" })), draft.ingredients.map(i => ({ ...cloneEntry(i), id: "" }))); };
  const eatMeal = () => p.forMeal ? mealAt() : mealAtTime(logTime());
  const plan = createCookPlan();
  const flow = createCookFlow(draft, {
    busy, taken: eaten, forMeal: p.forMeal, setWeight: g => setDraft("cookedG", g),
  });
  const { step, pad, raw, key, serves, goWeigh, previous, portion, eatN, setEatN } = flow;
  const weighNext = (skip: boolean) => {
    if (flow.weighNext(skip) === "save") return saveExisting();
  };
  function finish() {
    const input = flow.finish();
    if (!input) return;
    const target = p.forMeal ? captureMeal() : undefined;
    const command = plan(input, opened, target?.at ?? eatMeal());
    const { cook } = command, portions = eatN();
    return submit(() => saveCook(command, { recipe: opened }), result => {
      if (result) target?.committed(result.meal);
      if (p.forMeal) back(); else close();
      const rest = grams(cook.cookedG - (result?.item.amt ?? 0));
      toast(result ? `${cook.name}: ${portions} eaten, ${fmt(rest)} g to the fridge` : `${cook.name} → fridge`,
        result ? () => takeBack(result.meal.id, [result.item]) : undefined);
      resetDraft();
    });
  }
  function saveExisting() {
    const c = existing;
    if (!c || busy() || !canFinishCook(draft, eaten())) return;
    const command = plan({ ...draft, saveRecipe: false }, opened);
    return submit(() => saveCook(command, { cook: c }), () => { close(); toast("Cook updated"); });
  }
  const del = async () => {
    const c = existing;
    if (c && await sure(`Delete this cook of ${c.name}?`, "Delete")) return submit(() => deleteEvent(c), () => { close(); toast(`Deleted ${c.name}`, () => putEvent(c, "absent")); });
  };
  const closeAll = () => { if (!existing) resetDraft(); back(); };
  const addIng = () => { if (!busy()) open({ name: "add", target: "cook" }); };
  const title = () => step() === "weigh" ? "Weigh the food" : step() === "portions" ? cookName(draft) : existing ? "Cook" : "Cooking";
  const sub = () => step() === "weigh" ? `${fmt(raw())} g raw` : step() === "portions" ? `Cooked · ${fmtDay(draft.at)}` : fmtDay(existing?.at ?? draft.at);
  return { draft, setDraft, busy, existing, opened, tot, eaten, changed, eatMeal, flow, step, pad, key, serves, goWeigh, previous, portion, eatN, setEatN, weighNext, finish, saveExisting, del, closeAll, addIng, title, sub };
}
