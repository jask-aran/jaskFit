import { For, Show, createMemo, createSignal } from "solid-js";
import { ChevronLeft, Search, Camera, Check, BookOpen, Refrigerator } from "lucide-solid";
import { state, putFood } from "../store/store";
import { fridge, cookPer100, uid, KJ } from "../domain/calc";
import { fromRecipe, perLabel } from "../domain/entry";
import { back, open, E, unit } from "../ctx";
import { offLookup } from "../services/off";
import { readPhoto, aiAvailable } from "../services/ai";
import { shrink } from "../services/barcode";
import { LiveCam, type CamHandle } from "../ui/LiveCam";
import { NumInput, Seg, Spinner } from "../ui/kit";
import { pickFood, pickEntries } from "./pick";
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
  const foods = createMemo(() => state.foods.filter((f) => has(`${f.name} ${f.brand ?? ""}`)).sort((a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0)).slice(0, ql() ? 40 : 8));
  const recipes = createMemo(() => forMeal ? state.recipes.filter((r) => has(r.name)).slice(0, 8) : []);
  const leftovers = createMemo(() => forMeal ? fridge(state.events).filter((x) => has(x.cook.name)) : []);

  const add = (f: Food) => pickFood(f, p.target);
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
        setDraft({ ...d, name: d.name || "", base: "g", kcal: Math.round(g.per100.kcal), p: g.per100.p, c: g.per100.c, f: g.per100.f, serving: s?.g });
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
    const food: Food = { id: uid(), name: d.name.trim(), barcode: d.barcode, base: d.base, source: "mine", usedAt: Date.now(),
      per: { kcal: (d.kcal ?? 0) / k(), p: d.p ?? 0, c: d.c ?? 0, f: d.f ?? 0 },
      units: d.base !== "serving" && d.serving ? [{ label: `serving (${d.serving} ${d.base})`, amt: d.serving }] : [] };
    await putFood(food); add(food);
  };

  return <div class="full addfood" role="dialog" aria-label={forMeal ? "Add food" : "Add ingredient"}>
    <div class="bhdr">
      <button class="icon-btn" aria-label="Back" onClick={() => draft() ? (setDraft(null), setNote()) : back()}><ChevronLeft size={22} /></button>
      <b>{draft() ? "New ingredient" : forMeal ? "Add food" : "Add ingredient"}</b><span />
    </div>
    <div class="af-cam-wrap">
      <LiveCam class="af-cam" ref={(h) => (cam = h)} onCode={onCode} fallback={<div class="af-cam-off"><Camera size={22} /><span>Camera unavailable. The shutter takes a photo instead.</span></div>}>
        <Show when={busy()}><div class="af-busy"><Spinner /><span>{busy()}</span></div></Show>
        <button class="af-shutter" aria-label="Photo of the nutrition label" onClick={shoot}><span>Scan label</span></button>
        <input ref={fileIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) onLabel(f); e.currentTarget.value = ""; }} />
      </LiveCam>
      <div class="af-hint">{draft() ? "Scan the nutrition label to fill this in" : "Point at a barcode, or scan a label for something new"}</div>
    </div>

    <div class="body">
      <Show when={note()}><div class="notice"><span class="dot warn" />{note()}</div></Show>
      <Show when={draft()} fallback={<>
        <div class="pk-field"><Search size={18} /><input placeholder={forMeal ? "Search ingredients and dishes" : "Search ingredients"} value={q()} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search" /></div>
        <Show when={leftovers().length || recipes().length}><div class="lbl">Dishes</div></Show>
        <Show when={leftovers().length}>
          <div class="list"><For each={leftovers()}>{(x) => <button class="row tap" onClick={() => open({ name: "eatCook", cookId: x.cook.id, target: "meal" })}><Refrigerator size={16} class="faint" /><span class="main">{x.cook.name}<div class="sub">From the fridge · {x.left} g left</div></span><span class="val">{E(cookPer100(x.cook).kcal)}/100 g</span></button>}</For></div></Show>
        <Show when={recipes().length}>
          <div class="list"><For each={recipes()}>{(r) => <button class="row tap" onClick={() => pickEntries([fromRecipe(r)], "meal")}><BookOpen size={16} class="faint" /><span class="main">{r.name}<div class="sub">Recipe · {r.ingredients.length} ingredient{r.ingredients.length === 1 ? "" : "s"}</div></span><span class="val">{E(fromRecipe(r).per.kcal)}/100 g</span></button>}</For></div></Show>
        <div class="lbl">{ql() ? "Ingredients" : "Recent ingredients"}</div>
        <Show when={foods().length} fallback={<div class="faint af-empty">{state.foods.length ? "No match. Scan its barcode or label." : "Nothing saved yet. Scan a barcode or a label."}</div>}>
          <div class="list"><For each={foods()}>{(f) => <button class="row tap" onClick={() => add(f)}><span class="main">{f.name}<Show when={f.brand}><div class="sub">{f.brand}</div></Show></span><span class="val">{E(f.per.kcal)}/{perLabel(f.base)}</span></button>}</For></div>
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
      </Show>
    </div>
    <Show when={draft()}><div class="foot"><button class="btn primary block" disabled={!ok()} onClick={save}><Check size={18} /> Save and add</button></div></Show>
  </div>;
}
