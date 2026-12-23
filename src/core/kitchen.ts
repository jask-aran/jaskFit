import { cookPer100, ofGrams } from "../domain/calc";
import { starters } from "../domain/starters";
import { BANDS, bandOf } from "../domain/meals";
import { keepGoing, offStove, stove } from "../app/stove";
import { deleteRecipeAsking, duplicateRecipe } from "../app/recipeActs";
import { cookName } from "../machines/cook";
import { toast } from "../port";
import { fromRecipe, macrosOf, sumOf } from "../domain/entry";
import { amountText, portionG, potEntry, potServes, takenText, unitLabel } from "../domain/amount";
import type { Sheet } from "../machines/app";
import { state } from "../app/log";
import { logTime, open } from "../app/nav";
import { mealAtTime } from "../app/mealEditor";
import { eatPortion } from "../app/oneTap";
import { kitchenModel, type Pot } from "../app/models/kitchen";
import { eatCookModel } from "../app/models/pot";
import { reconcileModel } from "../app/models/small";
import { act, int, lib, macros, maybe, num, one, orUndefined, str } from "./contract";

type Of<N extends Sheet["name"]> = Extract<Sheet, { name: N }>;
export const BAND = one(...BANDS.map(b => b.name));
/** A pot as a row. of and left are in portions, when it has them; takes is what one tap would eat. */
export const potOf = (it: Pick<Pot, "cook" | "left" | "ageDays">) => { const c = it.cook, of = potServes(c, state.recipes), g = portionG(c, state.recipes) ?? c.cookedG;
  return { id: c.id, name: c.name, cookedAt: c.at, ageDays: it.ageDays, recipeId: c.recipeId && state.recipes.some(r => r.id === c.recipeId) ? c.recipeId : null, leftG: it.left, cookedG: c.cookedG, of: of ?? null, left: of ? it.left / g : null, leftKcal: ofGrams(cookPer100(c), it.left).kcal, portionKcal: of ? ofGrams(cookPer100(c), g).kcal : null, takes: macros(macrosOf(potEntry(c, lib()))) }; };
export type PotShown = ReturnType<typeof potOf>;

export const fridge = () => {
  const m = kitchenModel();
  return { show: () => ({ cooking: stove().map(({ id, draft }) => ({ id, name: cookName(draft), since: draft.at, ingredients: draft.ingredients.length, ...macros(sumOf(draft.ingredients)) })), portions: m.ready(), kcal: m.all(), pots: m.pots().map(potOf), finished: m.over().map(x => ({ ...potOf(x), at: x.at })) }),
    acts: { eat: act({ pot: str }, ({ pot }) => { const it = m.pots().find(x => x.cook.id === pot); return it && eatPortion(it.cook, logTime()); }), discard: act({ cooking: str }, ({ cooking }) => { const g = stove().find(x => x.id === cooking); if (g) { offStove(cooking); toast(`Discarded ${cookName(g.draft)}`, () => keepGoing(g)); } }) } };
};
export const recipes = () => {
  const of = (id: string) => state.recipes.find(r => r.id === id);
  const m = kitchenModel(), ideas = () => state.recipes.length ? [] : starters(m.db());
  return { show: () => ({ search: m.q(), addsTo: mealAtTime(logTime()).band, recipes: m.recipes().map(r => ({ id: r.id, name: r.name, makes: m.makes(r), inFridge: m.inFridge().get(r.id) ?? 0, cooking: stove().some(g => g.draft.recipeId === r.id), serving: macros(macrosOf(fromRecipe(r))) })),
      starters: ideas().map(s => ({ name: s.name, serves: s.serves, serving: macros(macrosOf(fromRecipe({ id: "", ...s }))) })) }),
    acts: { search: act({ text: str }, ({ text }) => m.setQ(text)), start: act({ from: str }, ({ from }) => { const start = ideas().find(s => s.name === from); if (start) open({ name: "recipe", start }); }),
      addToMeal: act({ recipe: str }, ({ recipe }) => { const r = state.recipes.find(x => x.id === recipe); if (r) open({ name: "amount", entry: fromRecipe(r), target: "log" }); }), duplicate: act({ recipe: str }, ({ recipe }) => { const r = of(recipe); if (r) duplicateRecipe(r); }), delete: act({ recipe: str }, ({ recipe }) => { const r = of(recipe); return r && deleteRecipeAsking(r); }) } };
};
export const eatCook = (s: Of<"eatCook">) => {
  const m = eatCookModel(s);
  return {
    show: () => { const c = m.cook(); if (!c) return null; const e = m.e();
      return { name: c.name, cookedAt: c.at, cookedG: c.cookedG, ageDays: m.age(), leftG: m.left(), of: m.n() ?? null, portionG: m.one(), portionKcal: m.portion(), meal: m.band(), valid: m.valid(), units: m.units().map(u => ({ label: u.label, name: unitLabel(u), g: u.amt })),
        taking: e && m.left() > 0 ? { count: m.count(), unit: m.u().label, g: e.amt, reads: amountText(e, lib()), all: m.all(), staysG: m.stays(), ...macros(m.m()) } : null,
        recipe: m.recipe() ? { id: m.recipe()!.id, name: m.recipe()!.name, plannedKcal: m.planned() ?? null } : null, ingredients: c.ingredients.length,
        gone: m.gone().map((h, i) => ({ i, at: h.at, meal: h.item ? { id: h.meal!, name: bandOf(h.at).name, took: takenText(h.item, lib()), kcal: macrosOf(h.item).kcal } : null, binnedG: h.bin?.g ?? null })) }; },
    acts: { more: act(() => m.step(1)), less: act(() => m.step(-1)), portions: act({ to: num }, ({ to }) => m.drag(to)), count: act({ to: num }, ({ to }) => m.setCount(to)), unit: act({ label: str }, ({ label }) => { const u = m.units().find(x => x.label === label); if (u) m.pick(u); }),
      meal: act({ name: BAND }, ({ name }) => m.setBand(name)), eat: act(() => m.eat()), throwOut: act(() => m.bin()), putBack: act({ i: int }, ({ i }) => { const h = m.gone()[i]; return h && m.putBack(h); }) },
  };
};
export const reconcile = (s: Of<"reconcile">) => {
  const m = reconcileModel(s);
  return { show: () => ({ name: m.cook()?.name ?? null, expectedG: m.thinks(), leftG: m.actual() ?? null, goneG: m.gone(), went: m.choice().kind, day: m.day(), eatenG: m.ate() ?? null, days: m.days().map(d => ({ date: d, name: m.dayName(d) })), valid: m.valid(), will: m.label(), note: m.sub() ?? null }),
    acts: { left: act({ g: maybe(num) }, ({ g }) => m.setActual(orUndefined(g))), went: act({ how: one("ate", "threw", "split") }, ({ how }) => how === "split" ? m.setAte(m.ate()) : m.setChoice(how === "threw" ? { kind: how } : { kind: how, day: m.day() })), day: act({ date: str }, ({ date: d }) => m.setDay(d)), eaten: act({ g: maybe(num) }, ({ g }) => m.setAte(orUndefined(g))), apply: act(() => m.apply()) } };
};
