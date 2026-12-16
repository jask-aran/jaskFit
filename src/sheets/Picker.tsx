import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import { Camera, Plus, Sparkles, CookingPot, Search, X } from "lucide-solid";
import { resetDraft } from "./draft";
import { state, putFood } from "../store/store";
import { fridge, cookPer100, uid, ofGrams } from "../domain/calc";
import { open, E, unit } from "../ctx";
import { Spinner } from "../ui/kit";
import { estimateText, aiAvailable } from "../services/ai";
import { pickFood, setPicking, pickQuery, setPickQuery } from "./pick";
import { setPendingPhoto } from "./Scan";
import { PhotoInput } from "./PhotoButton";
import type { Food, Macros } from "../domain/types";
import { perLabel } from "../domain/entry";

// The one way to add a food item, embedded inline in the meal and cook builders.
export function Picker(p: { target: "meal" | "cook"; canClose?: boolean; only?: "fridge" | "recipes" }) {
  const show = (k: "fridge" | "foods" | "recipes" | "extra") => !p.only || p.only === k;
  const [q, setQ] = createSignal("");
  const ql = () => q().trim().toLowerCase();
  const foods = createMemo(() => state.foods.filter((f) => !ql() || `${f.name} ${f.brand ?? ""}`.toLowerCase().includes(ql())).sort((a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0)).slice(0, 40));
  const inFridge = createMemo(() => p.target !== "cook" ? fridge(state.events).filter((x) => !ql() || x.cook.name.toLowerCase().includes(ql())) : []);
  const [ai, setAi] = createSignal(false); aiAvailable().then(setAi);
  const [busy, setBusy] = createSignal(false); const [err, setErr] = createSignal("");
  const [est, setEst] = createSignal<{ name: string; g: number; per100: Macros }[]>([]);
  const describe = async () => { setBusy(true); setErr(""); try { setEst(await estimateText(q())); } catch (e: any) { setErr(e?.message ?? "Couldn't estimate"); } setBusy(false); };
  const useEst = async (it: { name: string; g: number; per100: Macros }) => { const f: Food = { id: uid(), name: it.name, base: "g", per: it.per100, units: [{ label: `portion (${Math.round(it.g)} g)`, amt: Math.round(it.g) }], source: "estimate" }; await putFood(f); pickFood(f, p.target); };
  // Typed from the Plus menu: search for it, and if none of your foods match, have Claude estimate it straight away.
  onMount(async () => { const t = pickQuery(); if (!t) return; setPickQuery(""); setQ(t); if (!foods().length && await aiAvailable()) describe(); });
  const recipes = createMemo(() => p.target === "meal" ? state.recipes.filter((r) => !ql() || r.name.toLowerCase().includes(ql())).slice(0, 5) : []);
  return <div class="pk">
    <div class="pk-field"><Search size={18} />
      <input autofocus placeholder={p.only === "fridge" ? "Search the fridge" : p.only === "recipes" ? "Search recipes" : p.target === "cook" ? "Add an ingredient" : "Add food, or describe it"} value={q()} onInput={(e) => { setQ(e.currentTarget.value); setEst([]); }} onKeyDown={(e) => { if (e.key === "Enter" && q().trim() && !foods().length && ai()) describe(); if (e.key === "Escape") setPicking(null); }} aria-label="Search foods" />
      <button class="pk-btn" aria-label="Scan" onClick={() => open({ name: "scan", target: p.target })}><Camera size={17} /></button>
      <Show when={p.canClose}><button class="pk-btn" aria-label="Close search" onClick={() => setPicking(null)}><X size={16} /></button></Show>
    </div>
    <Show when={show("fridge") && inFridge().length}><div class="lbl">From the fridge</div>
      <div class="list"><For each={inFridge()}>{(x) => <button class="row tap" onClick={() => open({ name: "eatCook", cookId: x.cook.id, target: p.target })}><span class="main">{x.cook.name}<div class="sub">{x.left} g left</div></span><span class="val">{E(cookPer100(x.cook).kcal)}/100 g</span></button>}</For></div></Show>
    <Show when={show("foods") && foods().length}><div class="lbl">{ql() ? "Your foods" : "Recent"}</div>
      <div class="list"><For each={foods().slice(0, ql() ? 40 : 6)}>{(f) =>
        <button class="row tap" onClick={() => pickFood(f, p.target)}><span class="main">{f.name}<Show when={f.brand}><div class="sub">{f.brand}</div></Show></span><span class="val">{E(f.per.kcal)}/{perLabel(f.base)}</span><Plus size={16} class="add" /></button>}</For></div></Show>
    <Show when={show("recipes") && recipes().length}><div class="lbl">Recipes</div>
      <div class="list"><For each={recipes()}>{(r) => <button class="row tap" onClick={() => open({ name: "cook", recipeId: r.id, forMeal: true })}><span class="main">{r.name}<div class="sub">{r.yieldG ? `Makes ${r.yieldG} g · ` : ""}{r.ingredients.length} ingredient{r.ingredients.length === 1 ? "" : "s"}</div></span><CookingPot size={16} class="add" /></button>}</For></div></Show>
    <Show when={show("extra") && q().trim() && ai()}>
      <div class="lbl">Not in your foods?</div>
      <Show when={!est().length} fallback={<div class="list"><For each={est()}>{(it) => <button class="row tap" onClick={() => useEst(it)}><span class="main">{it.name}<div class="sub">~{Math.round(it.g)} g · estimate</div></span><span class="val">{E(ofGrams(it.per100, it.g).kcal)}</span><Plus size={16} class="add" /></button>}</For></div>}>
        <button class="row tap" onClick={describe} disabled={busy()}><Show when={busy()} fallback={<Sparkles size={17} />}><Spinner /></Show><span class="main">Estimate "{q().trim()}"<div class="sub">Claude guesses the portion and macros</div></span></button>
        <Show when={err()}><div class="notice"><span class="dot bad" />{err()}</div></Show>
      </Show>
    </Show>
    <Show when={p.only && !(p.only === "fridge" ? inFridge().length : recipes().length)}><div class="pm-empty">{p.only === "fridge" ? "Nothing in the fridge" : "No recipes yet"}</div></Show>
    <Show when={!p.only}><div class="list" style={{ "margin-top": "8px" }}>
      <button class="row tap" onClick={() => open({ name: "food", then: p.target, name0: q().trim() || undefined })}><Plus size={17} /><span class="main">Enter it manually<div class="sub">Type in the numbers from a label</div></span></button>
      <Show when={p.target === "meal" && !ql()}><button class="row tap" onClick={() => { resetDraft(); open({ name: "cook", forMeal: true }); }}><CookingPot size={17} /><span class="main">Cook something<div class="sub">Eat some now, the rest goes to the fridge</div></span></button></Show>
    </div></Show>
  </div>;
}
