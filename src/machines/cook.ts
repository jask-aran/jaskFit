import { batch, createSignal } from "solid-js";
import { typeKey } from "../domain/amount";
import { uid } from "../domain/id";
import { grams, type CookPlan } from "../domain/fridge";
import type { MealAt } from "../domain/meals";
import { cloneEntry, rawG, weighed } from "../domain/entry";
import { nameOf } from "../domain/recipeName";
import type { Cook, Recipe } from "../domain/types";

// A picker edits the draft belonging to the editor below it. All entry
// points initialise it here, including a direct open from the sheet stack.
export type Start =
  | { kind: "blank"; serves?: number }
  | { kind: "recipe"; recipe: Recipe }
  | { kind: "cook"; cook: Cook }
  | { kind: "draft"; draft: CookDraft };
export type CookDraft = Pick<Cook, "at" | "name" | "recipeId" | "ingredients"> & {
  id?: string; cookedG?: number; serves?: number; saveRecipe: boolean;
  /** How many times the recipe this is. */ times?: number;
  /** The ingredient the next food put in replaces. */ swap?: string;
};
type Draft = CookDraft;

export function makeDraft(source: Start): Draft {
  switch (source.kind) {
    case "blank": return { at: Date.now(), name: "", ingredients: [], saveRecipe: true, serves: source.serves };
    case "recipe": {
      const r = source.recipe;
      return {
        at: Date.now(), name: r.name, recipeId: r.id, ingredients: r.ingredients.map(cloneEntry),
        cookedG: r.yieldG, serves: r.serves, saveRecipe: false,
      };
    }
    case "draft": return { ...source.draft, ingredients: source.draft.ingredients.map(cloneEntry), swap: undefined };
    case "cook": {
      const { id, at, name, recipeId, cookedG, serves, ingredients } = source.cook;
      return { id, at, name, recipeId, cookedG, serves, ingredients: ingredients.map(cloneEntry), saveRecipe: false };
    }
  }
}

/** Everything in it, what it makes and what it weighs, times over: a portion stays the same. */
export const scaleDraft = (d: CookDraft, by: number) => ({ ingredients: d.ingredients.map(e => ({ ...cloneEntry(e), amt: e.amt * by })), serves: Math.max(1, Math.round((d.serves ?? 1) * by)),
  cookedG: d.cookedG === undefined ? undefined : d.cookedG * by, times: (d.times ?? 1) * by });
export const canHalve = (d: Pick<CookDraft, "serves" | "ingredients">) => d.ingredients.length > 0 && (d.serves ?? 1) % 2 === 0;

/** A cook left unnamed is called by what's in it, as a recipe is. */
export const cookName = (d: Pick<Draft, "name" | "ingredients">) => d.name.trim() || nameOf(d.ingredients);

type CookInput = Draft & { eatNowG?: number };

function hasIngredients(draft: Draft) {
  return draft.ingredients.length > 0 &&
    draft.ingredients.every(i => Number.isFinite(i.amt) && i.amt > 0) &&
    (draft.serves === undefined || (Number.isFinite(draft.serves) && draft.serves > 0));
}

export function canFinishCook(draft: CookInput, taken = 0) {
  const { cookedG, eatNowG = 0 } = draft;
  return hasIngredients(draft) && Number.isFinite(taken) && taken >= 0 &&
    cookedG !== undefined && Number.isFinite(cookedG) && cookedG > 0 &&
    Number.isFinite(eatNowG) && eatNowG >= 0 && grams(cookedG - taken - eatNowG) >= 0;
}

type Stage =
  | { step: "cook"; portions: number }
  | { step: "weigh" | "portions"; portions: number; pad: string };

type Controls = {
  busy: () => boolean;
  taken: () => number;
  setWeight: (grams: number) => void;
  forMeal?: boolean;
};

// The pot's weight lives in the draft. The keypad only owns unconfirmed
// text. A blank field accepts the previous weight, but typing zero never
// silently accepts it. Only new cooks can allocate an immediate portion.
export function createCookFlow(draft: Draft, controls: Controls) {
  const [stage, setStage] = createSignal<Stage>({ step: "cook", portions: controls.forMeal ? 1 : 0 });
  const step = () => stage().step;
  const serves = () => draft.serves ?? 1;
  const eatN = () => Math.min(serves(), stage().portions);
  const portion = () => (draft.cookedG ?? 0) / serves();
  const raw = () => Math.round(rawG(draft.ingredients));
  const pad = () => { const s = stage(); return s.step === "cook" ? "" : s.pad; };
  const canWeigh = () => !controls.busy() && step() === "cook" && hasIngredients(draft);
  function goWeigh() {
    if (canWeigh()) setStage({ step: "weigh", pad: "", portions: eatN() });
  }
  function previous() {
    const s = stage();
    if (controls.busy() || s.step === "cook") return;
    setStage(s.step === "weigh" ? { step: "cook", portions: eatN() } : { ...s, step: "weigh" });
  }
  function key(k: string) {
    const s = stage();
    if (controls.busy() || s.step !== "weigh") return;
    setStage({ ...s, pad: typeKey(s.pad, k) });
  }
  const weight = (skip: boolean) => skip ? raw() : pad() === "" ? draft.cookedG : Number(pad());
  const canAdvance = (skip: boolean) => !controls.busy() && step() === "weigh" &&
    canFinishCook({ ...draft, cookedG: weight(skip) }, controls.taken());
  function weighNext(skip: boolean) {
    const cookedG = weight(skip);
    if (cookedG === undefined || !canAdvance(skip)) return;
    return batch(() => {
      controls.setWeight(cookedG);
      if (draft.id) return "save" as const;
      setStage({ step: "portions", pad: skip ? "" : pad(), portions: eatN() });
      return "portions" as const;
    });
  }
  function setEatN(n: number) {
    const s = stage();
    if (!controls.busy() && s.step === "portions" && Number.isFinite(n)) {
      setStage({ ...s, portions: Math.min(serves(), Math.max(0, n)) });
    }
  }
  function finish(): CookInput | undefined {
    if (controls.busy() || step() !== "portions" || draft.id) return;
    const eatNowG = eatN() ? grams(eatN() * portion()) : undefined;
    const input = { ...draft, eatNowG };
    if (canFinishCook(input)) return input;
  }
  return { step, serves, eatN, setEatN, portion, raw, pad, canWeigh, goWeigh, previous, key, canAdvance, weighNext, finish };
}

// An editor owns its ids. Retrying a partial hosted save never allocates
// another recipe, pot, meal or portion.
export function createCookPlan() {
  const potId = uid(), templateId = uid(), mealId = uid(), portionId = uid();
  return (draft: CookInput, source?: Recipe, at?: MealAt): CookPlan => {
    if (!canFinishCook(draft) || !draft.cookedG) throw new Error("Incomplete cook");
    const recipeId = draft.recipeId ?? (draft.saveRecipe ? templateId : undefined);
    const cook: Cook = {
      id: draft.id ?? potId, at: draft.at, kind: "cook", name: cookName(draft),
      recipeId, ingredients: draft.ingredients.map(cloneEntry), cookedG: draft.cookedG,
      ...(draft.serves ? { serves: draft.serves } : {}),
    };
    const template: Recipe | undefined = draft.saveRecipe && recipeId ? {
      ...source, id: recipeId, name: cook.name, ingredients: cook.ingredients.map(cloneEntry), yieldG: weighed(cook.ingredients, cook.cookedG) ? cook.cookedG : undefined,
      ...(draft.serves ? { serves: draft.serves } : {}),
    } : undefined;
    if (!draft.eatNowG) return { cook, template };
    if (draft.id || !at) throw new Error("Choose a meal for this portion");
    return { cook, template, portion: { at: { ...at }, grams: draft.eatNowG, mealId, itemId: portionId } };
  };
}
