import { For, Show, createMemo, createSignal } from "solid-js";
import { ChevronLeft, Plus, Settings as Gear, Refrigerator, CookingPot, Ellipsis, Search, Camera } from "lucide-solid";
import { resetDraft } from "../sheets/draft";
import { state, putEvent, deleteEvent } from "../store/store";
import { fridge, cookPer100, ofGrams, oneItemMeal } from "../domain/calc";
import { fromCook, perLabel } from "../domain/entry";
import { send, open, E, unit, logTime } from "../ctx";
import { Seg, toast } from "../ui/kit";
import { uid } from "../domain/calc";
import type { Discard } from "../domain/types";

export default function Kitchen(props: { page: "fridge" | "recipes" }) {
  // Fridge holds what you have: leftovers from cooks, and your foods. Recipes holds templates.
  const [sub, setSub] = createSignal<"fridge" | "foods">("fridge");
  const tab = () => props.page === "recipes" ? "recipes" : sub();
  const items = createMemo(() => fridge(state.events));
  const [q, setQ] = createSignal("");
  const foods = createMemo(() => [...state.foods].filter((f) => f.name.toLowerCase().includes(q().toLowerCase())).sort((a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0)));
  const ateRest = async (cookId: string) => { const it = items().find((x) => x.cook.id === cookId)!; const m = oneItemMeal(logTime(), fromCook(it.cook, it.left)); await putEvent(m); toast(`Logged the rest · ${E(ofGrams(cookPer100(it.cook), it.left).kcal)} ${unit()}`, () => deleteEvent(m)); };
  const threw = async (cookId: string) => { const it = items().find((x) => x.cook.id === cookId)!; const d: Discard = { id: uid(), kind: "discard", at: Date.now(), cookId, g: it.left, reason: "threw" }; await putEvent(d); toast(`Threw out ${it.left} g`, () => deleteEvent(d)); };
  const eaten = (cookId: string) => state.events.filter((e) => e.kind === "meal" && e.items.some((x) => x.src.kind === "cook" && x.src.id === cookId)).length;
  const cooked = (rid: string) => state.events.filter((e) => e.kind === "cook" && e.recipeId === rid).length;
  const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short" });
  const ready = () => items().reduce((t, it) => t + ofGrams(cookPer100(it.cook), it.left).kcal, 0);
  // Laid out to the design board's Kitchen screen (project/Kitchen.dc.html).
  return <div class="screen">
    <div class="kt-top"><span /><b>{props.page === "fridge" ? "Fridge" : "Recipes"}</b><button class="kt-gear" aria-label="Settings" onClick={() => open({ name: "settings" })}><Gear size={17} /></button></div>
    <Show when={props.page === "fridge"}>
      <div class="bh" style={{ "justify-content": "flex-start" }}><b>In the fridge</b><span class="mono">{items().length} · {E(ready())} {unit()} ready</span></div>
      <div class="kt-list">
        <For each={items()} fallback={<div class="kt-empty">Nothing yet <span>· finish a cook and the leftovers land here</span></div>}>{(it) => { const per = cookPer100(it.cook); return <div class="kt-item">
          <button class="kt-head" onClick={() => open({ name: "eatCook", cookId: it.cook.id })}><span>{it.cook.name}</span><span class="mono">{it.ageDays === 0 ? "made today" : `cooked ${day(it.cook.at)}`}</span></button>
          <div class="kt-bar"><i style={{ width: `${Math.min(100, it.left / it.cook.cookedG * 100)}%` }} /></div>
          <div class="kt-meta"><span class="mono">{it.left.toLocaleString()} / {it.cook.cookedG.toLocaleString()} g left · {(per.kcal / 100).toFixed(2)} {unit()}/g</span><span>{eaten(it.cook.id) ? `eaten ${eaten(it.cook.id)}×` : "untouched"}</span></div>
          <Show when={it.ageDays >= 4}><div class="kt-warn"><span class="dot warn" />Day {it.ageDays + 1}. Ate it, or toss? <button onClick={() => ateRest(it.cook.id)}>Ate it</button> · <button onClick={() => threw(it.cook.id)}>Threw out</button></div></Show>
          <div class="kt-acts"><button onClick={() => open({ name: "eatCook", cookId: it.cook.id })}>Eat some</button><button onClick={() => ateRest(it.cook.id)}>Ate the rest</button><button onClick={() => threw(it.cook.id)}>Threw out</button><button onClick={() => open({ name: "reconcile", cookId: it.cook.id })}>Weigh what's left</button></div>
        </div>; }}</For>
      </div>
      <div class="bh" style={{ "padding-top": "16px" }}><b>My foods</b><button onClick={() => open({ name: "food", name0: q().trim() || undefined })}>+ New</button></div>
      <div class="kt-list">
        <div class="kt-search"><Search size={15} /><input placeholder="Search my foods" value={q()} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search my foods" /><button aria-label="Scan to add a food" onClick={() => open({ name: "scan", target: "library" })}><Camera size={16} /></button></div>
        <For each={foods()}>{(f) => <button class="kt-row" onClick={() => open({ name: "food", foodId: f.id })}><span>{f.name}<Show when={f.brand}><span class="muted"> · {f.brand}</span></Show></span><span class="mono">{E(f.per.kcal)}/{perLabel(f.base)}</span></button>}</For>
      </div>
    </Show>
    <Show when={props.page === "recipes"}>
      <div class="bh"><b>Recipes</b><button onClick={() => open({ name: "recipe" })}>+ New</button></div>
      <div class="kt-list">
        <For each={[...state.recipes].sort((a, b) => a.name.localeCompare(b.name))} fallback={<div class="kt-empty">Nothing yet</div>}>{(r) => <div class="kt-row" role="button" tabindex="0" onClick={() => open({ name: "recipe", recipeId: r.id })}>
          <span>{r.name}</span><span class="kt-rr"><span class="mono">{cooked(r.id) ? `cooked ${cooked(r.id)}×` : `${r.ingredients.length} ingredients`}</span><button class="kt-cook" aria-label={`Cook ${r.name}`} onClick={(e) => { e.stopPropagation(); open({ name: "cook", recipeId: r.id }); }}>Cook</button></span></div>}</For>
      </div>
    </Show>
  </div>;
}
