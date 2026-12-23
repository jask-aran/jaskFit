import { numberField } from "../ui/NumberKeys";
import { haptic } from "@/components/ui/haptics";
import { Row } from "@/components/ui/row";
import { For, Show, createSignal, type JSX } from "solid-js";
import { X, ChevronLeft } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { E, unit } from "../ctx";
import { state } from "../store/store";
import { isDish, macrosOf, entryUnits, qtyOf, withQty, withUnit, perLabel } from "../domain/entry";
import type { Entry, Macros } from "../domain/types";

// Shared pieces of the meal and cook builders, so both read as the same kind of list.

// The item list every builder shares (meal, cook, recipe): a line per item with its name, where it came from, an
// amount you type in its own unit (g, ml, servings, or % of a recipe), its energy, and remove.
export function Items(p: { items: Entry[]; onChange: (i: number, e: Entry) => void; onRemove: (i: number) => void; add: () => void; addLabel: string; head: string }) {
  const amt = (e: Entry) => { const u = entryUnits(e, state.foods, state.recipes); const q = qtyOf(e, u); return { n: q.n, u: q.unit, label: q.unit.label === "% of recipe" ? "%" : q.unit.amt === 1 && q.unit.label === u[0].label ? (e.base === "serving" ? "srv" : e.base) : q.unit.label } };
  // An entry with more than one unit (g and slice, % and serving) switches unit on a tap: only how it reads changes,
  // never the amount (rounding into a big unit could otherwise zero it).
  const units = (e: Entry) => entryUnits(e, state.foods, state.recipes);
  const from = (e: Entry) => e.src.kind === "recipe" ? "Dish · from a recipe" : e.src.kind === "cook" ? "Dish · from the fridge" : e.src.kind === "food" ? state.foods.find((f) => f.id === (e.src as { id: string }).id)?.brand : e.src.kind === "quick" ? "Estimate" : undefined;
  return <>
    <div class="lbl it-head"><span>{p.head}</span><span>{unit()}</span></div>
    <div class="it-list">
      <For each={p.items}>{(e, i) => <div class="it-row">
        <div class="it-name"><div>{e.name}</div><Show when={from(e)}><small>{from(e)}</small></Show></div>
        <label class="mono it-amt"><input {...numberField()} aria-label={`${e.name} amount`} value={amt(e).n} style={{ width: `${Math.max(2, String(amt(e).n).length) + 1}ch` }}
          onInput={(ev) => p.onChange(i(), withQty(e, Math.max(0, Number(ev.currentTarget.value) || 0), amt(e).u))} />
          <Show when={units(e).length > 1} fallback={amt(e).label}><button class="it-unit" aria-label={`${e.name} unit`} onClick={(ev) => { ev.preventDefault(); const us = units(e); const nx = us[(us.findIndex((u) => u.label === amt(e).u.label) + 1) % us.length]; p.onChange(i(), withUnit(e, nx)); }}>{amt(e).label}</button></Show></label>
        <span class="mono it-kc">{E(macrosOf(e).kcal).replace(/ .*/, "")}</span>
        <button class="it-x" aria-label={`Remove ${e.name}`} onClick={() => p.onRemove(i())}><X size={14} /></button>
      </div>}</For>
      <button class="it-add af-open" onClick={p.add}>+ {p.addLabel}</button>
    </div>
  </>;
}
// Four figures in a quiet wash: energy and the three macros, or whatever a builder sums to.
export function Figures(p: { items: { v: string; l: string; c?: string }[] }) {
  return <div class="figs"><For each={p.items}>{(x) => <div><div class="mono" style={x.c ? { color: x.c } : undefined}>{x.v}</div><div class="lbl">{x.l}</div></div>}</For></div>;
}
// A builder's header: back, a small label over the title (which can hold a control), and one quiet action.
export function BHead(p: { onBack: () => void; label: JSX.Element; title: JSX.Element; action?: JSX.Element }) {
  return <div class="bh2"><button class="bh2-back" aria-label="Back" onClick={p.onBack}><ChevronLeft size={18} /></button>
    <div class="bh2-mid"><div class="lbl">{p.label}</div><div class="bh2-t">{p.title}</div></div><div class="bh2-act">{p.action}</div></div>;
}
// The commit at a builder's foot: the verb, and under it what will happen.
export function Commit(p: { onClick: () => void; disabled?: boolean; label: string; sub?: string }) {
  return <Button variant="primary" size="lg" class="block commit" disabled={p.disabled} onClick={() => { haptic("confirm"); p.onClick(); }}><span>{p.label}</span><Show when={p.sub}><small>{p.sub}</small></Show></Button>;
}
