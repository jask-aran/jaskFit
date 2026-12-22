import { For, Show, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { SelectTrigger } from "@/components/ui/controls";
import { haptic } from "@/components/ui/haptics";
import type { Label, LabelUnit } from "../domain/label";
import { typeKey } from "../domain/amount";
import { DropMenu, Ring } from "./food";
import { KeySheet } from "./KeySheet";

// A label's figures, typed where they'll be read: energy inside the ring it makes, the macros beside it, then what
// they're per and how big a serving is. The app's own keys type into the figure that's lit; Next moves on.
type Fig = "kcal" | "p" | "c" | "f" | "perAmt" | "serving";
const ORDER: Fig[] = ["kcal", "p", "c", "f", "serving"];

export function createLabelKeys(value: () => Label, onInput: (c: Partial<Label>) => void) {
  const [lit, setLit] = createSignal<Fig>(), [txt, setTxt] = createSignal<string>();
  const light = (f?: Fig) => { setLit(f); setTxt(undefined); };
  const enter = (f: Fig, v: string) => { setLit(f); setTxt(v); const n = Number(v); if (Number.isFinite(n)) onInput({ [f]: v === "" ? undefined : n }); };
  const key = (k: string) => { const f = lit(); if (!f) return; haptic("select"); enter(f, typeKey(txt() ?? "", k)); };
  const next = () => { const f = lit(); if (!f) return; haptic("select"); light(ORDER[f === "perAmt" ? 0 : ORDER.indexOf(f) + 1]); };
  const shown = (f: Fig) => lit() === f && txt() !== undefined ? txt()! : value()[f]?.toString() ?? "";
  // A field that wants the phone's keyboard (the name) puts these keys away.
  onMount(() => { const away = (e: FocusEvent) => { if (e.target instanceof HTMLInputElement && e.target.inputMode !== "none") light(); };
    document.addEventListener("focusin", away); onCleanup(() => document.removeEventListener("focusin", away)); });
  return { lit, light, enter, key, next, shown };
}
type Keys = ReturnType<typeof createLabelKeys>;
export const LabelKeys = (p: { keys: Keys }) => <KeySheet open={!!p.keys.lit()} at={p.keys.lit()} label="Label figures" onKey={p.keys.key} onClose={() => p.keys.light()} onNext={p.keys.next} nextLabel={p.keys.lit() === ORDER.at(-1) ? "Done" : "Next"} />;

function UnitPick<T extends string>(p: { label: string; value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return <DropMenu label={p.label} align="right" items={() => p.options.map(o => ({ label: o.label, on: o.v === p.value, run: () => p.onChange(o.v) }))}
    trigger={(open, isOpen) => <SelectTrigger bare class="lf-unit" value={p.options.find(o => o.v === p.value)?.label ?? ""} aria-label={`${p.label}: ${p.value}`} aria-expanded={isOpen} onClick={(e) => { e.preventDefault(); open(); }} />} />;
}

export function LabelForm(p: { value: Label; energy: string; keys: Keys; onInput: (c: Partial<Label>) => void }) {
  const l = () => p.value, per = () => l().perUnit;
  const Num = (f: { of: Fig; label: string; placeholder?: string }): JSX.Element => <input class="lf-in" inputmode="none" autocomplete="off" aria-label={f.label} placeholder={f.placeholder ?? "0"} value={p.keys.shown(f.of)}
    data-lit={p.keys.lit() === f.of ? "" : undefined} onFocus={() => p.keys.light(f.of)} onInput={(e) => p.keys.enter(f.of, e.currentTarget.value.replace(",", "."))} />;
  const tap = (f: Fig) => (e: MouseEvent) => { if (!(e.target as Element).closest("button")) p.keys.light(f); };
  return <><div class="mk lf-mk">
      <div class="mk-ring" onClick={tap("kcal")}><Ring m={{ p: l().p ?? 0, c: l().c ?? 0, f: l().f ?? 0 }} plus /><span><Num of="kcal" label={`Energy ${p.energy}`} /><small class="mono">{p.energy}</small></span></div>
      <div class="mk-of"><For each={[["Protein", "p"], ["Carbs", "c"], ["Fat", "f"]] as const}>{([name, k]) => <div class="lf-row" data-lit={p.keys.lit() === k ? "" : undefined} onClick={tap(k)}><span style={{ color: `var(--${k})` }}>{name}</span><Num of={k} label={name} /><small class="mono">g</small></div>}</For></div>
    </div>
    <div class="pn-tiles lf-tiles">
      <div class="pn-tile" data-lit={p.keys.lit() === "perAmt" ? "" : undefined} onClick={(e) => { if (per() !== "serving") tap("perAmt")(e); }}><span class="lbl">Per</span><span class="lf-amt"><Show when={per() !== "serving"} fallback={<b>1</b>}><Num of="perAmt" label="Per amount" placeholder="100" /></Show>
        <UnitPick<LabelUnit> label="Per" value={per()} onChange={(v) => p.onInput({ perUnit: v, ...(v !== "serving" ? { servingUnit: v } : {}) })} options={[{ v: "g", label: "g" }, { v: "ml", label: "ml" }, { v: "serving", label: "serving" }]} /></span></div>
      <div class="pn-tile" data-lit={p.keys.lit() === "serving" ? "" : undefined} onClick={tap("serving")}><span class="lbl">1 serving</span><span class="lf-amt"><Num of="serving" label="Serving size" placeholder="–" />
        <Show when={per() === "serving"} fallback={<small class="mono">{per()}</small>}><UnitPick<"g" | "ml"> label="Serving unit" value={l().servingUnit} onChange={(v) => p.onInput({ servingUnit: v })} options={[{ v: "g", label: "g" }, { v: "ml", label: "ml" }]} /></Show></span></div>
    </div></>;
}
