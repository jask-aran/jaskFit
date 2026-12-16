import { Button } from "@/components/ui/controls";
import { For, createSignal } from "solid-js";
import { Trash2, Plus, ScanBarcode, Camera, Check } from "lucide-solid";
import { state, putFood, deleteFood } from "../store/store";
import { uid, KJ } from "../domain/calc";
import { back, replace, open, unit } from "../ctx";
import { PhotoInput } from "./PhotoButton";
import { setPendingPhoto } from "./Scan";
import type { Target } from "../machines/app";
import { pickFood } from "./pick";
import { Panel, NumInput, Seg, toast } from "../ui/kit";
import type { Base, Food, Unit } from "../domain/types";
import { perLabel } from "../domain/entry";

// Your own food: corrections here win over anything scanned, and a barcode maps to it for good.
export default function FoodEdit(p: { foodId?: string; barcode?: string; then?: Target; name0?: string }) {
  const orig = p.foodId ? state.foods.find((f) => f.id === p.foodId) : undefined;
  const [name, setName] = createSignal(orig?.name ?? p.name0 ?? ""); const [brand, setBrand] = createSignal(orig?.brand ?? "");
  const [barcode, setBarcode] = createSignal(orig?.barcode ?? p.barcode ?? "");
  const k = unit() === "kJ" ? KJ : 1;
  const [base, setBase] = createSignal<Base>(orig?.base ?? "g");
  const [kcal, setKcal] = createSignal<number | undefined>(orig ? Math.round(orig.per.kcal * k) : undefined);
  const [pr, setP] = createSignal<number | undefined>(orig?.per.p); const [c, setC] = createSignal<number | undefined>(orig?.per.c); const [f, setF] = createSignal<number | undefined>(orig?.per.f);
  const [servs, setServs] = createSignal<Unit[]>(orig?.units ?? []);
  const ok = () => name().trim() && kcal() !== undefined;
  const save = async () => { const food: Food = { id: orig?.id ?? uid(), name: name().trim(), brand: brand().trim() || undefined, barcode: barcode().trim() || undefined, base: base(), per: { kcal: (kcal() ?? 0) / k, p: pr() ?? 0, c: c() ?? 0, f: f() ?? 0 }, units: servs().filter((s) => s.label && s.amt > 0), source: "mine", usedAt: orig?.usedAt ?? Date.now() }; await putFood(food); if (p.then) pickFood(food, p.then); else { back(); toast("Saved to your foods"); } };
  const del = async () => { if (!orig) return; await deleteFood(orig.id); back(); toast(`Deleted ${orig.name}`, () => putFood(orig)); };
  return <Panel title={orig ? orig.name : "Add food"} onClose={back} action={orig ? <button class="icon-btn" aria-label="Delete food" onClick={del}><Trash2 size={18} /></button> : undefined}
    foot={<div class="abar fe-bar">
      <button class="fe-round frost" aria-label="Scan barcode" onClick={() => open({ name: "scan", target: "library" })}><ScanBarcode size={21} /></button>
      <PhotoInput label="Photo of the label" capture={true} class="fe-round frost" onPhoto={(f) => { setPendingPhoto(f); open({ name: "scan", target: "library" }); }}><Camera size={21} /></PhotoInput>
      <span style={{ flex: 1 }} />
      <button class="abar-go" aria-label="Save food" disabled={!ok()} onClick={save}><Check size={24} stroke-width={2.6} /></button>
    </div>}>
    <div style={{ display: "flex", "flex-direction": "column", gap: "12px", "padding-top": "6px" }}>
      <input class="input" placeholder="Name" value={name()} onInput={(e) => setName(e.currentTarget.value)} aria-label="Name" />
      <div class="grid2"><input class="input" placeholder="Brand (optional)" value={brand()} onInput={(e) => setBrand(e.currentTarget.value)} aria-label="Brand" /><input class="input mono" inputmode="numeric" placeholder="Barcode" value={barcode()} onInput={(e) => setBarcode(e.currentTarget.value)} aria-label="Barcode" /></div>
    </div>
    <div class="lbl" style={{ "margin-top": "20px", display: "flex", "justify-content": "space-between", "align-items": "center" }}><span>Macros per {perLabel(base())}</span><Seg label="Macros per" value={base()} onChange={setBase} options={[{ v: "g", label: "100 g" }, { v: "ml", label: "100 ml" }, { v: "serving", label: "Serving" }]} /></div>
    <div class="grid2" style={{ "margin-top": "6px" }}>
      <NumInput label={`Energy ${unit()}`} value={kcal()} unit={unit()} onInput={setKcal} />
      <NumInput label="Protein" value={pr()} unit="g P" onInput={setP} />
      <NumInput label="Carbs" value={c()} unit="g C" onInput={setC} />
      <NumInput label="Fat" value={f()} unit="g F" onInput={setF} />
    </div>
    <div class="lbl" style={{ "margin-top": "20px" }}>Units</div><div class="faint" style={{ "font-size": "12.5px", "margin-top": "2px" }}>{base() === "serving" ? "A pack or box: how many servings it holds" : `A serving, a slice, a pack: how many ${base()} each is`}</div>
    <For each={servs()}>{(s, i) => <div style={{ display: "flex", gap: "8px", "margin-top": "8px" }}>
      <input class="input" style={{ flex: 1 }} placeholder={base() === "serving" ? "pack" : "serving"} value={s.label} onInput={(e) => setServs((l) => l.map((x, j) => j === i() ? { ...x, label: e.currentTarget.value } : x))} aria-label="Unit name" />
      <div style={{ width: "110px" }}><NumInput label="Unit amount" value={s.amt} unit={base() === "serving" ? "serv" : base()} onInput={(v) => setServs((l) => l.map((x, j) => j === i() ? { ...x, amt: v ?? 0 } : x))} /></div>
      <button class="icon-btn" style={{ width: "40px" }} aria-label="Remove serving" onClick={() => setServs((l) => l.filter((_, j) => j !== i()))}><Trash2 size={16} /></button></div>}</For>
    <Button variant="secondary" size="sm" style={{ "margin-top": "10px" }} onClick={() => setServs((l) => [...l, { label: l.length ? "pack" : "serving", amt: 0 }])}><Plus size={15} /> Unit</Button>
  </Panel>;
}
