import { useEditors } from "../editors";
import { createSheetSubmission } from "../submit";
import { createMemo, createSignal } from "solid-js";
import { type Entry, type Unit } from "../../domain/types";
import { cloneEntry, macrosOf } from "../../domain/entry";
import { state } from "../log";
import { ALL, currentUnit, fmt, otherReading, round2, setUnit, stepOf, typeKey, unitChoices } from "../../domain/amount";
import { haptic, reportSaveError, toast } from "../../port";
import { cookRemaining } from "../../domain/fridge";
import { isEstimate } from "../../domain/estimate";
import { mealAtTime, takeBack } from "../mealEditor";
import { back, backToEditor, close, logTime } from "../nav";
import { addToMeal, changeMealItems, removeFromMeal } from "../../store/store";

export type AmountTarget = "meal" | "cook" | "log";

export function amountModel(p: { entry: Entry; target: AmountTarget; editing?: boolean }) {
  const { kitchen: { draft, setDraft }, meal: { addItems, currentMeal, mealAt } } = useEditors();
  const { busy, submit } = createSheetSubmission();
  const [e, setE] = createSignal<Entry>(cloneEntry(p.entry));
  // Grams of a pot this entry already holds in a saved meal still count as there to take.
  const own = p.editing && p.target === "meal" ? p.entry.amt : 0;
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const units = createMemo(() => unitChoices(e(), lib(), own));
  const u = () => currentUnit(e(), units());
  const n = () => round2(e().amt / u().amt);
  const [txt, setTxt] = createSignal(String(n()));
  const setN = (v: number) => { const x = Math.max(0, v); setE({ ...e(), amt: x * u().amt }); setTxt(String(round2(x))); };
  const step = (dir: 1 | -1) => { setTyping(false); haptic("select"); const s = stepOf(e(), u(), units()); setN(Math.max(s, (dir > 0 ? Math.floor(n() / s + 1e-9) + 1 : Math.ceil(n() / s - 1e-9) - 1) * s)); };
  const pick = (x: Unit) => {
    haptic("select"); setTyping(false);
    if (x.label === ALL) { setE({ ...e(), amt: x.amt, unit: undefined, unitAmt: undefined }); setTxt(String(round2(x.amt))); return; }
    // Changing the unit never changes the amount, only how it reads (220 g is 2 medium).
    setE(setUnit(e(), x)); setTxt(String(round2(e().amt / x.amt)));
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
  const where = () => p.target === "cook" ? (draft.name.trim() || (draft.recipeId ? "Recipe" : "New recipe")) : p.target === "meal" ? mealAt().band : mealAtTime(logTime()).band;
  // The list this amount goes into, and how to take it back out.
  async function put(entry: Entry): Promise<() => Promise<unknown>> {
    if (p.target === "cook") {
      setDraft("ingredients", l => [...l, entry]);
      return async () => setDraft("ingredients", l => l.filter(x => x.id !== entry.id));
    }
    const meal = await (p.target === "meal" ? addItems([entry]) : addToMeal(mealAtTime(logTime()), [entry]));
    return () => takeBack(meal.id, [entry]);
  }
  const add = (more: boolean) => {
    if (!valid()) return;
    const entry = e();
    return submit(() => put(entry), (undo) => {
      toast(`${entry.name} added to ${where()}`, undo);
      if (p.target === "log") close(); else if (more) back(); else backToEditor();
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
    if (p.target === "cook") { setDraft("ingredients", l => l.filter(x => x.id !== entry.id)); return back(); }
    const id = currentMeal()?.id;
    if (!id) return reportSaveError(new Error("This meal has changed. Reopen it before saving."));
    return submit(() => removeFromMeal(id, [entry.id], [entry]), () => { back(); toast(`Removed ${entry.name}`); });
  };
  const enter = (v: string) => { setTxt(v); const x = Number(v); if (Number.isFinite(x)) setE({ ...e(), amt: Math.max(0, x) * u().amt }); };
  const [typing, setTyping] = createSignal(false);
  const key = (k: string) => { haptic("select"); enter(typeKey(typing() ? txt() : "", k)); setTyping(true); };
  const ems = () => Math.max(1.4, txt().length * 0.62);
  return { busy, e, u, n, txt, setTxt, step, pick, m, under, sub, chips, weighs, valid, where, add, save, remove, enter, setTyping, key, ems };
}
