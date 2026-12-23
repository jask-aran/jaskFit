import { sure } from "../ui/sure";
import { numberField } from "../ui/NumberKeys";
import { HeaderButton } from "@/components/ui/header";
import { Button, Input, Field } from "@/components/ui/controls";
import { Commit } from "./Builder";
import { For, Show, createSignal, Index } from "solid-js";
import { Camera, Trash2 } from "lucide-solid";
import { state, putFood, deleteFood } from "../store/store";
import { uid, KJ } from "../domain/calc";
import { back, open, replace, unit } from "../ctx";
import type { Target } from "../machines/app";
import { createSheetSubmission } from "./submit";
import { usePicker } from "./pick";
import { scanSaved } from "../services/labelScans";
import { LabelPhoto } from "../ui/LabelPhoto";
import { corrected, shareFood } from "../services/foodShare";
import { createStore } from "solid-js/store";
import { Full, NumInput, toast } from "../ui/kit";
import type { Food, Unit } from "../domain/types";
import { LabelForm, LabelKeys, createLabelKeys } from "../ui/LabelForm";
import { AddRow, PaneName } from "../ui/kitchen";
import { SERVING, fromFood as labelOf, labelValid, scaleMacros, tidy, toFood, type Label } from "../domain/label";
import { perLabel, quickAdd } from "../domain/entry";
import { Btn } from "../ui/food";

// Your own food: corrections here win over anything scanned, and a barcode maps to it for good.
export default function FoodEdit(p: { foodId?: string; found?: Food; barcode?: string; then?: Target; name0?: string; read?: { label: Label; sure: boolean; photo?: Blob }; scan?: string }) {
  const { pickFood, pickEntries } = usePicker();
  const { busy, submit } = createSheetSubmission();
  const orig = p.foodId ? state.foods.find((f) => f.id === p.foodId) : undefined;
  // found: what a barcode turned up, not yet yours.
  const from = orig ?? p.found;
  const [name, setName] = createSignal(from?.name ?? p.name0 ?? ""); const [brand, setBrand] = createSignal(from?.brand ?? "");
  const [barcode, setBarcode] = createSignal(from?.barcode ?? p.barcode ?? "");
  const k = unit() === "kJ" ? KJ : 1;
  // The figures as the label prints them; saved per 100 g / 100 ml (or per serving) with the serving as a unit.
  const [l, setL] = createStore<Label>(from ? { ...labelOf(from), kcal: Math.round(from.per.kcal * k), p: tidy(from.per.p), c: tidy(from.per.c), f: tidy(from.per.f) } : p.read ? { ...p.read.label, kcal: p.read.label.kcal === undefined ? undefined : Math.round(p.read.label.kcal * k) } : { perUnit: "g", perAmt: 100, servingUnit: "g" });
  // A blank one starts on the energy; one with figures shows them first.
  const keys = createLabelKeys(() => l, (c) => setL(c));
  const [servs, setServs] = createSignal<Unit[]>((from?.units ?? []).filter(u => !SERVING.test(u.label)));
  const saved = () => toFood(l);
  const base = () => saved().base;
  const ok = () => !busy() && !!name().trim() && labelValid(l);
  const per100 = () => scaleMacros(l, saved().scale);
  const over = () => { const m = per100(); return m.p + m.c + m.f; };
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
  return <Full title={orig ? "Ingredient" : p.found ? "New ingredient" : "Custom ingredient"} pane class="wo kt fe" onBack={back} under={p.read?.photo ? <LabelPhoto photo={p.read.photo} /> : undefined} action={orig ? <HeaderButton label="Delete ingredient" icon={<Trash2 />} onClick={del} tabIndex={0} /> : undefined}
    keys={<LabelKeys keys={keys} />} foot={<div class="wo-foot"><Show when={p.then && !from}><Btn small disabled={!canOnce()} onClick={addOnce}>Add once{canOnce() ? ` · ${Math.round(once().kcal * k)}` : ""}</Btn></Show><Commit onClick={save} disabled={!ok()} label={p.then && !orig ? "Save and add" : "Save"} sub={ok() && !(p.then && !from) ? `${Math.round(per100().kcal)} ${unit()} per ${perLabel(base())}` : undefined} /></div>}>
    <section class="pn-sec"><Show when={!from && !p.read}><button class="kn-cook fe-scan" onClick={scanLabel}><span><Camera aria-hidden="true" /></span><b>Scan the label</b></button></Show><PaneName label="Name" value={name()} onInput={setName} />
    <Show when={p.read && !p.read.sure}><div class="fe-warn"><span class="dot warn" />Check these against the label.</div></Show>
    <Show when={saved().base !== "serving" && over() > 103}><div class="fe-warn"><span class="dot warn" />{Math.round(over())} g of protein, carbs and fat in 100 {base()}. Is this the serving column?</div></Show>
    <LabelForm value={l} keys={keys} energy={unit()} onInput={(c) => setL(c)} />
    <Show when={ok() && l.p !== undefined && l.c !== undefined && l.f !== undefined && Math.abs((l.p * 4 + l.c * 4 + l.f * 9) - (l.kcal! / k)) > Math.max(25, (l.kcal! / k) * 0.15)}>
      <div class="fe-warn"><span class="dot warn" />Macros add up to {Math.round(l.p! * 4 + l.c! * 4 + l.f! * 9)} kcal, the label says {Math.round(l.kcal! / k)}. Worth a second look.</div>
    </Show></section>
    <section class="pn-sec"><div class="lf-form">
      <Field inline label="Brand"><Input class="lf-text" value={brand()} placeholder="optional" onInput={(e) => setBrand(e.currentTarget.value)} aria-label="Brand" /></Field>
      <Field inline label="Barcode"><Input class="lf-text" {...numberField("digits")} value={barcode()} placeholder="none" onInput={(e) => setBarcode(e.currentTarget.value)} aria-label="Barcode" /></Field>
    </div></section>
    <section class="pn-sec"><span class="lbl">Other units</span>
    <Index each={servs()}>{(s, i) => <div style={{ display: "flex", gap: "var(--space-md)", "margin-top": "var(--space-md)" }}>
      <Input style={{ flex: 1 }} placeholder={base() === "serving" ? "pack" : "slice, pack…"} value={s().label} onInput={(e) => setServs((l) => l.map((x, j) => j === i ? { ...x, label: e.currentTarget.value } : x))} aria-label="Unit name" />
      <div style={{ width: "var(--size-5xl)" }}><NumInput label="Unit amount" value={s().amt} unit={base() === "serving" ? "serv" : base()} onInput={(v) => setServs((l) => l.map((x, j) => j === i ? { ...x, amt: v ?? 0 } : x))} /></div>
      <Button variant="ghost" size="icon" aria-label="Remove serving" onClick={() => setServs((l) => l.filter((_, j) => j !== i))}><Trash2 /></Button></div>}</Index>
    <AddRow onClick={() => setServs((x) => [...x, { label: "pack", amt: 0 }])}>Add a unit</AddRow></section>
  </Full>;
}
