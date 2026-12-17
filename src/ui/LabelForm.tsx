import { Show, type JSX } from "solid-js";
import { ChevronDown } from "lucide-solid";
import type { Label, LabelUnit } from "../domain/label";
import { DropMenu } from "./food";

// The one way to type in food: a big name, then rows with the label on the left and the number on the right — what the
// figures are per (any amount of g or ml, or a serving), energy and macros, and how big a serving is. New food,
// a scanned barcode that was not found, and Quick add (macros only) all use it.
export function NameField(p: { value: string; placeholder: string; onInput: (v: string) => void; children?: JSX.Element }) {
  return <div class="fhead lf-name"><input class="fname" placeholder={p.placeholder} value={p.value} onInput={(e) => p.onInput(e.currentTarget.value)} aria-label="Name" />{p.children}</div>;
}

export function Fig(p: { label: string; unit: JSX.Element; value?: number; onInput: (v: number | undefined) => void; color?: string; aria?: string; placeholder?: string }) {
  return <label class="fe-row"><span style={{ color: p.color }}>{p.label}</span>
    <span class="fe-v"><input inputmode="decimal" value={p.value ?? ""} placeholder={p.placeholder ?? "0"} aria-label={p.aria ?? p.label}
      onInput={(e) => p.onInput(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value.replace(",", ".")))} /><small>{p.unit}</small></span></label>;
}

function UnitPick<T extends string>(p: { label: string; value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return <DropMenu label={p.label} align="right" items={() => p.options.map(o => ({ label: o.label, on: o.v === p.value, run: () => p.onChange(o.v) }))}
    trigger={(open, isOpen) => <button type="button" class="lf-unit" aria-label={`${p.label}: ${p.value}`} aria-expanded={isOpen} onClick={(e) => { e.preventDefault(); open(); }}>
      {p.options.find(o => o.v === p.value)?.label}<ChevronDown size={14} /></button>} />;
}

export function Macros(p: { value: Partial<Label>; energy: string; onInput: (c: Partial<Label>) => void }) {
  return <>
    <Fig label="Energy" unit={p.energy} value={p.value.kcal} onInput={(v) => p.onInput({ kcal: v })} aria={`Energy ${p.energy}`} />
    <Fig label="Protein" unit="g" value={p.value.p} onInput={(v) => p.onInput({ p: v })} color="var(--p)" />
    <Fig label="Carbs" unit="g" value={p.value.c} onInput={(v) => p.onInput({ c: v })} color="var(--c)" />
    <Fig label="Fat" unit="g" value={p.value.f} onInput={(v) => p.onInput({ f: v })} color="var(--f)" />
  </>;
}

export function LabelForm(p: { value: Label; energy: string; onInput: (c: Partial<Label>) => void }) {
  const l = () => p.value;
  const per = () => l().perUnit;
  return <div class="fe-tab">
    <label class="fe-row"><span>Per</span><span class="fe-v">
      <Show when={per() !== "serving"} fallback={<input value="1" disabled aria-label="Per amount" />}>
        <input inputmode="decimal" value={l().perAmt ?? ""} placeholder="100" aria-label="Per amount"
          onInput={(e) => p.onInput({ perAmt: e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value.replace(",", ".")) })} /></Show>
      <small><UnitPick<LabelUnit> label="Per" value={per()} onChange={(v) => p.onInput({ perUnit: v, ...(v !== "serving" ? { servingUnit: v } : {}) })}
        options={[{ v: "g", label: "g" }, { v: "ml", label: "ml" }, { v: "serving", label: "serving" }]} /></small></span></label>
    <Macros value={l()} energy={p.energy} onInput={p.onInput} />
    <Fig label="1 serving" aria="Serving size" placeholder="–" value={l().serving} onInput={(v) => p.onInput({ serving: v })}
      unit={per() === "serving"
        ? <UnitPick<"g" | "ml"> label="Serving unit" value={l().servingUnit} onChange={(v) => p.onInput({ servingUnit: v })} options={[{ v: "g", label: "g" }, { v: "ml", label: "ml" }]} />
        : per()} />
  </div>;
}
