import { HeaderButton } from "@/components/ui/header";
import { Button, Input, Field } from "@/components/ui/controls";
import { Commit } from "./Builder";
import { For, Show, createSignal, Index } from "solid-js";
import { Trash2 } from "lucide-solid";
import { state, putFood, deleteFood } from "../store/store";
import { uid, KJ } from "../domain/calc";
import { back, replace, unit } from "../ctx";
import type { Target } from "../machines/app";
import { createSheetSubmission } from "./submit";
import { usePicker } from "./pick";
import { scanSaved } from "../services/labelScans";
import { LabelPhoto } from "../ui/LabelPhoto";
import { corrected, shareFood } from "../services/foodShare";
import { createStore } from "solid-js/store";
import { Full, NumInput, toast } from "../ui/kit";
import type { Food, Unit } from "../domain/types";
import { LabelForm } from "../ui/LabelForm";
import { AddRow, PaneName } from "../ui/kitchen";
import { SERVING, fromFood as labelOf, labelValid, scaleMacros, toFood, type Label } from "../domain/label";
import { perLabel } from "../domain/entry";

// Your own food: corrections here win over anything scanned, and a barcode maps to it for good.
export default function FoodEdit(p: { foodId?: string; barcode?: string; then?: Target; name0?: string; read?: { label: Label; sure: boolean; photo?: Blob }; scan?: string }) {
  const { pickFood } = usePicker();
  const { busy, submit } = createSheetSubmission();
  const orig = p.foodId ? state.foods.find((f) => f.id === p.foodId) : undefined;
  const [name, setName] = createSignal(orig?.name ?? p.name0 ?? ""); const [brand, setBrand] = createSignal(orig?.brand ?? "");
  const [barcode, setBarcode] = createSignal(orig?.barcode ?? p.barcode ?? "");
  const k = unit() === "kJ" ? KJ : 1;
  // The figures as the label prints them; saved per 100 g / 100 ml (or per serving) with the serving as a unit.
  const [l, setL] = createStore<Label>(orig ? { ...labelOf(orig), kcal: Math.round(orig.per.kcal * k), p: orig.per.p, c: orig.per.c, f: orig.per.f } : p.read ? { ...p.read.label, kcal: p.read.label.kcal === undefined ? undefined : Math.round(p.read.label.kcal * k) } : { perUnit: "g", perAmt: 100, servingUnit: "g" });
  const [servs, setServs] = createSignal<Unit[]>((orig?.units ?? []).filter(u => !SERVING.test(u.label)));
  const saved = () => toFood(l);
  const base = () => saved().base;
  const ok = () => !busy() && !!name().trim() && labelValid(l);
  const per100 = () => scaleMacros(l, saved().scale);
  const over = () => { const m = per100(); return m.p + m.c + m.f; };
  const save = () => {
    if (!ok()) return;
    const m = per100();
    const food: Food = { id: orig?.id ?? uid(), name: name().trim(), brand: brand().trim() || undefined, barcode: barcode().trim() || undefined, base: base(), per: { ...m, kcal: m.kcal / k }, units: [...saved().units, ...servs().filter((s) => s.label && s.amt > 0)] };
    return submit(() => putFood(food, orig ?? "absent"), () => {
      if (corrected(orig, food)) shareFood(food);
      scanSaved(p.scan, food);
      if (p.then) return pickFood(food, p.then);
      // From a photo into the kitchen: the camera again, for the next one.
      if (p.read) replace({ name: "scan", target: "library" }); else back();
      toast("Saved to your ingredients");
    });
  };
  const del = () => {
    if (orig) return submit(() => deleteFood(orig.id, orig), () => { back(); toast(`Deleted ${orig.name}`, () => putFood(orig, "absent")); });
  };
  return <Full title={orig ? "Ingredient" : "New ingredient"} pane class="wo kt" onBack={back} under={p.read?.photo ? <LabelPhoto photo={p.read.photo} /> : undefined} action={orig ? <HeaderButton label="Delete ingredient" icon={<Trash2 />} onClick={del} tabIndex={0} /> : undefined}
    foot={<Commit onClick={save} disabled={!ok()} label={p.then && !orig ? "Save and add" : "Save"} sub={ok() ? `${Math.round(per100().kcal)} ${unit()} per ${perLabel(base())}` : undefined} />}>
    <section class="pn-sec"><PaneName label="Name" value={name()} onInput={setName} />
    <Show when={p.read && !p.read.sure}><div class="fe-warn"><span class="dot warn" />Check these against the label.</div></Show>
    <Show when={saved().base !== "serving" && over() > 103}><div class="fe-warn"><span class="dot warn" />{Math.round(over())} g of protein, carbs and fat in 100 {base()}. Is this the serving column?</div></Show>
    <LabelForm value={l} energy={unit()} onInput={(c) => setL(c)} />
    <Show when={ok() && l.p !== undefined && l.c !== undefined && l.f !== undefined && Math.abs((l.p * 4 + l.c * 4 + l.f * 9) - (l.kcal! / k)) > Math.max(25, (l.kcal! / k) * 0.15)}>
      <div class="fe-warn"><span class="dot warn" />Macros add up to {Math.round(l.p! * 4 + l.c! * 4 + l.f! * 9)} kcal, the label says {Math.round(l.kcal! / k)}. Worth a second look.</div>
    </Show></section>
    <section class="pn-sec"><div class="lf-form">
      <Field inline label="Brand"><Input class="lf-text" value={brand()} placeholder="optional" onInput={(e) => setBrand(e.currentTarget.value)} aria-label="Brand" /></Field>
      <Field inline label="Barcode"><Input class="lf-text" inputmode="numeric" value={barcode()} placeholder="none" onInput={(e) => setBarcode(e.currentTarget.value)} aria-label="Barcode" /></Field>
    </div></section>
    <section class="pn-sec"><span class="lbl">Other units</span>
    <Index each={servs()}>{(s, i) => <div style={{ display: "flex", gap: "var(--space-md)", "margin-top": "var(--space-md)" }}>
      <Input style={{ flex: 1 }} placeholder={base() === "serving" ? "pack" : "slice, pack…"} value={s().label} onInput={(e) => setServs((l) => l.map((x, j) => j === i ? { ...x, label: e.currentTarget.value } : x))} aria-label="Unit name" />
      <div style={{ width: "var(--size-5xl)" }}><NumInput label="Unit amount" value={s().amt} unit={base() === "serving" ? "serv" : base()} onInput={(v) => setServs((l) => l.map((x, j) => j === i ? { ...x, amt: v ?? 0 } : x))} /></div>
      <Button variant="ghost" size="icon" aria-label="Remove serving" onClick={() => setServs((l) => l.filter((_, j) => j !== i))}><Trash2 /></Button></div>}</Index>
    <AddRow onClick={() => setServs((x) => [...x, { label: "pack", amt: 0 }])}>Add a unit</AddRow></section>
  </Full>;
}
