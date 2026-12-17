import { Show, type JSX } from "solid-js";
import { SelectTrigger, Field, Input } from "@/components/ui/controls";
import type { Label, LabelUnit } from "../domain/label";
import { DropMenu } from "./food";

// The one way to type in food: a big name, then rows with the label on the left and the number on the right — what the
// figures are per (any amount of g or ml, or a serving), energy and macros, and how big a serving is. New food,
// a scanned barcode that was not found, and Quick add (macros only) all use it.
export function NameField(p: { value: string; placeholder: string; onInput: (v: string) => void; children?: JSX.Element }) {
  return <div class="fhead lf-name"><input class="fname" placeholder={p.placeholder} value={p.value} onInput={(e) => p.onInput(e.currentTarget.value)} aria-label="Name" />{p.children}</div>;
}

// One figure: Conduit's inline Field — its label on the left (in its macro colour), a boxed number on the right with
// its unit inside, as Settings has; a unit you can change is a menu in the unit's place.
export function Fig(p: { label: string; unit?: string; pick?: JSX.Element; value?: number | string; onInput: (v: number | undefined) => void; color?: string; aria?: string; placeholder?: string; disabled?: boolean }) {
  return <Field inline label={<span style={{ color: p.color }}>{p.label}</span>}><span class="lf-val">
    <span class="input-unit lf-num" data-pick={p.pick ? "" : undefined}><Input inputmode="decimal" value={p.value ?? ""} placeholder={p.placeholder ?? "0"} aria-label={p.aria ?? p.label} disabled={p.disabled}
      onInput={(e) => p.onInput(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value.replace(",", ".")))} /><Show when={p.pick} fallback={<Show when={p.unit}><span>{p.unit}</span></Show>}><span class="lf-pick">{p.pick}</span></Show></span>
    </span></Field>;
}

function UnitPick<T extends string>(p: { label: string; value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return <DropMenu label={p.label} align="right" items={() => p.options.map(o => ({ label: o.label, on: o.v === p.value, run: () => p.onChange(o.v) }))}
    trigger={(open, isOpen) => <SelectTrigger bare class="lf-unit" value={p.options.find(o => o.v === p.value)?.label ?? ""} aria-label={`${p.label}: ${p.value}`} aria-expanded={isOpen} onClick={(e) => { e.preventDefault(); open(); }} />} />;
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
  return <div class="lf-form">
    <Fig label="Per" aria="Per amount" placeholder="100" value={per() === "serving" ? 1 : l().perAmt} disabled={per() === "serving"}
      onInput={(v) => p.onInput({ perAmt: v })}
      pick={<UnitPick<LabelUnit> label="Per" value={per()} onChange={(v) => p.onInput({ perUnit: v, ...(v !== "serving" ? { servingUnit: v } : {}) })}
        options={[{ v: "g", label: "g" }, { v: "ml", label: "ml" }, { v: "serving", label: "serving" }]} />} />
    <Macros value={l()} energy={p.energy} onInput={p.onInput} />
    <Fig label="1 serving" aria="Serving size" placeholder="–" value={l().serving} onInput={(v) => p.onInput({ serving: v })}
      unit={per()} pick={per() === "serving"
        ? <UnitPick<"g" | "ml"> label="Serving unit" value={l().servingUnit} onChange={(v) => p.onInput({ servingUnit: v })} options={[{ v: "g", label: "g" }, { v: "ml", label: "ml" }]} />
        : undefined} />
  </div>;
}
