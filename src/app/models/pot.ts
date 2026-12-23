import { createSheetSubmission } from "../submit";
import { useEditors } from "../editors";
import { state } from "../log";
import { type Cook, type Discard, type Entry, type Meal, type Unit } from "../../domain/types";
import { cookPer100, cookRemaining, dateKey, daysBetween, grams, ofGrams } from "../../domain/calc";
import { amountText, currentUnit, fmt, portionG, potEntry, potServes, round2, setUnit, stepOf, takenText, typeKey, unitChoices } from "../../domain/amount";
import { back, close, logTime, open, today } from "../nav";
import { createMemo, createSignal } from "solid-js";
import { haptic, reportSaveError, sure, toast, type Action as MenuItem } from "../../port";
import { macrosOf } from "../../domain/entry";
import { mealAtTime, takeBack } from "../mealEditor";
import { addToMeal, deleteEvents, putEvent, reconcileCook } from "../../store/store";
import { takeOut } from "../takeOut";
import { type Target } from "../../machines/app";

export function eatCookModel(p: { cookId: string; target?: Target }) {
  const { busy, submit } = createSheetSubmission();
  const { meal: { addItems, mealAt } } = useEditors();
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const cook = () => state.events.find((e): e is Cook => e.kind === "cook" && e.id === p.cookId);
  const left = () => cook() ? cookRemaining(cook()!, state.events) : 0;
  const n = () => cook() ? potServes(cook()!, state.recipes) : undefined, one = () => cook() ? portionG(cook()!, state.recipes) ?? cook()!.cookedG : 1;
  const age = () => cook() ? daysBetween(dateKey(cook()!.at), today()) : 0;
  const recipe = () => state.recipes.find(r => r.id === cook()?.recipeId);
  // How much: a portion to start with, or what's usual of it.
  const [e, setE] = createSignal<Entry | undefined>(cook() && left() > 0 ? potEntry(cook()!, lib()) : undefined);
  const units = createMemo(() => e() ? unitChoices(e()!, lib()) : []), u = () => currentUnit(e()!, units()), count = () => round2(e()!.amt / u().amt);
  const [txt, setTxt] = createSignal<string>(), [pad, setPad] = createSignal(false);
  const take = (g: number) => { setTxt(undefined); setE({ ...e()!, amt: grams(Math.max(0, Math.min(left(), g))) }); };
  const step = (dir: 1 | -1) => { haptic("select"); const s = stepOf(e()!, u(), units()), c = e()!.amt / u().amt; take(Math.max(s, (dir > 0 ? Math.floor(c / s + 1e-9) + 1 : Math.ceil(c / s - 1e-9) - 1) * s) * u().amt); };
  const key = (k: string) => { haptic("select"); const v = typeKey(txt() ?? "", k); setTxt(v); setE({ ...e()!, amt: grams(Number(v || 0) * u().amt) }); };
  // Changing the unit keeps the amount, except All, which is the amount.
  const pick = (x: Unit) => { haptic("select"); setTxt(undefined); if (x.label === "all of it") return setE({ ...e()!, amt: left(), unit: undefined, unitAmt: undefined }); setE(setUnit(e()!, x)); };
  // The bar moves by half portions, or by tens of grams in a pot with none.
  const drag = (portions: number) => { const s = n() ? 0.5 : 10 / one(), v = Math.max(s, Math.round(portions / s) * s); if (round2(v * one()) !== round2(e()!.amt)) haptic("select"); take(v * one()); };
  const all = () => e()!.amt >= left() - 1e-6, valid = () => !busy() && !!e() && e()!.amt > 0 && e()!.amt <= left() + 1e-6;
  const m = () => macrosOf(e()!), stays = () => Math.max(0, left() - e()!.amt);
  const amountOf = (g: number) => n() ? `${round2(g / one())} of ${n()}` : `${fmt(g)} g`;
  const [band, setBand] = createSignal(p.target === "meal" ? mealAt().band : mealAtTime(logTime()).band);
  const eat = () => { const c = cook(), x = e(); if (!c || !x || !valid()) return;
    const to = p.target === "meal" && band() === mealAt().band ? undefined : { ...mealAtTime(logTime()), band: band() };
    return submit(() => to ? addToMeal(to, [x]) : addItems([x]), (meal) => { if (p.target === "meal") back(); else close(); toast(`${amountText(x, lib())} ${c.name} added to ${band()}`, () => takeBack(meal.id, [x])); }); };
  const bin = async () => { const c = cook(), x = e(), had = left(); if (!c || !x || !valid()) return; const g = Math.min(had, x.amt);
    if (!await sure(`Throw out ${all() ? `the rest of ${c.name}` : `${takenText({ ...x, amt: g }, lib())} of ${c.name}`}?`, "Throw out")) return;
    return submit(() => reconcileCook(c, had, grams(had - g), { kind: "threw" }), (made) => { close(); toast(`Threw out ${fmt(g)} g of ${c.name}`, () => deleteEvents(made)); }); };
  const menu = (): MenuItem[] => [{ label: "Weigh what's left", run: () => open({ name: "reconcile", cookId: p.cookId }) }, { label: "Edit this cook", run: () => open({ name: "cook", cookId: p.cookId }) },
    ...(recipe() ? [{ label: "Open the recipe", run: () => open({ name: "recipe", recipeId: recipe()!.id }) }] : [])];
  // Where the rest of it went: eaten, a meal at a time, or thrown out.
  const gone = createMemo(() => state.events.flatMap((ev): { at: number; meal?: string; item?: Entry; bin?: Discard }[] => ev.kind === "meal" ? ev.items.filter(i => i.src.kind === "cook" && i.src.id === p.cookId).map(item => ({ at: ev.at, meal: ev.id, item }))
    : ev.kind === "discard" && ev.cookId === p.cookId ? [{ at: ev.at, bin: ev }] : []).sort((a, b) => b.at - a.at));
  // Changed your mind, whenever that is: it comes out of its meal, or the bin, and the pot has it again.
  const putBack = (h: ReturnType<typeof gone>[number]) => { haptic("confirm"); const d = h.bin, m = state.events.find((x): x is Meal => x.kind === "meal" && x.id === h.meal);
    (d ? deleteEvents([d]).then(() => toast(`${cook()!.name} is back in the fridge`, () => putEvent(d, "absent"))) : m ? takeOut(m, h.item!) : Promise.resolve()).then(() => { if (!e() && cook() && left() > 0) setE(potEntry(cook()!, lib())); }).catch(reportSaveError); };
  // This cook against its recipe, a portion of each.
  const portion = () => ofGrams(cookPer100(cook()!), one()).kcal;
  const planned = () => { const r = recipe(); return r && r.serves ? r.ingredients.reduce((t, i) => t + macrosOf(i).kcal, 0) / r.serves : undefined; };
  return { lib, cook, left, n, one, age, recipe, e, units, u, count, txt, setTxt, pad, setPad, step, key, pick, drag, all, valid, m, stays, amountOf, band, setBand, eat, bin, menu, gone, putBack, portion, planned };
}
