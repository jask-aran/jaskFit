import { useEditors } from "../editors";
import { createSheetSubmission } from "../submit";
import { createMemo, createSignal } from "solid-js";
import { type Entry, type Unit } from "../../domain/types";
import { cloneEntry, macrosOf } from "../../domain/entry";
import { state } from "../log";
import { ALL, currentUnit, fmt, otherReading, packUnknown, round2, setUnit, stepOf, unitChoices } from "../../domain/amount";
import { haptic, reportSaveError, toast } from "../../port";
import { cookRemaining } from "../../domain/fridge";
import { isEstimate } from "../../domain/estimate";
import { mealAtTime, takeBack } from "../mealEditor";
import { back, backToEditor, building, close, logTime, open } from "../nav";
import { addToMeal, changeMealItems, putFood, removeFromMeal } from "../../store/store";
import { packRead, setPackRead } from "../packRead";
import { SERVING } from "../../domain/label";
import { corrected, shareFood } from "../../services/foodShare";

export type AmountTarget = "meal" | "cook" | "log";

export function amountModel(p: { entry: Entry; target: AmountTarget; editing?: boolean }) {
  const { kitchen: { draft, setDraft, putIn, takeOut }, meal: { addItems, currentMeal, mealAt } } = useEditors();
  const { busy, submit } = createSheetSubmission();
  const [e, setE] = createSignal<Entry>(cloneEntry(p.entry));
  // Grams of a pot this entry already holds in a saved meal still count as there to take.
  const own = p.editing && p.target === "meal" ? p.entry.amt : 0;
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const units = createMemo(() => unitChoices(e(), lib(), own));
  const u = () => currentUnit(e(), units());
  const n = () => round2(e().amt / u().amt);
  // Until an amount is chosen, a unit starts at one of it: an egg, not the 1.96 of them in 100 g.
  let chosen = !!p.editing || p.entry.src.kind !== "food" || !!p.entry.unit;
  const setN = (v: number) => { chosen = true; setE({ ...e(), amt: Math.max(0, v) * u().amt }); };
  const step = (dir: 1 | -1) => { haptic("select"); const s = stepOf(e(), u(), units()); setN(Math.max(s, (dir > 0 ? Math.floor(n() / s + 1e-9) + 1 : Math.ceil(n() / s - 1e-9) - 1) * s)); };
  const pick = (x: Unit) => {
    haptic("select");
    if (x.label === ALL) return setE({ ...e(), amt: x.amt, unit: undefined, unitAmt: undefined });
    if (!chosen) return setE({ ...setUnit(e(), x), amt: x.amt === 1 ? p.entry.amt : x.amt });
    // Changing the unit never changes the amount, only how it reads (220 g is 2 medium).
    setE(setUnit(e(), x));
  };
  const m = () => macrosOf(e());
  const left = () => {
    const src = e().src;
    if (src.kind !== "cook") return undefined;
    const c = state.events.find(x => x.kind === "cook" && x.id === src.id);
    return c && c.kind === "cook" ? cookRemaining(c, state.events) + own : undefined;
  };
  const under = () => [otherReading(e(), units()), left() !== undefined ? `${fmt(left()!)} g left` : ""].filter(Boolean).join(" · ");
  const sub = () => {
    const src = e().src;
    if (src.kind === "recipe") { const r = state.recipes.find(x => x.id === src.id); return r?.serves ? `Recipe · serves ${r.serves}` : "Recipe"; }
    if (src.kind === "cook") { const c = state.events.find(x => x.id === src.id); return c ? `Cooked ${new Date(c.at).toLocaleDateString("en-AU", { weekday: "long" })}` : "From the fridge"; }
    if (src.kind === "quick") return isEstimate(e()) ? "Estimate" : "Quick add";
    const f = state.foods.find(x => x.id === src.id);
    return f?.unconfirmed ? [f.brand, "Unconfirmed"].filter(Boolean).join(" · ") : f?.brand ? f.brand : f?.id.startsWith("gen-") ? "Common food" : f?.barcode ? "Scanned" : undefined;
  };
  const chips = createMemo(() => { const base = (x: Unit) => x.amt === 1 && e().base !== "serving"; return [...units().filter(x => !base(x)), ...units().filter(base)]; });
  const weighs = (x: Unit) => e().base === "serving" || x.amt === 1 || /\d ?(g|ml)\b/.test(x.label) ? "" : `${fmt(x.amt)} ${e().base === "ml" ? "ml" : "g"}`;
  const valid = () => !busy() && Number.isFinite(e().amt) && e().amt > 0 && (left() === undefined || e().amt <= left()! + 1e-6);
  const where = () => p.target === "cook" ? (draft.name.trim() || building()) : p.target === "meal" ? mealAt().band : mealAtTime(logTime()).band;
  // The list this amount goes into, and how to take it back out.
  async function put(entry: Entry): Promise<() => Promise<unknown>> {
    if (p.target === "cook") {
      putIn([entry]);
      return async () => setDraft("ingredients", l => l.filter(x => x.id !== entry.id));
    }
    const meal = await (p.target === "meal" ? addItems([entry]) : addToMeal(mealAtTime(logTime()), [entry]));
    return () => takeBack(meal.id, [entry]);
  }
  const swaps = () => p.target === "cook" && !p.editing && !!draft.swap;
  const add = (more: boolean) => {
    if (!valid()) return;
    const entry = e(), swapped = swaps();
    return submit(() => put(entry), (undo) => {
      // A recipe or a pot lists it, with its amount to change and Remove on a hold; a meal says so and offers Undo.
      if (p.target !== "cook") toast(`${entry.name} added to ${where()}`, undo);
      if (p.target === "log") close(); else if (more && !swapped) back(); else backToEditor();
    });
  };
  const save = () => {
    if (!valid()) return;
    const entry = e();
    if (p.target === "cook") { setDraft("ingredients", l => l.map(x => x.id === entry.id ? entry : x)); return back(); }
    const id = currentMeal()?.id;
    if (!id) return reportSaveError(new Error("This meal has changed. Reopen it before saving."));
    return submit(() => changeMealItems(id, new Map([[entry.id, entry]]), [p.entry]), () => back());
  };
  const remove = () => {
    const entry = p.entry;
    if (p.target === "cook") { takeOut(entry.id); return back(); }
    const id = currentMeal()?.id;
    if (!id) return reportSaveError(new Error("This meal has changed. Reopen it before saving."));
    return submit(() => removeFromMeal(id, [entry.id], [entry]), () => { back(); toast(`Removed ${entry.name}`); });
  };
  // The food is yours, so what a whole one weighs is kept with it (and with its barcode), and one of it goes in.
  const food = () => { const { src } = e(); return src.kind === "food" ? state.foods.find(f => f.id === src.id) : undefined; };
  const packless = () => { const f = food(); return !!f && packUnknown(f); };
  const setPack = (label: string, amt: number) => {
    const f = food(); if (!f || !(amt > 0) || !Number.isFinite(amt)) return;
    const unit = { label, amt }, next = { ...f, units: [...f.units, unit] };
    setPackRead(undefined);
    return submit(() => putFood(next, f), () => { if (corrected(f, next)) shareFood(next); chosen = true; setE({ ...setUnit(e(), unit), amt }); });
  };
  const scanPack = () => { const f = food(); setPackRead(undefined); if (f) open({ name: "scan", label: { sizes: f.id } }); };
  const readPack = () => { const r = packRead(); return r && r.food === food()?.id ? r.amt : undefined; };
  // A serving's size, so a pack can be given as how many are in it, as labels do.
  const serving = () => food()?.units.find(u => SERVING.test(u.label))?.amt;
  return { swaps, packless, setPack, scanPack, readPack, serving, busy, e, u, n, setN, step, pick, m, under, sub, chips, weighs, valid, where, add, save, remove };
}
