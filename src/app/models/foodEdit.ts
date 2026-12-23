import { usePicker } from "../pick";
import { createSheetSubmission } from "../submit";
import { state } from "../log";
import { createSignal } from "solid-js";
import { back, open, replace, unit } from "../nav";
import { KJ, uid } from "../../domain/calc";
import { createStore } from "solid-js/store";
import { SERVING, fromFood as labelOf, labelValid, scaleMacros, tidy, toFood, type Label } from "../../domain/label";
import { type Food, type Unit } from "../../domain/types";
import { deleteFood, putFood } from "../../store/store";
import { corrected, shareFood } from "../../services/foodShare";
import { scanSaved } from "../../services/labelScans";
import { sure, toast } from "../../port";
import { quickAdd } from "../../domain/entry";
import { type Target } from "../../machines/app";

export function foodEditModel(p: { foodId?: string; found?: Food; barcode?: string; then?: Target; name0?: string; read?: { label: Label; sure: boolean; photo?: Blob; pack?: { amt: number; unit: "g" | "ml" } }; scan?: string }) {
  const { pickFood, pickEntries } = usePicker();
  const { busy, submit } = createSheetSubmission();
  const orig = p.foodId ? state.foods.find((f) => f.id === p.foodId) : undefined;
  // found: what a barcode turned up, not yet yours.
  const from = orig ?? p.found;
  const [name, setName] = createSignal(from?.name ?? p.name0 ?? "");
 const [brand, setBrand] = createSignal(from?.brand ?? "");
  const [barcode, setBarcode] = createSignal(from?.barcode ?? p.barcode ?? "");
  const k = unit() === "kJ" ? KJ : 1;
  // The figures as the label prints them; saved per 100 g / 100 ml (or per serving) with the serving as a unit.
  const [l, setL] = createStore<Label>(from ? { ...labelOf(from), kcal: Math.round(from.per.kcal * k), p: tidy(from.per.p), c: tidy(from.per.c), f: tidy(from.per.f) } : p.read ? { ...p.read.label, kcal: p.read.label.kcal === undefined ? undefined : Math.round(p.read.label.kcal * k) } : { perUnit: "g", perAmt: 100, servingUnit: "g" });
  const [servs, setServs] = createSignal<Unit[]>(from ? from.units.filter(u => !SERVING.test(u.label)) : p.read?.pack ? [{ label: "pack", amt: p.read.pack.amt }] : []);
  const saved = () => toFood(l);
  const base = () => saved().base;
  const ok = () => !busy() && !!name().trim() && labelValid(l);
  const per100 = () => scaleMacros(l, saved().scale);
  const over = () => { const m = per100(); return m.p + m.c + m.f; };
  // The label's own energy against what its macros come to, in kcal, when they're too far apart to be right.
  const disagree = () => { if (!ok() || l.p === undefined || l.c === undefined || l.f === undefined) return undefined; const says = l.kcal! / k, macros = l.p * 4 + l.c * 4 + l.f * 9; return Math.abs(macros - says) > Math.max(25, says * 0.15) ? { macros, says } : undefined; };
  const save = () => {
    if (!ok()) return;
    const m = per100();
    const food: Food = { id: from?.id ?? uid(), name: name().trim(), brand: brand().trim() || undefined, barcode: barcode().trim() || undefined, base: base(), per: { ...m, kcal: m.kcal / k }, units: [...saved().units, ...servs().filter((s) => s.label && s.amt > 0)] };
    return submit(() => putFood(food, orig ?? "absent"), () => {
      if (corrected(from, food)) shareFood(food);
      scanSaved(p.scan, food);
      if (p.then) return pickFood(food, p.then);
      // From a photo into the kitchen: the camera again, for the next one.
      if (p.read) replace({ name: "scan", target: "library" }); else back();
      toast("Saved to your ingredients");
    });
  };
  // Logged as it is and not kept: a serving's worth if there's a serving, else the amount the figures are for.
  const once = () => { const s = l.perUnit !== "serving" && l.serving ? l.serving / (l.perAmt || 100) : 1; const m = scaleMacros(l, s); return { ...m, kcal: m.kcal / k }; };
  const canOnce = () => !busy() && labelValid(l) && !!l.kcal;
  const addOnce = () => { if (canOnce()) return submit(() => pickEntries([quickAdd(name().trim(), once())], p.then!), () => {}); };
  const scanLabel = () => open({ name: "scan", target: p.then ?? "library", label: { barcode: barcode().trim() || undefined, name0: name().trim() || undefined } });
  const del = async () => {
    if (orig && await sure(`Delete ${orig.name}?`, "Delete")) return submit(() => deleteFood(orig.id, orig), () => { back(); toast(`Deleted ${orig.name}`, () => putFood(orig, "absent")); });
  };
  return { orig, from, name, setName, brand, setBrand, barcode, setBarcode, k, l, setL, servs, setServs, saved, base, ok, per100, over, disagree, save, once, canOnce, addOnce, scanLabel, del };
}
