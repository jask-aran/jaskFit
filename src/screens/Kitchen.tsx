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
  const [more, setMore] = createSignal<string | null>(null);
  return <div class="screen">
    <div class="hdr pg-hdr">
      <b class="pg-t">{props.page === "fridge" ? "Fridge" : "Recipes"}</b>
      <button class="round" aria-label="Settings" onClick={() => open({ name: "settings" })}><Gear size={16} /></button>
    </div>
    <Show when={props.page === "fridge"}><div class="section" style={{ "padding-top": "8px" }}><Seg label="Fridge" value={sub()} onChange={setSub} class="wide" options={[{ v: "fridge", label: `Leftovers${items().length ? ` · ${items().length}` : ""}` }, { v: "foods", label: `Foods${state.foods.length ? ` · ${state.foods.length}` : ""}` }]} /></div></Show>
    <Show when={tab() === "fridge"}>
      <div class="section">
        <Show when={items().length} fallback={<div class="k-empty"><Refrigerator size={26} /><div>Nothing in the fridge</div><span>Finish a cook and the leftovers land here, weighed.</span><button class="btn sm" onClick={() => { resetDraft(); open({ name: "cook" }); }}><CookingPot size={15} /> Start a cook</button></div>}>
          <div class="list fr-list"><For each={items()}>{(it) => { const per = cookPer100(it.cook); const left = () => ofGrams(per, it.left); const pct = () => it.left / it.cook.cookedG * 100; return <div class="fr-row" classList={{ open: more() === it.cook.id }}>
            <button class="fr-main" aria-expanded={more() === it.cook.id} onClick={() => setMore(more() === it.cook.id ? null : it.cook.id)}>
              <span class="main"><b>{it.cook.name}</b>
                <span class="sub"><Show when={it.ageDays >= 4}><span class="dot warn" /> </Show>{it.ageDays === 0 ? "Today" : it.ageDays === 1 ? "Yesterday" : `${it.ageDays} days`} · {E(per.kcal)}/100 g</span>
                <span class="fr-mac mono"><i class="p">P {Math.round(left().p)}</i><i class="c">C {Math.round(left().c)}</i><i class="f">F {Math.round(left().f)}</i></span></span>
              <span class="fr-r"><span class="mono">{it.left}<small> / {it.cook.cookedG} g</small></span><span class="sub mono">{E(left().kcal)} {unit()}</span><span class="fr-bar"><i style={{ width: `${pct()}%` }} /></span></span>
            </button>
            <Show when={more() === it.cook.id}><div class="fr-acts">
              <button class="btn sm primary" onClick={() => open({ name: "eatCook", cookId: it.cook.id })}>Eat some</button>
              <button class="btn sm" onClick={() => ateRest(it.cook.id)}>Ate the rest</button>
              <button class="btn sm" onClick={() => threw(it.cook.id)}>Threw out</button>
              <button class="btn sm" onClick={() => open({ name: "reconcile", cookId: it.cook.id })}>Weigh it</button>
              <button class="btn sm" onClick={() => open({ name: "cook", cookId: it.cook.id })}>Edit</button>
            </div></Show>
          </div>; }}</For></div>
        </Show>
      </div>
    </Show>
    <Show when={tab() === "recipes"}>
      <div class="section"><div class="list">
        <For each={[...state.recipes].sort((a, b) => a.name.localeCompare(b.name))}>{(r) => {
          const per = () => cookPer100({ ingredients: r.ingredients, cookedG: r.yieldG });
          return <div class="row tap" role="button" tabindex="0" onClick={() => open({ name: "recipe", recipeId: r.id })}><span class="main"><div>{r.name}</div><div class="sub">{r.ingredients.map((i) => i.name).slice(0, 3).join(", ")}{r.ingredients.length > 3 ? ` +${r.ingredients.length - 3}` : ""}</div></span><span class="val">{r.yieldG ? `${r.yieldG} g · ` : ""}{E(per().kcal)}/100 g</span><button class="btn sm" aria-label={`Cook ${r.name}`} onClick={(e) => { e.stopPropagation(); open({ name: "cook", recipeId: r.id }); }}><CookingPot size={14} /> Cook</button></div>; }}</For>
        <button class="row tap" onClick={() => open({ name: "recipe" })}><Plus size={17} /><span class="main">New recipe</span></button>
      </div></div>
    </Show>
    <Show when={tab() === "foods"}>
      <div class="section">
        <div class="pk-field" style={{ "margin-top": "-6px" }}><Search size={18} /><input placeholder="Search, or scan to add" value={q()} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search your foods" /><button class="pk-btn" aria-label="Scan to add a food" onClick={() => open({ name: "scan", target: "library" })}><Camera size={17} /></button></div>
        <div class="list">
          <For each={foods()}>{(f) => <button class="row tap" onClick={() => open({ name: "food", foodId: f.id })}>
            <span class="main"><div>{f.name}</div><Show when={f.brand || f.units.length || f.source === "estimate"}><div class="sub">{[f.brand, f.units[0]?.label, f.source === "estimate" && "estimate"].filter(Boolean).join(" · ")}</div></Show></span><span class="val">{E(f.per.kcal)}/{perLabel(f.base)}</span></button>}</For>
          <button class="row tap" onClick={() => open({ name: "food", name0: q().trim() || undefined })}><Plus size={17} /><span class="main">Add food<div class="sub">Per 100 g, 100 ml or per serving, with its units</div></span></button>
        </div>
      </div>
    </Show>
  </div>;
}
