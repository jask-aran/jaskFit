import { For, Show, createSignal, type JSX } from "solid-js";
import { X } from "lucide-solid";
import { E, unit } from "../ctx";
import { MacroLine } from "../ui/kit";
import { ofGrams } from "../domain/calc";
import { ServingChips } from "./ServingChips";
import type { Macros } from "../domain/types";

// Shared pieces of the meal and cook builders, so both read as the same kind of list.

// The overlay for a builder: close, then the name as the title, then whatever sits on the right (a time, a delete).
export function BuilderPanel(p: { label: string; onClose: () => void; head: JSX.Element; right?: JSX.Element; children: JSX.Element; foot: JSX.Element }) {
  return <><div class="scrim" onClick={p.onClose} /><div class="panel frost" role="dialog" aria-label={p.label}>
    <div class="bld-head"><button class="icon-btn" aria-label="Close" onClick={p.onClose}><X size={20} /></button><div class="bld-name">{p.head}</div>{p.right}</div>
    <div class="body">{p.children}</div>
    <div class="foot">{p.foot}</div>
  </div></>;
}

// Running total: big energy, macros, and a bar showing where the energy comes from.
export function Totals(p: { m: Macros; note?: string }) {
  const kc = () => Math.max(1, p.m.p * 4 + p.m.c * 4 + p.m.f * 9);
  return <div class="bld-tot">
    <div class="bld-tot-row"><span><span class="k">{E(p.m.kcal)}</span><span class="muted"> {unit()}{p.note ? ` · ${p.note}` : ""}</span></span><MacroLine m={p.m} /></div>
    <div class="bld-bar"><i style={{ width: `${p.m.p * 4 / kc() * 100}%`, background: "var(--p)" }} /><i style={{ width: `${p.m.c * 4 / kc() * 100}%`, background: "var(--c)" }} /><i style={{ width: `${p.m.f * 9 / kc() * 100}%`, background: "var(--f)" }} /></div>
  </div>;
}

export type Line = { name: string; g: number; per100: Macros; foodId?: string; tag?: string; fixed?: string };
// The item list. Tapping a row opens it to show its serving sizes; grams are always editable in place.
export function Lines(p: { numbered?: boolean; items: Line[]; onGrams: (i: number, g: number, serving?: string) => void; onRemove: (i: number) => void; after: JSX.Element }) {
  const [open, setOpen] = createSignal(-1);
  return <div class="bld-list">
    <For each={p.items}>{(it, i) => <div class="bld-row" classList={{ open: open() === i() }}>
      <div class="bld-line" onClick={(e) => { if ((e.target as HTMLElement).closest("input,button")) return; setOpen(open() === i() ? -1 : i()); }}>
        <Show when={p.numbered}><span class="bld-n mono">{i() + 1}</span></Show><span class="nm"><span class="t">{it.name}<Show when={it.tag}><span class="faint"> · {it.tag}</span></Show></span><MacroLine m={ofGrams(it.per100, it.g || 0)} /></span>
        <Show when={!it.fixed} fallback={<span class="mg">{it.fixed}</span>}><span class="mg"><input class="mono" inputmode="decimal" type="number" value={it.g} aria-label={`${it.name} grams`} onInput={(e) => p.onGrams(i(), Number(e.currentTarget.value) || 0)} />g</span></Show>
        <span class="mono kc">{E(ofGrams(it.per100, it.g || 0).kcal)}</span>
      </div>
      <Show when={open() === i()}><div class="bld-more"><ServingChips foodId={it.foodId} g={it.g} onPick={(l, g) => p.onGrams(i(), g, l)} /><button class="bld-rm" onClick={() => { setOpen(-1); p.onRemove(i()); }}><X size={14} /> Remove</button></div></Show>
    </div>}</For>
    {p.after}
  </div>;
}

// A row in an "after" section: label and sub on the left, a control on the right.
export function SetRow(p: { title: string; sub?: JSX.Element; children: JSX.Element }) {
  return <div class="row"><div class="main"><div>{p.title}</div><Show when={p.sub}><div class="sub">{p.sub}</div></Show></div>{p.children}</div>;
}
export function GramField(p: { label: string; value?: number; placeholder?: string; onInput: (v: number | undefined) => void }) {
  return <span class="bld-gf"><input class="mono" type="number" inputmode="decimal" aria-label={p.label} value={p.value ?? ""} placeholder={p.placeholder ?? "0"} onInput={(e) => p.onInput(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} /><span>g</span></span>;
}
