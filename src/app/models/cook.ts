import { useEditors } from "../editors";
import { createSheetSubmission } from "../submit";
import { state } from "../log";
import { type Cook as CookT, type Entry } from "../../domain/types";
import { createEffect, createMemo, createSignal, onMount, untrack } from "solid-js";
import { cloneEntry, sumOf } from "../../domain/entry";
import { cookRemaining, grams } from "../../domain/calc";
import { sameJson } from "../../domain/parse";
import { mealAtTime, takeBack } from "../mealEditor";
import { back, close, logTime, open } from "../nav";
import { keepGoing, offStove, stove } from "../stove";
import { uid } from "../../domain/id";
import { canFinishCook, type CookDraft, cookName, createCookFlow, createCookPlan } from "../../machines/cook";
import { deleteEvent, putEvent, saveCook } from "../../store/store";
import { haptic, sure, toast } from "../../port";
import { fmt } from "../../domain/amount";

export const fmtDay = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });

export function cookModel(p: { cookId?: string; recipeId?: string; forMeal?: boolean; stove?: string; start?: CookDraft }) {
  const { kitchen: { draft, setDraft, resetDraft, scaleBy }, meal: { captureMeal, mealAt } } = useEditors();
  const { busy, submit } = createSheetSubmission();
  const existing = state.events.find((e): e is CookT => e.kind === "cook" && e.id === p.cookId);
  // One still going is picked up where it was left, from the fridge or from its recipe.
  const going = existing ? undefined : stove().find(g => p.stove ? g.id === p.stove : !!p.recipeId && g.draft.recipeId === p.recipeId);
  const opened = state.recipes.find(r => r.id === (existing?.recipeId ?? going?.draft.recipeId ?? p.recipeId));
  onMount(() => {
    if (going) resetDraft({ kind: "draft", draft: going.draft });
    else if (existing) resetDraft({ kind: "cook", cook: existing });
    else if (opened) resetDraft({ kind: "recipe", recipe: opened });
    else resetDraft({ kind: "blank", serves: 4 });
    before = asIs();
    if (p.start) resetDraft({ kind: "draft", draft: p.start });
    setReady(true);
  });
  // A new cook is kept as it's changed, so leaving it, or shutting the app, never loses the pot you're standing over.
  // One only looked at isn't.
  const stoveId = going?.id ?? uid();
  let before = "";
  const [ready, setReady] = createSignal(false);
  const kept = (): CookDraft => ({ ...draft, swap: undefined, ingredients: draft.ingredients.map(cloneEntry) });
  const asIs = () => { const { name, serves, cookedG, ingredients } = kept(); return JSON.stringify([name, serves, cookedG, ingredients]); };
  createEffect(() => {
    if (!ready() || existing) return;
    const now = asIs();
    untrack(() => { if (!draft.ingredients.length) offStove(stoveId); else if (going || now !== before) keepGoing({ id: stoveId, draft: kept() }); });
  });
  const tot = createMemo(() => sumOf(draft.ingredients));
  const eaten = () => existing ? existing.cookedG - cookRemaining(existing, state.events) : 0;
  // A cook from a recipe that came out different can update the recipe.
  const changed = () => { const r = opened; return !!r && !sameJson(r.ingredients.map(i => ({ ...cloneEntry(i), amt: i.amt * (draft.times ?? 1), id: "" })), draft.ingredients.map(i => ({ ...cloneEntry(i), id: "" }))); };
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
      setReady(false); offStove(stoveId); haptic(p.forMeal ? "confirm" : "saved");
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
    return submit(() => saveCook(command, { cook: c }), () => { haptic("confirm"); close(); toast("Cook updated"); });
  }
  const del = async () => {
    const c = existing;
    if (c && await sure(`Delete this cook of ${c.name}?`, "Delete")) return submit(() => deleteEvent(c), () => { close(); toast(`Deleted ${c.name}`, () => putEvent(c, "absent")); });
  };
  // Leaving a saved cook with changes says so, and Undo opens it as it was. A new one is still there, in the fridge.
  const closeAll = () => {
    const start = kept(), lost = !!existing && asIs() !== before && start.ingredients.length > 0;
    setReady(false); if (!existing) resetDraft(); back();
    if (lost) toast("Changes not saved", () => open({ name: "cook", cookId: existing!.id, start }));
  };
  const discard = () => {
    const g = { id: stoveId, draft: kept() }, name = cookName(draft);
    setReady(false); offStove(stoveId); resetDraft(); back();
    toast(`Discarded ${name}`, () => { keepGoing(g); open({ name: "cook", stove: g.id }); });
  };
  // What the recipe says of an ingredient, where this cook has gone its own way.
  const planned = (e: Entry): { of: Entry } | "added" | undefined => {
    if (!opened || existing) return undefined;
    const r = opened.ingredients.find(i => i.id === e.id); if (!r) return "added";
    const of = { ...r, amt: r.amt * (draft.times ?? 1) };
    return JSON.stringify(of.src) === JSON.stringify(e.src) && Math.abs(of.amt - e.amt) < 0.01 ? undefined : { of };
  };
  const addIng = () => { setDraft("swap", undefined); if (!busy()) open({ name: "add", target: "cook" }); };
  const title = () => step() === "weigh" ? "Weigh the food" : step() === "portions" ? cookName(draft) : existing ? "Cook" : "Cooking";
  const sub = () => step() === "weigh" ? `${fmt(raw())} g raw` : step() === "portions" ? `Cooked · ${fmtDay(draft.at)}` : fmtDay(existing?.at ?? draft.at);
  return { draft, setDraft, busy, existing, opened, tot, eaten, changed, eatMeal, flow, step, pad, key, serves, goWeigh, previous, portion, eatN, setEatN, weighNext, finish, saveExisting, del, closeAll, discard, planned, scaleBy, addIng, title, sub };
}
