import { PotRow } from "../ui/PotRow";
import { For, Show, createDeferred, createEffect, createMemo, createSignal, type JSX } from "solid-js";
import { duration } from "@/components/ui/motion";
import { progressive } from "../ui/progressive";
import { ScanBarcode, ChevronDown } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { state, saveScannedFood } from "../store/store";
import { fridge, byRecent, BANDS } from "../domain/calc";
import { fromFood, fromRecipe, macrosOf } from "../domain/entry";
import { amountText, portionG, potEntry } from "../domain/amount";
import { excludedRecipes } from "../domain/recipes";
import { everyday } from "../domain/starters";
import { loadFoodDb } from "../services/foods";
import { COMMON_FROM, groupCommon, memberName, sameMacros, matches, queryOf, searchCommon, type CommonRow } from "../domain/foodSearch";
import type { Entry, Food, Recipe } from "../domain/types";
import { back, open } from "../ctx";
import { Full, Seg, toast, reportSaveError } from "../ui/kit";
import { Btn, Chip, DropMenu, Ring, RingPlus } from "../ui/food";
import { BarcodeCam } from "../ui/BarcodeCam";
import { Find, PaneRow } from "../ui/kitchen";
import { takeBack } from "./mealDraft";
import { useEditors } from "./editors";

type Tab = "all" | "fridge" | "recipes" | "foods";
type Pick = { pot?: ReturnType<typeof fridge>[number]; key: string; name: string; label?: string; sub?: string; entry: () => Entry; food?: Food; inList?: boolean };

// Add food (canvas 1 · Add food): one screen for a food into a meal (target "meal") or an ingredient into a recipe or a
// cook ("cook"). Search, then a list in sections; each row shows its usual amount and energy. Tap a row for How much;
// tap its ring to add it at that amount, which ticks the row and offers Undo. Scan, at the bottom, opens the
// barcode camera (ui/BarcodeCam.tsx); Custom ingredient is for what isn't here.
export default function AddFood(p: { target: "meal" | "cook"; scan?: boolean }) {
  const forMeal = p.target === "meal";
  const [q, setQ] = createSignal("");
  const [scanning, setScanning] = createSignal(!!p.scan);
  const [tab, setTab] = createSignal<Tab>("all");
  const { active, meal: { mealAt, setMealAt, captureMeal, addItems }, kitchen: { draft: cookDraft, setDraft } } = useEditors();
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });

  const ql = () => q().trim().toLowerCase();
  const query = createMemo(() => queryOf(q()));
  const has = (s: string) => matches(s, query());
  const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short" });

  // The fridge as the Kitchen lists it, the oldest first; the ring puts a portion in this meal, a tap chooses how much.
  const pots = createMemo<Pick[]>(() => forMeal ? fridge(state.events).filter(x => has(x.cook.name)).sort((a, b) => a.cook.at - b.cook.at).map(pot => ({ key: pot.cook.id, name: pot.cook.name, label: `${pot.cook.name} · ${day(pot.cook.at)}`, sub: "", entry: () => potEntry(pot.cook, lib()), pot })) : []);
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
  // The plain everyday food you typed comes first ("Egg", "Olive oil"), before the database's many kinds of it.
  const plain = createMemo(() => queryOf(typed()).join("").length < COMMON_FROM ? [] : everyday(db()).filter(f => !savedFoods().has(f.id) && matches(f.name, queryOf(typed()))));
  const commonRows = createMemo<CommonRow[]>(() => { const top = new Set(plain().map(f => f.id)), fs = common().foods.filter(g => !savedFoods().has(g.id) && !top.has(g.id));
    return [...plain().map(food => ({ food })), ...(grouping() ? groupCommon(fs, typed()) : fs.map(food => ({ food })))]; });
  const commonShown = progressive(commonRows);
  const generic = createMemo(() => commonRows().flatMap(r => "food" in r ? [foodRow(r.food)] : r.members.map(foodRow)));
  const [openGroups, setOpenGroups] = createSignal<string[]>([]);
  const toggleGroup = (key: string) => { haptic("select"); setOpenGroups(l => l.includes(key) ? l.filter(k => k !== key) : [...l, key]); };
  const commonLabel = () => common().exact ? "Common foods" : "Nearest";
  const inList = createMemo<Pick[]>(() => forMeal ? [] : cookDraft.ingredients.map(e => ({ key: e.id, name: e.name, sub: amountText(e, lib()), entry: () => e, inList: true })));

  // What was in the recipe already is listed above the recents, not again in them.
  const already = new Set(forMeal ? [] : cookDraft.ingredients.map(e => e.src.kind === "quick" ? e.id : e.src.id));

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
  // What a barcode turned up is kept, as any scanned food is, and opens How much.
  const scanned = async (f: Food) => { const saved = await saveScannedFood(f); if (!active()) return; setScanning(false); open({ name: "amount", entry: foodRow(saved).entry(), target: p.target }); };
  // What no list has, or a barcode nobody knows: its own screen.
  const custom = (barcode?: string) => { setScanning(false); open({ name: "food", barcode, name0: barcode ? undefined : q().trim() || undefined, then: p.target }); };
  const editInList = (x: Pick) => open({ name: "amount", entry: x.entry(), target: "cook", editing: true });

  const row = (x: Pick) => { if (x.pot) return <PotRow it={x.pot} label={x.label} done={done(x)} eat={`Add ${x.label}`} onOpen={() => open({ name: "eatCook", cookId: x.key, target: p.target })} onEat={() => quickPut(x)} />; const m = () => macrosOf(x.entry()); return <PaneRow name={x.name} sub={x.sub} kcal={m().kcal} m={m()} onClick={() => openAmount(x)} label={x.label ?? x.name}
    end={<RingPlus m={m()} label={`Add ${x.label ?? x.name}`} done={done(x)} onClick={() => quickPut(x)} />} />; };
  // A group of near-identical common foods: one row named by what they share; tap it to show them all.
  const groupRow = (g: Extract<CommonRow, { members: Food[] }>) => { const lead = foodRow(g.members[0]), m = () => macrosOf(lead.entry()), on = () => openGroups().includes(g.key);
    const members = progressive(() => on() ? g.members.map(foodRow) : []);
    return <><PaneRow name={g.name} sub={`${g.members.length} kinds · ${amountText(lead.entry(), lib())}`} kcal={m().kcal} m={m()} label={`${g.name}, ${g.members.length} kinds`} onClick={() => toggleGroup(g.key)}
      end={<span class="fgroup-x jf-touch-end" data-open={on() ? "" : undefined} aria-hidden="true"><Show when={sameMacros(g.members)}><Ring m={m()} plus /></Show><ChevronDown class="fgroup-chev" /></span>} />
      <Show when={on()}><div class="fgroup"><For each={members()}>{(x) => row({ ...x, label: x.name, name: memberName(g.name, x.name) })}</For></div></Show></>; };
  const commonSec = (title: string) => <Show when={commonRows().length}><section class="pn-sec"><span class="lbl">{title}</span><For each={commonShown()}>{(r) => "food" in r ? row(foodRow(r.food)) : groupRow(r)}</For></section></Show>;
  const sec = (title: string, list: Pick[], max?: number): JSX.Element => <Show when={list.length}><section class="pn-sec"><span class="lbl">{title}</span><For each={max ? list.slice(0, max) : list}>{row}</For></section></Show>;
  const tabs = () => forMeal
    ? [{ v: "all" as Tab, label: "All" }, { v: "fridge" as Tab, label: "Fridge" }, { v: "recipes" as Tab, label: "Recipes" }, { v: "foods" as Tab, label: "Ingredients" }]
    : [{ v: "all" as Tab, label: "All" }, { v: "foods" as Tab, label: "Ingredients" }, { v: "recipes" as Tab, label: "Recipes" }];
  const nothing = () => !pots().length && !recipes().length && !foods().length && !generic().length && !inList().length;
  const title = () => forMeal ? "Add food" : "Add ingredient";

  return <Full title={title()} label={forMeal ? "Add food" : "Add ingredient"} sub={forMeal ? undefined : `To ${cookDraft.name.trim() || (cookDraft.recipeId ? "the recipe" : "a new recipe")}`} onBack={back} pane class="wo kt"
    action={<Show when={forMeal}><DropMenu label="Meal" items={() => BANDS.map(b => ({ label: b.name, on: b.name === mealAt().band, run: () => setMealAt({ day: mealAt().day, band: b.name }) }))}
      trigger={(o) => <Chip menu onClick={o} label={`Meal: ${mealAt().band}`}>{mealAt().band}</Chip>} /></Show>}
    under={<div class="kt-find">
        <Show when={scanning()}><BarcodeCam onFood={(f) => scanned(f).catch(reportSaveError)} onUnknown={custom} /></Show>
        <Find label="Search" value={q()} onInput={setQ} />
        <Seg class="kt-fill" label="Show" value={tab()} onChange={setTab} options={tabs()} /></div>}
    foot={<div class="wo-foot"><Btn small onClick={() => setScanning(!scanning())}>{scanning() ? "Stop" : <><ScanBarcode size={18} />Scan</>}</Btn><Btn small onClick={() => custom()}>Custom ingredient</Btn></div>}>
    <>
      <Show when={tab() === "all"}>
        {sec(`In the recipe · ${inList().length}`, inList())}
        {sec("In the fridge", pots(), ql() ? undefined : 3)}
        {sec(ql() ? "Yours" : forMeal ? "Recent" : "Recent ingredients", ql() ? foods() : foods().filter(x => !already.has(x.key)), ql() ? 20 : 8)}
        {sec("Recipes", recipes(), ql() ? 10 : 4)}
        {commonSec(commonLabel())}
      </Show>
      <Show when={tab() === "fridge"}>{sec(`Pots · ${pots().length}`, pots())}<Show when={!pots().length && !nothing()}><section class="pn-sec"><div class="pn-row pn-quiet">{ql() ? "Not in the fridge" : "Nothing cooked"}</div></section></Show></Show>
      <Show when={tab() === "recipes"}>{sec(`Recipes · ${recipes().length}`, recipes())}</Show>
      <Show when={tab() === "foods"}>{sec(`Ingredients · ${foods().length}`, foods())}{commonSec(commonLabel())}</Show>
      <Show when={nothing()}><section class="pn-sec"><div class="pn-row pn-quiet">{ql() ? `Nothing called “${q().trim()}”` : "Nothing saved yet"}</div></section></Show>
    </>
  </Full>;
}
