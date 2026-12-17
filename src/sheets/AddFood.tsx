import { For, Show, createDeferred, createEffect, createMemo, createSignal, onCleanup, type JSX } from "solid-js";
import { duration } from "@/components/ui/motion";
import { progressive } from "../ui/progressive";
import { Search, ScanBarcode, X, Camera, Check, ChevronDown } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { haptic } from "@/components/ui/haptics";
import { state, saveScannedFood } from "../store/store";
import { fridge, byRecent, uid, KJ, BANDS } from "../domain/calc";
import { fromFood, fromRecipe, macrosOf, perLabel, quickAdd } from "../domain/entry";
import { amountText, portionG, potEntry } from "../domain/amount";
import { excludedRecipes } from "../domain/recipes";
import { loadFoodDb } from "../services/foods";
import { groupCommon, sameMacros, matches, queryOf, searchCommon, type CommonRow } from "../domain/foodSearch";
import type { Entry, Food, Recipe } from "../domain/types";
import { back, open, E, unit } from "../ctx";
import { offLookup } from "../services/off";
import { readPhoto, aiAvailable } from "../services/ai";
import { shrink } from "../services/barcode";
import { LiveCam, type CamHandle } from "../ui/LiveCam";
import { Seg, Spinner, toast, reportSaveError } from "../ui/kit";
import { Bar, Chip, DropMenu, FoodRow, Ring, RingPlus, Section } from "../ui/food";
import { createIngredientFlow } from "../machines/ingredient";
import { takeBack } from "./mealDraft";
import { useEditors } from "./editors";

type Tab = "all" | "fridge" | "recipes" | "foods";
type Pick = { key: string; name: string; sub?: string; entry: () => Entry; food?: Food; inList?: boolean };

// Add food (canvas 1 · Add food): one screen for a food into a meal (target "meal") or an ingredient into a recipe or a
// cook ("cook"). Search, then a list in sections; each row shows its usual amount and energy. Tap a row for How much;
// tap its ring to add it at that amount, which ticks the row and offers Undo. Barcodes and labels are behind the scan
// button in the search field.
export default function AddFood(p: { target: "meal" | "cook" }) {
  const forMeal = p.target === "meal";
  const [q, setQ] = createSignal("");
  const [tab, setTab] = createSignal<Tab>("all");
  const [scanning, setScanning] = createSignal(false);
  const { active, meal: { mealAt, setMealAt, captureMeal, addItems }, kitchen: { draft: cookDraft, setDraft } } = useEditors();
  let cam: CamHandle | undefined, fileIn!: HTMLInputElement;
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });

  const ql = () => q().trim().toLowerCase();
  const query = createMemo(() => queryOf(q()));
  const has = (s: string) => matches(s, query());
  const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "long" });

  const pots = createMemo<Pick[]>(() => forMeal ? fridge(state.events).filter(x => has(x.cook.name)).map(({ cook, left }) => {
    const pg = portionG(cook, state.recipes), amt = amountText(potEntry(cook, lib()), lib());
    return { key: cook.id, name: `${cook.name} · ${day(cook.at)}`, entry: () => potEntry(cook, lib()),
      sub: pg ? `${amt} · ${Math.max(0, Math.floor(left / pg + 1e-6))} left` : `${amt} · ${Math.round(left).toLocaleString("en-AU")} g left` };
  }) : []);
  const excluded = createMemo(() => excludedRecipes(state.recipes, forMeal ? undefined : cookDraft.recipeId));
  const recipeRow = (r: Recipe): Pick => ({ key: r.id, name: r.name, entry: () => fromRecipe(r),
    sub: r.serves ? `Serves ${r.serves} · 1 serving` : `${r.ingredients.length} ingredient${r.ingredients.length === 1 ? "" : "s"}` });
  const recipes = createMemo(() => state.recipes.filter(r => !excluded().has(r.id) && has(r.name)).sort(byRecent(state.events)).map(recipeRow));
  const foodRow = (f: Food): Pick => ({ key: f.id, name: f.name, food: f, entry: () => fromFood(f),
    sub: [f.brand, amountText(fromFood(f), lib())].filter(Boolean).join(" · ") });
  const foods = createMemo(() => state.foods.filter(f => has(`${f.name} ${f.brand ?? ""}`)).sort(byRecent(state.events)).map(foodRow));
  // Common foods once you type, leaving out the ones you already saved.
  const [db, setDb] = createSignal<Food[]>([]);
  createEffect(() => { if (ql()) loadFoodDb().then(setDb).catch(() => {}); });
  const grouping = () => state.settings.groupFoods !== false;
  // The database search trails the typing by a beat (when the browser is idle, at most a quick beat later), so each
  // letter shows the moment it's typed and the list follows.
  const typed = createDeferred(q, { timeoutMs: duration("--duration-quick") });
  const common = createMemo(() => searchCommon(db(), typed(), grouping() ? 400 : 30));
  const savedFoods = createMemo(() => new Set(state.foods.map(f => f.id)));
  const commonRows = createMemo<CommonRow[]>(() => { const fs = common().foods.filter(g => !savedFoods().has(g.id));
    return grouping() ? groupCommon(fs, typed()) : fs.map(food => ({ food })); });
  const commonShown = progressive(commonRows);
  const generic = createMemo(() => commonRows().flatMap(r => "food" in r ? [foodRow(r.food)] : r.members.map(foodRow)));
  const [openGroups, setOpenGroups] = createSignal<string[]>([]);
  const toggleGroup = (key: string) => { haptic("select"); setOpenGroups(l => l.includes(key) ? l.filter(k => k !== key) : [...l, key]); };
  const commonLabel = () => common().exact ? "Common foods" : "Nearest";
  const inList = createMemo<Pick[]>(() => forMeal ? [] : cookDraft.ingredients.map(e => ({ key: e.id, name: e.name, sub: amountText(e, lib()), entry: () => e, inList: true })));

  // Ticks: what went in on this trip (a meal), or what's already in the recipe.
  const [added, setAdded] = createSignal<string[]>([]);
  const srcId = (e: Entry) => e.src.kind === "quick" ? e.id : e.src.id;
  const done = (x: Pick) => x.inList || added().includes(x.key) || (!forMeal && cookDraft.ingredients.some(e => srcId(e) === x.key));
  const where = () => forMeal ? mealAt().band : (cookDraft.name.trim() || "the recipe");
  const unAdd = (key: string) => setAdded(l => { const i = l.lastIndexOf(key); return i < 0 ? l : [...l.slice(0, i), ...l.slice(i + 1)]; });

  const saveGeneric = async (food?: Food) => { if (food && food.id.startsWith("gen-") && !savedFoods().has(food.id)) await saveScannedFood(food); };
  // A ring tap is a finished decision: it lands even if the screen is left before a common food's first save ends.
  async function put(e: Entry, food?: Food) {
    const key = srcId(e);
    setAdded(l => [...l, key]);
    if (!forMeal) {
      setDraft("ingredients", l => [...l, e]);
      toast(`${e.name} added to ${where()}`, () => { setDraft("ingredients", l => l.filter(x => x.id !== e.id)); unAdd(key); });
      return saveGeneric(food);
    }
    try {
      const target = captureMeal();
      await saveGeneric(food);
      const meal = await addItems([e], target);
      toast(`${e.name} added to ${target.at.band}`, async () => { await takeBack(meal.id, [e]); unAdd(key); });
    } catch (error) { unAdd(key); reportSaveError(error); }
  }
  const quickPut = (x: Pick) => { if (x.inList) return editInList(x); put(x.entry(), x.food).catch(reportSaveError); };
  const openAmount = async (x: Pick) => {
    if (x.inList) return editInList(x);
    await saveGeneric(x.food);
    if (active()) open({ name: "amount", entry: x.entry(), target: p.target });
  };
  const editInList = (x: Pick) => open({ name: "amount", entry: x.entry(), target: "cook", editing: true });

  // Barcodes, labels and quick add: the ingredient flow (machines/ingredient.ts). A food it finds opens How much.
  const k = () => unit() === "kJ" ? KJ : 1;
  const flow = createIngredientFlow({
    active, add: (f) => { setScanning(false); openAmount(foodRow(f)); }, save: saveScannedFood, unitScale: k,
    byCode: code => state.foods.find(f => f.barcode === code),
    lookup: (code, signal) => offLookup(code, uid(), signal),
    read: async photo => {
      if (!(await aiAvailable())) throw new Error("Reading labels needs the hosted app. Type the numbers from the label.");
      return readPhoto(await shrink(photo), []);
    },
  });
  onCleanup(flow.cancel);
  const { busy, note, draft, quick: quickD, edit: set, editQuick: setQ2, scan: onCode, canSave: ok, save } = flow;
  const addQuick = () => {
    const d = quickD();
    if (!d || !flow.canAddQuick()) return;
    put(quickAdd(d.name.trim(), { kcal: (d.kcal ?? 0) / k(), p: d.p ?? 0, c: d.c ?? 0, f: d.f ?? 0 })).catch(reportSaveError);
    flow.search(); setQ("");
  };
  const onLabel = (photo: Blob) => flow.label(photo, q().trim());
  const shoot = async () => {
    if (busy()) return;
    const b = await cam?.shot();
    if (!active()) return;
    if (b) await onLabel(b); else fileIn.click();
  };

  const row = (x: Pick) => { const m = () => macrosOf(x.entry()); return <FoodRow name={x.name} sub={x.sub} kcal={E(m().kcal)} m={m()} onClick={() => openAmount(x)} label={x.name}
    end={<RingPlus m={m()} label={`Add ${x.name}`} done={done(x)} onClick={() => quickPut(x)} />} />; };
  // A group of near-identical common foods: one row named by what they share; tap it to show them all.
  const groupRow = (g: Extract<CommonRow, { members: Food[] }>) => { const lead = foodRow(g.members[0]), m = () => macrosOf(lead.entry()), on = () => openGroups().includes(g.key);
    const members = progressive(() => on() ? g.members.map(foodRow) : []);
    return <><FoodRow name={g.name} sub={`${g.members.length} kinds · ${amountText(lead.entry(), lib())}`} kcal={E(m().kcal)} m={m()} label={`${g.name}, ${g.members.length} kinds`} onClick={() => toggleGroup(g.key)}
      end={<span class="fgroup-x jf-touch-end" data-open={on() ? "" : undefined} aria-hidden="true"><Show when={sameMacros(g.members)}><Ring m={m()} plus /></Show><ChevronDown class="fgroup-chev" /></span>} />
      <Show when={on()}><div class="fgroup"><For each={members()}>{row}</For></div></Show></>; };
  const commonSec = (title: string) => <Show when={commonRows().length}><Section>{title}</Section><For each={commonShown()}>{(r) => "food" in r ? row(foodRow(r.food)) : groupRow(r)}</For></Show>;
  const sec = (title: string, list: Pick[], max?: number): JSX.Element => <Show when={list.length}><Section>{title}</Section><For each={max ? list.slice(0, max) : list}>{row}</For></Show>;
  const tabs = () => forMeal
    ? [{ v: "all" as Tab, label: "All" }, { v: "fridge" as Tab, label: "Fridge" }, { v: "recipes" as Tab, label: "Recipes" }, { v: "foods" as Tab, label: "Ingredients" }]
    : [{ v: "all" as Tab, label: "All" }, { v: "foods" as Tab, label: "Ingredients" }, { v: "recipes" as Tab, label: "Recipes" }];
  const nothing = () => !pots().length && !recipes().length && !foods().length && !generic().length && !inList().length;
  const title = () => quickD() ? "Quick add" : draft() ? "New ingredient" : forMeal ? "Add food" : "Add ingredient";

  return <div class="full addfood2" role="dialog" aria-label={forMeal ? "Add food" : "Add ingredient"}>
    <Bar onBack={() => { if (!flow.back()) back(); }} title={title()}
      right={forMeal ? <DropMenu label="Meal" items={() => BANDS.map(b => ({ label: b.name, on: b.name === mealAt().band, run: () => setMealAt({ day: mealAt().day, band: b.name }) }))}
        trigger={(o) => <Chip menu onClick={o} label={`Meal: ${mealAt().band}`}>{mealAt().band}</Chip>} /> : <Chip>{cookDraft.name.trim() || (cookDraft.recipeId ? "Recipe" : "New recipe")}</Chip>} />

    <Show when={!quickD() && !draft()}>
      <div class="af2-search"><label><Search size={18} />
        <input placeholder="Search" value={q()} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search" />
        <Show when={q()} fallback={<button aria-label={scanning() ? "Stop scanning" : "Scan a barcode or label"} aria-pressed={scanning()} onClick={() => setScanning(!scanning())}><ScanBarcode size={20} /></button>}>
          <button aria-label="Clear search" onClick={() => setQ("")}><X size={18} /></button></Show>
      </label></div>
    </Show>
    <Show when={(scanning() || draft()) && !quickD()}><div class="af2-cam">
      <LiveCam class="af-cam" ref={(h) => (cam = h)} onCode={onCode} fallback={<div class="af-cam-off"><Camera size={22} /><span>Camera unavailable. The shutter takes a photo instead.</span></div>}>
        <Show when={busy()}><div class="af-busy"><Spinner /><span>{busy()}</span></div></Show>
        <button class="af-shutter ui-frost" aria-label="Photo of the nutrition label" onClick={shoot}><Camera size={18} /><span>Photo of label</span></button>
        <input ref={fileIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) onLabel(f); e.currentTarget.value = ""; }} />
      </LiveCam>
    </div></Show>
    <Show when={!quickD() && !draft()}><div class="af2-tabs"><Seg label="Show" value={tab()} onChange={setTab} options={tabs()} /></div></Show>

    <div class="fscroll" style={{ "padding-bottom": "calc(var(--size-5xl) + var(--safe-b))" }}>
      <Show when={note()}><div class="af-note"><span class="dot warn" /><span>{note()}</span></div></Show>
      <Show when={quickD()}>
        <div class="fe-tab">
          <label class="fe-row"><span>Name</span><input value={quickD()!.name} placeholder="Quick add" onInput={(e) => setQ2({ name: e.currentTarget.value })} aria-label="Quick add name" /></label>
          <QuickFig label="Energy" unit={unit()} value={quickD()!.kcal} onInput={(v) => setQ2({ kcal: v })} />
          <QuickFig label="Protein" unit="g" value={quickD()!.p} onInput={(v) => setQ2({ p: v })} color="var(--p)" />
          <QuickFig label="Carbs" unit="g" value={quickD()!.c} onInput={(v) => setQ2({ c: v })} color="var(--c)" />
          <QuickFig label="Fat" unit="g" value={quickD()!.f} onInput={(v) => setQ2({ f: v })} color="var(--f)" />
        </div>
      </Show>
      <Show when={draft() && !quickD()}>
        <div class="af-form">
          <div class="fhead"><input class="fname" placeholder="Name it" value={draft()!.name} onInput={(e) => set({ name: e.currentTarget.value })} aria-label="Name" />
            <Show when={draft()!.barcode}><small class="af-code">Barcode {draft()!.barcode}</small></Show></div>
          <div class="af-per"><span class="lbl">Per</span><Seg label="Per" value={draft()!.base} onChange={(v) => set({ base: v })} options={[{ v: "g", label: "100 g" }, { v: "ml", label: "100 ml" }, { v: "serving", label: "Serving" }]} /></div>
          <div class="fe-tab">
            <QuickFig label="Energy" unit={unit()} value={draft()!.kcal} onInput={(v) => set({ kcal: v })} aria={`Energy ${unit()}`} />
            <QuickFig label="Protein" unit="g" value={draft()!.p} onInput={(v) => set({ p: v })} color="var(--p)" aria="Protein" />
            <QuickFig label="Carbs" unit="g" value={draft()!.c} onInput={(v) => set({ c: v })} color="var(--c)" aria="Carbs" />
            <QuickFig label="Fat" unit="g" value={draft()!.f} onInput={(v) => set({ f: v })} color="var(--f)" aria="Fat" />
            <Show when={draft()!.base !== "serving"}><QuickFig label="Serving" unit={draft()!.base} value={draft()!.serving} onInput={(v) => set({ serving: v })} aria="Serving size" optional /></Show>
          </div>
        </div>
      </Show>
      <Show when={!quickD() && !draft()}><div class="flist">
        <Show when={tab() === "all"}>
          {sec(`In the recipe · ${inList().length}`, inList())}
          {sec("In the fridge", pots(), ql() ? undefined : 3)}
          {sec(ql() ? "Yours" : forMeal ? "Recent" : "Recent ingredients", foods(), ql() ? 20 : 8)}
          {sec("Recipes", recipes(), ql() ? 10 : 4)}
          {commonSec(commonLabel())}
        </Show>
        <Show when={tab() === "fridge"}>{sec(`${pots().length} pot${pots().length === 1 ? "" : "s"}`, pots())}</Show>
        <Show when={tab() === "recipes"}>{sec(`Yours · ${recipes().length}`, recipes())}</Show>
        <Show when={tab() === "foods"}>{sec(`Yours · ${foods().length}`, foods())}{commonSec(commonLabel())}</Show>
        <Show when={nothing()}><div class="af2-empty">{ql() ? `Nothing called “${q().trim()}”. Scan it, or add it below.` : "Nothing saved yet. Scan a barcode or a label."}</div></Show>
        <div class="af2-more">
          <button class="ui-frost" data-quiet onClick={() => flow.openQuick(q().trim())}>Quick add</button>
          <button class="ui-frost" data-quiet onClick={() => open({ name: "food", name0: q().trim() || undefined, then: p.target })}>New ingredient</button>
        </div>
      </div></Show>
    </div>
    <Show when={quickD()}><div class="foot"><Button variant="primary" size="lg" class="block" disabled={!flow.canAddQuick()} onClick={addQuick}>Add {quickD()!.kcal ? `${Math.round(quickD()!.kcal!)} ${unit()}` : ""}</Button></div></Show>
    <Show when={draft() && !quickD()}><div class="foot"><Button variant="primary" size="lg" class="block" disabled={!ok()} onClick={save}><Check size={18} /> Save and add</Button></div></Show>
  </div>;
}

// A labelled number row (Quick add and a new ingredient): the label on the left in its colour, the number on the right.
function QuickFig(p: { label: string; unit: string; value?: number; onInput: (v: number | undefined) => void; color?: string; aria?: string; optional?: boolean }) {
  return <label class="fe-row"><span style={{ color: p.color }}>{p.label}</span>
    <span class="fe-v"><input inputmode="decimal" value={p.value ?? ""} placeholder={p.optional ? "–" : "0"} aria-label={p.aria ?? `Quick add ${p.label}`} onInput={(e) => p.onInput(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} /><small>{p.unit}</small></span></label>;
}
