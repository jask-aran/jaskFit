import { Button, Input } from "@/components/ui/controls";
import { Commit } from "./Builder";
import { For, Show, createSignal } from "solid-js";
import { Trash2, Plus } from "lucide-solid";
import { state, putFood, deleteFood } from "../store/store";
import { uid, KJ } from "../domain/calc";
import { back, replace, open, unit } from "../ctx";
import type { Target } from "../machines/app";
import { pickFood } from "./pick";
import { Full, NumInput, toast } from "../ui/kit";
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
  return <Full title={orig ? "Food" : "New food"} onBack={back} action={orig ? <button class="icon-btn" aria-label="Delete food" onClick={del}><Trash2 size={18} /></button> : undefined}
    foot={<Commit onClick={save} disabled={!ok()} label={orig ? "Save food" : p.then ? "Save and add" : "Save food"} sub={ok() ? `${Math.round(kcal() ?? 0)} ${unit()} per ${perLabel(base())}` : undefined} />}>
    {/* The nutrition panel, as the board's Label screen: the name, what the figures are per, then one row per figure. */}
    <div class="lbl">Name</div>
    <Input placeholder="e.g. Greek yoghurt" value={name()} onInput={(e) => setName(e.currentTarget.value)} aria-label="Name" style={{ "margin-top": "6px" }} />
    <div class="fe-per">
      <div class="chips"><For each={[{ v: "g" as Base, l: "per 100 g" }, { v: "ml" as Base, l: "per 100 ml" }, { v: "serving" as Base, l: "per serving" }]}>{(o) => <button class="chip" aria-pressed={base() === o.v} onClick={() => setBase(o.v)}>{o.l}</button>}</For></div>
    </div>
    <div class="fe-tab">
      <Fig label="Energy" unit={unit()} value={kcal()} onInput={setKcal} />
      <Fig label="Protein" unit="g" value={pr()} onInput={setP} color="var(--p)" />
      <Fig label="Carbs" unit="g" value={c()} onInput={setC} color="var(--c)" />
      <Fig label="Fat" unit="g" value={f()} onInput={setF} color="var(--f)" />
    </div>
    <Show when={ok() && pr() !== undefined && c() !== undefined && f() !== undefined && Math.abs((pr()! * 4 + c()! * 4 + f()! * 9) - (kcal()! / k)) > Math.max(25, (kcal()! / k) * 0.15)}>
      <div class="fe-warn"><span class="dot warn" />Macros add up to {Math.round(pr()! * 4 + c()! * 4 + f()! * 9)} kcal, the label says {Math.round(kcal()! / k)}. Worth a second look.</div>
    </Show>
    <div class="fe-tab" style={{ "margin-top": "18px" }}>
      <label class="fe-row"><span>Brand</span><input value={brand()} placeholder="optional" onInput={(e) => setBrand(e.currentTarget.value)} aria-label="Brand" /></label>
      <label class="fe-row"><span>Barcode</span><input class="mono" inputmode="numeric" value={barcode()} placeholder="none" onInput={(e) => setBarcode(e.currentTarget.value)} aria-label="Barcode" /></label>
    </div>
    <div class="lbl" style={{ "margin-top": "24px" }}>Units</div><div class="faint" style={{ "font-size": "12.5px", "margin-top": "2px" }}>{base() === "serving" ? "A pack or box: how many servings it holds" : `A serving, a slice, a pack: how many ${base()} each is`}</div>
    <For each={servs()}>{(s, i) => <div style={{ display: "flex", gap: "8px", "margin-top": "8px" }}>
      <Input style={{ flex: 1 }} placeholder={base() === "serving" ? "pack" : "serving"} value={s.label} onInput={(e) => setServs((l) => l.map((x, j) => j === i() ? { ...x, label: e.currentTarget.value } : x))} aria-label="Unit name" />
      <div style={{ width: "110px" }}><NumInput label="Unit amount" value={s.amt} unit={base() === "serving" ? "serv" : base()} onInput={(v) => setServs((l) => l.map((x, j) => j === i() ? { ...x, amt: v ?? 0 } : x))} /></div>
      <button class="icon-btn" style={{ width: "40px" }} aria-label="Remove serving" onClick={() => setServs((l) => l.filter((_, j) => j !== i()))}><Trash2 size={16} /></button></div>}</For>
    <Button variant="secondary" size="sm" style={{ "margin-top": "10px" }} onClick={() => setServs((l) => [...l, { label: l.length ? "pack" : "serving", amt: 0 }])}><Plus size={15} /> Unit</Button>
  </Full>;
}

// One figure of the panel: its name on the left (in its macro colour), the number and unit on the right.
function Fig(p: { label: string; unit: string; value?: number; onInput: (v: number | undefined) => void; color?: string }) {
  return <label class="fe-row"><span style={{ color: p.color }}>{p.label}</span>
    <span class="fe-v"><input class="mono" inputmode="decimal" value={p.value ?? ""} placeholder="0" aria-label={p.label} onInput={(e) => p.onInput(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} /><small class="mono">{p.unit}</small></span></label>;
}
