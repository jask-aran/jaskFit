import { haptic } from "@/components/ui/haptics";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/controls";
import { For, Show, createMemo, createSignal } from "solid-js";
import { ChevronLeft, Search, Camera, Check } from "lucide-solid";
import { state, putFood } from "../store/store";
import { fridge, cookPer100, uid, KJ, byRecent, withMeal } from "../domain/calc";
import { meal } from "./mealDraft";
import { draft as cookDraft } from "./draft";
import { fromRecipe, perLabel, quickAdd } from "../domain/entry";
import { excludedRecipes } from "../domain/recipes";
import { GENERIC } from "../domain/generic";
import type { Entry } from "../domain/types";
import { back, open, E, unit, toU } from "../ctx";
import { offLookup } from "../services/off";
import { readPhoto, aiAvailable } from "../services/ai";
import { shrink } from "../services/barcode";
import { LiveCam, type CamHandle } from "../ui/LiveCam";
import { NumInput, Seg, Spinner } from "../ui/kit";
import { addTo } from "./pick";
import { fromFood, fromCook, macrosOf } from "../domain/entry";
import { toast } from "../ui/kit";
import type { Base, Food } from "../domain/types";

// Add food: the one screen for putting a food item into a meal (target "meal") or an ingredient into a recipe or cook
// ("cook"). The camera is live the whole time: a barcode in view finds the product (your ingredients, then Open Food
// Facts); the shutter reads a nutrition label into a new ingredient, which you name. Below it, search what you have.
type Draft = { name: string; barcode?: string; base: Base; kcal?: number; p?: number; c?: number; f?: number; serving?: number };

export default function AddFood(p: { target: "meal" | "cook" }) {
  const forMeal = p.target === "meal";
  const [q, setQ] = createSignal("");
  const [busy, setBusy] = createSignal<string>();
  const [note, setNote] = createSignal<string>();
  const [draft, setDraft] = createSignal<Draft | null>(null);
  let cam: CamHandle | undefined, fileIn!: HTMLInputElement;

  const ql = () => q().trim().toLowerCase();
  const has = (s: string) => !ql() || s.toLowerCase().includes(ql());
  const foods = createMemo(() => state.foods.filter((f) => has(`${f.name} ${f.brand ?? ""}`)).sort(byRecent(state.events)).slice(0, ql() ? 40 : 8));
  // Recipes can be dishes in a meal and ingredients of a cook or another recipe (a batch of sauce in a bowl).
  const excluded = createMemo(() => excludedRecipes(state.recipes, forMeal ? undefined : cookDraft.recipeId));
  const recipes = createMemo(() => state.recipes.filter(r => !excluded().has(r.id) && has(r.name)).slice(0, 8));
  // Common foods (domain/generic.ts) once you type: the ones you haven't already saved.
  const generic = createMemo(() => ql() ? GENERIC.filter((g) => has(g.name) && !state.foods.some((f) => f.id === g.id)).slice(0, 12) : []);
  const addGeneric = async (g: Food) => { const f = { ...g }; await putFood(f); put(fromFood(f)); };
  // Quick add: a name and the energy (macros if you know them), for a meal you can't weigh.
  type Quick = { name: string; kcal?: number; p?: number; c?: number; f?: number };
  const [quickD, setQuickD] = createSignal<Quick | null>(null);
  const setQ2 = (patch: Partial<Quick>) => setQuickD((d) => ({ ...d!, ...patch }));
  const addQuick = () => { const d = quickD()!; put(quickAdd(d.name.trim(), { kcal: (d.kcal ?? 0) / k(), p: d.p ?? 0, c: d.c ?? 0, f: d.f ?? 0 })); setQuickD(null); setQ(""); };
  const leftovers = createMemo(() => forMeal ? fridge(withMeal(state.events, meal)).filter((x) => has(x.cook.name)) : []);

  // Everything added on this trip: a count per source on its row, and a total in the foot.
  const [added, setAdded] = createSignal<Entry[]>([]);
  const n = (id: string) => added().filter((e) => (e.src as { id?: string }).id === id).length;
  const put = (e: Entry) => { haptic("press"); addTo([e], p.target); setAdded((l) => [...l, e]); toast(`Added ${e.name}`); };
  const add = (f: Food) => { put(fromFood(f)); };
  // A fridge portion goes in at what you last had of that cook, else a quarter of the pot, never more than is left.
  const usual = (cookId: string, potG: number, left: number) => { let last: number | undefined; for (const e of state.events) if (e.kind === "meal") for (const it of e.items) if (it.src.kind === "cook" && it.src.id === cookId) last = it.amt; return Math.min(left, Math.round(last ?? potG / 4)); };
  const total = () => added().reduce((t, e) => t + macrosOf(e).kcal, 0);
  const onCode = async (code: string) => {
    if (busy() || draft()) return;
    const mine = state.foods.find((f) => f.barcode === code);
    if (mine) return add(mine);
    setBusy(`Looking up ${code}…`); setNote();
    try { const f = await offLookup(code, uid()); if (f) { await putFood(f); return add(f); } } catch {}
    setBusy(); setDraft({ name: "", barcode: code, base: "g" }); setNote("Not found. Take a photo of its nutrition label, or type the numbers.");
  };
  const onLabel = async (photo: Blob) => {
    const d = draft() ?? { name: q().trim(), base: "g" as Base };
    if (!(await aiAvailable())) { setDraft(d); setNote("Reading labels needs the hosted app. Type the numbers from the label."); return; }
    setBusy("Reading the label…"); setNote();
    try {
      const r = await readPhoto(await shrink(photo), []);
      if (r.kind === "label" || r.kind === "product") {
        const g = r.food, s = g.servings?.find((x) => x.g > 0);
        setDraft({ ...d, name: d.name || "", base: "g", kcal: Math.round(toU(g.per100.kcal)), p: g.per100.p, c: g.per100.c, f: g.per100.f, serving: s?.g });
        setNote(d.name ? undefined : "Read from the label. Give it a name.");
      } else { setDraft(d); setNote("Couldn't read a label in that photo. Type the numbers, or try again."); }
    } catch (e: any) { setDraft(d); setNote(e?.message ?? "Couldn't read the label."); }
    setBusy();
  };
  const shoot = async () => { const b = await cam?.shot(); if (b) onLabel(b); else fileIn.click(); };

  const k = () => unit() === "kJ" ? KJ : 1;
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d!, ...patch }));
  const ok = () => !!draft()?.name.trim() && draft()?.kcal !== undefined;
  const save = async () => {
    const d = draft()!;
    const food: Food = { id: uid(), name: d.name.trim(), barcode: d.barcode, base: d.base,
      per: { kcal: (d.kcal ?? 0) / k(), p: d.p ?? 0, c: d.c ?? 0, f: d.f ?? 0 },
      units: d.base !== "serving" && d.serving ? [{ label: `serving (${d.serving} ${d.base})`, amt: d.serving }] : [] };
    await putFood(food); add(food); setDraft(null); setNote();
  };

  return <div class="full addfood" role="dialog" aria-label={forMeal ? "Add food" : "Add ingredient"}>
    <div class="bhdr">
      <button class="icon-btn" aria-label="Back" onClick={() => quickD() ? setQuickD(null) : draft() ? (setDraft(null), setNote()) : back()}><ChevronLeft size={22} /></button>
      <b>{quickD() ? "Quick add" : draft() ? "New ingredient" : forMeal ? "Add food" : "Add ingredient"}</b><div />
    </div>
    <Show when={!quickD()}><div class="af-cam-wrap">
      <LiveCam class="af-cam" ref={(h) => (cam = h)} onCode={onCode} fallback={<div class="af-cam-off"><Camera size={22} /><span>Camera unavailable. The shutter takes a photo instead.</span></div>}>
        <Show when={busy()}><div class="af-busy"><Spinner /><span>{busy()}</span></div></Show>
        <button class="af-shutter" aria-label="Photo of the nutrition label" onClick={shoot}><span>Scan label</span></button>
        <input ref={fileIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) onLabel(f); e.currentTarget.value = ""; }} />
      </LiveCam>
      <div class="af-hint">{draft() ? "Scan the nutrition label to fill this in" : "Point at a barcode, or scan a label for something new"}</div>
    </div></Show>

    <div class="body">
      <Show when={note()}><div class="notice"><span class="dot warn" />{note()}</div></Show>
      <Show when={quickD()}>
        <div class="fe-tab">
          <label class="fe-row"><span>Name</span><input value={quickD()!.name} placeholder="Quick add" onInput={(e) => setQ2({ name: e.currentTarget.value })} aria-label="Quick add name" /></label>
          <QuickFig label="Energy" unit={unit()} value={quickD()!.kcal} onInput={(v) => setQ2({ kcal: v })} />
          <QuickFig label="Protein" unit="g" value={quickD()!.p} onInput={(v) => setQ2({ p: v })} color="var(--p)" />
          <QuickFig label="Carbs" unit="g" value={quickD()!.c} onInput={(v) => setQ2({ c: v })} color="var(--c)" />
          <QuickFig label="Fat" unit="g" value={quickD()!.f} onInput={(v) => setQ2({ f: v })} color="var(--f)" />
        </div>
      </Show>
      <Show when={!quickD()}><Show when={draft()} fallback={<>
        <div class="pk-field"><Search size={18} /><input placeholder={forMeal ? "Search ingredients and dishes" : "Search ingredients"} value={q()} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search" /></div>
        <div class="list"><Row element="button" onClick={() => setQuickD({ name: q().trim() })} label={ql() ? `Quick add “${q().trim()}”` : "Quick add"} /></div>
        <Show when={leftovers().length || recipes().length}><div class="lbl">{forMeal ? "Dishes" : "Recipes"}</div></Show>
        <Show when={leftovers().length}>
          <div class="list"><For each={leftovers()}>{(x) => <Row element="button" onClick={() => put(fromCook(x.cook, usual(x.cook.id, x.cook.cookedG, x.left)))} label={x.cook.name} detail={`From the fridge · ${x.left} g left`} meta={n(x.cook.id) ? "added" : `${E(cookPer100(x.cook).kcal)}/100 g`} />}</For></div></Show>
        <Show when={recipes().length}>
          <div class="list"><For each={recipes()}>{(r) => <Row element="button" onClick={() => put(fromRecipe(r))} label={r.name} detail={`Recipe · ${r.ingredients.length} ingredient${r.ingredients.length === 1 ? "" : "s"}`} meta={n(r.id) ? `added${n(r.id) > 1 ? ` ×${n(r.id)}` : ""}` : `${E(fromRecipe(r).per.kcal)}/100 g`} />}</For></div></Show>
        <Show when={foods().length}><div class="lbl">{ql() ? "Ingredients" : "Recent ingredients"}</div></Show>
        <Show when={foods().length || generic().length} fallback={<div class="faint af-empty">{state.foods.length ? "No match. Scan its barcode or label." : "Nothing saved yet. Scan a barcode or a label."}</div>}>
          <div class="list"><For each={foods()}>{(f) => <Row element="button" onClick={() => add(f)} label={f.name} detail={f.brand} meta={n(f.id) ? `added${n(f.id) > 1 ? ` ×${n(f.id)}` : ""}` : `${E(f.per.kcal)}/${perLabel(f.base)}`} />}</For></div>
        </Show>
        <Show when={generic().length}>
          <div class="lbl">Common foods</div>
          <div class="list"><For each={generic()}>{(g) => <Row element="button" onClick={() => addGeneric(g)} label={g.name} meta={`${E(g.per.kcal)}/${perLabel(g.base)}`} />}</For></div>
        </Show>
      </>}>
        <div class="af-form">
          <input class="input" placeholder="Name" value={draft()!.name} onInput={(e) => set({ name: e.currentTarget.value })} aria-label="Name" />
          <Show when={draft()!.barcode}><div class="faint mono af-code">Barcode {draft()!.barcode}</div></Show>
          <div class="af-per"><span class="lbl">Per {perLabel(draft()!.base)}</span><Seg label="Per" value={draft()!.base} onChange={(v) => set({ base: v })} options={[{ v: "g", label: "100 g" }, { v: "ml", label: "100 ml" }, { v: "serving", label: "Serving" }]} /></div>
          <div class="grid2">
            <NumInput label={`Energy ${unit()}`} value={draft()!.kcal} unit={unit()} onInput={(v) => set({ kcal: v })} />
            <NumInput label="Protein" value={draft()!.p} unit="g P" onInput={(v) => set({ p: v })} />
            <NumInput label="Carbs" value={draft()!.c} unit="g C" onInput={(v) => set({ c: v })} />
            <NumInput label="Fat" value={draft()!.f} unit="g F" onInput={(v) => set({ f: v })} />
          </div>
          <Show when={draft()!.base !== "serving"}><NumInput label="Serving size" value={draft()!.serving} unit={`${draft()!.base} serving`} placeholder="Serving size (optional)" onInput={(v) => set({ serving: v })} /></Show>
        </div>
      </Show></Show>
    </div>
    <Show when={!draft() && !quickD() && added().length}><div class="foot"><Button variant="primary" size="lg" class="block" onClick={back}>Done · {added().length} added · {E(total())}</Button></div></Show>
    <Show when={quickD()}><div class="foot"><Button variant="primary" size="lg" class="block" disabled={!quickD()!.kcal} onClick={addQuick}>Add {quickD()!.kcal ? `${Math.round(quickD()!.kcal!)} ${unit()}` : ""}</Button></div></Show>
    <Show when={draft() && !quickD()}><div class="foot"><Button variant="primary" size="lg" class="block" disabled={!ok()} onClick={save}><Check size={18} /> Save and add</Button></div></Show>
  </div>;
}

function QuickFig(p: { label: string; unit: string; value?: number; onInput: (v: number | undefined) => void; color?: string }) {
  return <label class="fe-row"><span style={{ color: p.color }}>{p.label}</span>
    <span class="fe-v"><input class="mono" inputmode="decimal" value={p.value ?? ""} placeholder="0" aria-label={`Quick add ${p.label}`} onInput={(e) => p.onInput(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} /><small class="mono">{p.unit}</small></span></label>;
}
