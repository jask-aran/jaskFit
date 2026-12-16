// Add: search your foods (most recently used first), or make a new one by hand.
import { For, Show, createMemo, createSignal } from "solid-js";
import { Search, ScanBarcode, Plus } from "lucide-solid";
import { state, putFood } from "./store/store";
import { perLabel } from "./domain/entry";
import type { Base, Food } from "./domain/types";
import { Sheet, num } from "./ui/kit";
import { close, setSheet, uid } from "./nav";

export function Add() {
  const [q, setQ] = createSignal("");
  const foods = createMemo(() => {
    const s = q().trim().toLowerCase();
    return [...state.foods].filter((f) => !s || `${f.name} ${f.brand ?? ""}`.toLowerCase().includes(s)).sort((a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0)).slice(0, 60);
  });
  return <Sheet title="Add food" onClose={close} bottom tall>
    <label class="search"><Search size={18} /><input class="input" placeholder="Search your foods" value={q()} onInput={(e) => setQ(e.currentTarget.value)} autofocus /></label>
    <div class="row-btns">
      <button class="btn" onClick={() => setSheet({ name: "scan" })}><ScanBarcode size={18} />Scan</button>
      <button class="btn" onClick={() => setSheet({ name: "newFood" })}><Plus size={18} />New food</button>
    </div>
    <Show when={foods().length} fallback={<div class="empty">{state.foods.length ? "No match." : "No saved foods yet. Scan one or make a new one."}</div>}>
      <div class="list">
        <For each={foods()}>{(f) => <button class="item" onClick={() => setSheet({ name: "amount", food: f })}>
          <span class="n"><b>{f.name}</b><small>{[f.brand, `${Math.round(f.per.kcal)} kcal / ${perLabel(f.base)}`].filter(Boolean).join(" · ")}</small></span>
        </button>}</For>
      </div>
    </Show>
  </Sheet>;
}

// New food from the nutrition panel: per 100 g, per 100 ml, or per serving, plus an optional serving size.
export function NewFood(p: { barcode?: string }) {
  const [name, setName] = createSignal("");
  const [base, setBase] = createSignal<Base>("g");
  const [v, setV] = createSignal({ kcal: "", p: "", c: "", f: "", serving: "" });
  const set = (k: keyof ReturnType<typeof v>) => (e: InputEvent & { currentTarget: HTMLInputElement }) => setV((o) => ({ ...o, [k]: e.currentTarget.value }));
  const ok = () => name().trim() && num(v().kcal) !== undefined;
  const save = async () => {
    const s = num(v().serving);
    const f: Food = { id: uid(), name: name().trim(), barcode: p.barcode, base: base(), source: "mine",
      per: { kcal: num(v().kcal) ?? 0, p: num(v().p) ?? 0, c: num(v().c) ?? 0, f: num(v().f) ?? 0 },
      units: base() !== "serving" && s ? [{ label: `serving (${s} ${base()})`, amt: s }] : [] };
    await putFood(f); setSheet({ name: "amount", food: f });
  };
  const F = (label: string, k: keyof ReturnType<typeof v>, unit: string) =>
    <label class="field"><span>{label}</span><div class="input-unit"><input class="input mono" inputmode="decimal" value={v()[k]} onInput={set(k)} /><em>{unit}</em></div></label>;

  return <Sheet title="New food" onClose={close} foot={<button class="btn primary block" disabled={!ok()} onClick={save}>Save and choose amount</button>}>
    <Show when={p.barcode}><p class="muted">Barcode <span class="mono">{p.barcode}</span> isn't on Open Food Facts. Copy the numbers from the label.</p></Show>
    <label class="field"><span>Name</span><input class="input" value={name()} onInput={(e) => setName(e.currentTarget.value)} autofocus /></label>
    <div class="field"><span>Nutrition is given per</span>
      <div class="seg">{(["g", "ml", "serving"] as Base[]).map((b) => <button aria-pressed={base() === b} onClick={() => setBase(b)}>{perLabel(b)}</button>)}</div></div>
    <div class="grid2">
      {F("Energy", "kcal", "kcal")}{F("Protein", "p", "g")}{F("Carbs", "c", "g")}{F("Fat", "f", "g")}
    </div>
    <Show when={base() !== "serving"}>{F("Serving size (optional)", "serving", base())}</Show>
  </Sheet>;
}
