import { PillButton } from "@/components/ui/pill";
import { Note } from "@/components/ui/state";
import { For, Show, createDeferred, createEffect, createMemo, createSignal, onCleanup, type JSX } from "solid-js";
import { duration } from "@/components/ui/motion";
import { progressive } from "../ui/progressive";
import { ScanBarcode, Camera, ChevronDown } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { state, saveScannedFood } from "../store/store";
import { fridge, byRecent, uid, KJ, BANDS } from "../domain/calc";
import { fromFood, fromRecipe, macrosOf, perLabel, quickAdd } from "../domain/entry";
import { amountText, portionG, potEntry } from "../domain/amount";
import { excludedRecipes } from "../domain/recipes";
import { loadFoodDb } from "../services/foods";
import { groupCommon, sameMacros, matches, queryOf, searchCommon, type CommonRow } from "../domain/foodSearch";
import type { Entry, Food, Recipe } from "../domain/types";
import { back, open, unit } from "../ctx";
import { lookupProduct } from "../services/products";
import { scanSaved } from "../services/labelScans";
import { LabelPhoto } from "../ui/LabelPhoto";
import { shareFood } from "../services/foodShare";
import { readFoodPhoto } from "../services/labelReader";
import { LiveCam, type CamHandle } from "../ui/LiveCam";
import { LabelForm, Macros as LabelMacros } from "../ui/LabelForm";
import { Full, Seg, Spinner, toast, reportSaveError } from "../ui/kit";
import { Btn, Chip, DropMenu, Ring, RingPlus } from "../ui/food";
import { Find, PaneName, PaneRow } from "../ui/kitchen";
import { createIngredientFlow } from "../machines/ingredient";
import { takeBack } from "./mealDraft";
import { useEditors } from "./editors";

type Tab = "all" | "fridge" | "recipes" | "foods";
type Pick = { key: string; name: string; label?: string; sub?: string; entry: () => Entry; food?: Food; inList?: boolean };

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
  const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short" });

  const pots = createMemo<Pick[]>(() => forMeal ? fridge(state.events).filter(x => has(x.cook.name)).map(({ cook, left }) => {
    const pg = portionG(cook, state.recipes), amt = amountText(potEntry(cook, lib()), lib());
    return { key: cook.id, name: cook.name, label: `${cook.name} · ${day(cook.at)}`, entry: () => potEntry(cook, lib()),
      sub: `${day(cook.at)} · ` + (pg ? `${amt} · ${Math.max(0, Math.floor(left / pg + 1e-6))} left` : `${amt} · ${Math.round(left).toLocaleString("en-AU")} g left`) };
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
    lookup: lookupProduct, share: shareFood, scanned: scanSaved,
    read: (photo, barcode) => readFoodPhoto(photo, [], barcode),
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

  const row = (x: Pick) => { const m = () => macrosOf(x.entry()); return <PaneRow name={x.name} sub={x.sub} kcal={m().kcal} m={m()} onClick={() => openAmount(x)} label={x.label ?? x.name}
    end={<RingPlus m={m()} label={`Add ${x.label ?? x.name}`} done={done(x)} onClick={() => quickPut(x)} />} />; };
  // A group of near-identical common foods: one row named by what they share; tap it to show them all.
  const groupRow = (g: Extract<CommonRow, { members: Food[] }>) => { const lead = foodRow(g.members[0]), m = () => macrosOf(lead.entry()), on = () => openGroups().includes(g.key);
    const members = progressive(() => on() ? g.members.map(foodRow) : []);
    return <><PaneRow name={g.name} sub={`${g.members.length} kinds · ${amountText(lead.entry(), lib())}`} kcal={m().kcal} m={m()} label={`${g.name}, ${g.members.length} kinds`} onClick={() => toggleGroup(g.key)}
      end={<span class="fgroup-x jf-touch-end" data-open={on() ? "" : undefined} aria-hidden="true"><Show when={sameMacros(g.members)}><Ring m={m()} plus /></Show><ChevronDown class="fgroup-chev" /></span>} />
      <Show when={on()}><div class="fgroup"><For each={members()}>{row}</For></div></Show></>; };
  const commonSec = (title: string) => <Show when={commonRows().length}><section class="pn-sec"><span class="lbl">{title}</span><For each={commonShown()}>{(r) => "food" in r ? row(foodRow(r.food)) : groupRow(r)}</For></section></Show>;
  const sec = (title: string, list: Pick[], max?: number): JSX.Element => <Show when={list.length}><section class="pn-sec"><span class="lbl">{title}</span><For each={max ? list.slice(0, max) : list}>{row}</For></section></Show>;
  const tabs = () => forMeal
    ? [{ v: "all" as Tab, label: "All" }, { v: "fridge" as Tab, label: "Fridge" }, { v: "recipes" as Tab, label: "Recipes" }, { v: "foods" as Tab, label: "Ingredients" }]
    : [{ v: "all" as Tab, label: "All" }, { v: "foods" as Tab, label: "Ingredients" }, { v: "recipes" as Tab, label: "Recipes" }];
  const nothing = () => !pots().length && !recipes().length && !foods().length && !generic().length && !inList().length;
  const title = () => quickD() ? "Quick add" : draft() ? "New ingredient" : forMeal ? "Add food" : "Add ingredient";

  const searching = () => !quickD() && !draft();

  return <Full title={title()} label={forMeal ? "Add food" : "Add ingredient"} sub={forMeal ? undefined : `To ${cookDraft.name.trim() || (cookDraft.recipeId ? "the recipe" : "a new recipe")}`} onBack={() => { if (!flow.back()) back(); }} pane class="wo kt"
    action={<Show when={forMeal}><DropMenu label="Meal" items={() => BANDS.map(b => ({ label: b.name, on: b.name === mealAt().band, run: () => setMealAt({ day: mealAt().day, band: b.name }) }))}
      trigger={(o) => <Chip menu onClick={o} label={`Meal: ${mealAt().band}`}>{mealAt().band}</Chip>} /></Show>}
    under={<><Show when={!quickD() && draft()?.photo}>{(shot) => <LabelPhoto photo={shot()}><div class="af-shutter"><PillButton label="Take it again" icon={<Camera />} button={{ onClick: () => set({ photo: undefined }) }} /></div></LabelPhoto>}</Show>
      <Show when={(scanning() || draft()) && !quickD() && !draft()?.photo}><div class="af2-cam">
        <LiveCam class="af-cam" ref={(h) => (cam = h)} onCode={onCode} fallback={<div class="af-cam-off"><Camera size={22} /><span>Camera unavailable. The shutter takes a photo instead.</span></div>}>
          <Show when={busy()}><div class="af-busy"><Spinner /><span>{busy()}</span></div></Show>
          <div class="af-shutter"><PillButton label="Photo of the nutrition label" icon={<Camera />} button={{ onClick: shoot }} /></div>
          <input ref={fileIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) onLabel(f); e.currentTarget.value = ""; }} />
        </LiveCam>
      </div></Show>
      <Show when={searching()}><div class="kt-find">
        <Find label="Search" value={q()} onInput={setQ} end={<button aria-label={scanning() ? "Stop scanning" : "Scan a barcode or label"} aria-pressed={scanning()} onClick={() => setScanning(!scanning())}><ScanBarcode /></button>} />
        <Seg class="kt-fill" label="Show" value={tab()} onChange={setTab} options={tabs()} /></div></Show></>}
    foot={quickD() ? <div class="wo-foot"><Btn disabled={!flow.canAddQuick()} onClick={addQuick}>Add {quickD()!.kcal ? `${Math.round(quickD()!.kcal!)} ${unit()}` : ""}</Btn></div>
      : draft() ? <div class="wo-foot"><Btn disabled={!ok()} onClick={save}>Save and add</Btn></div> : undefined}>
    <Show when={note()}><section class="pn-sec"><Note>{note()}</Note></section></Show>
    <Show when={quickD()}><section class="pn-sec">
      <PaneName label="Name" placeholder="Quick add" value={quickD()!.name} onInput={(v) => setQ2({ name: v })} />
      <div class="lf-form"><LabelMacros value={quickD()!} energy={unit()} onInput={setQ2} /></div></section></Show>
    <Show when={draft() && !quickD()}><section class="pn-sec">
      <PaneName label="Name" value={draft()!.name} onInput={(v) => set({ name: v })} />
      <LabelForm value={draft()!} energy={unit()} onInput={set} />
      <Show when={draft()!.barcode}><div class="fline"><span>Barcode</span><span class="quiet mono">{draft()!.barcode}</span></div></Show></section></Show>
    <Show when={searching()}>
      <Show when={tab() === "all"}>
        {sec(`In the recipe · ${inList().length}`, inList())}
        {sec("In the fridge", pots(), ql() ? undefined : 3)}
        {sec(ql() ? "Yours" : forMeal ? "Recent" : "Recent ingredients", foods(), ql() ? 20 : 8)}
        {sec("Recipes", recipes(), ql() ? 10 : 4)}
        {commonSec(commonLabel())}
      </Show>
      <Show when={tab() === "fridge"}>{sec(`Pots · ${pots().length}`, pots())}</Show>
      <Show when={tab() === "recipes"}>{sec(`Recipes · ${recipes().length}`, recipes())}</Show>
      <Show when={tab() === "foods"}>{sec(`Ingredients · ${foods().length}`, foods())}{commonSec(commonLabel())}</Show>
      <section class="pn-sec"><Show when={nothing()}><div class="pn-row pn-quiet">{ql() ? `Nothing called “${q().trim()}”` : "Nothing saved yet"}</div></Show>
        <div class="kt-two"><button onClick={() => flow.openQuick(q().trim())}>Quick add</button><button onClick={() => open({ name: "food", name0: q().trim() || undefined, then: p.target })}>New ingredient</button></div></section>
    </Show>
  </Full>;
}
