import { addFoodModel, type Tab, type Pick } from "../app/models/addFood";
import { reportSaveError } from "../port";
import { PotRow } from "../ui/PotRow";
import { potOf } from "../core/kitchen";
import { For, Show, createDeferred, createMemo, createSignal, type JSX } from "solid-js";
import { duration } from "@/components/ui/motion";
import { progressive } from "../ui/progressive";
import { ScanBarcode, ChevronDown } from "lucide-solid";
import { BANDS } from "../domain/calc";
import { macrosOf } from "../domain/entry";
import { amountText } from "../domain/amount";
import { everyday } from "../domain/starters";
import { COMMON_FROM, groupCommon, memberName, sameMacros, matches, queryOf, searchCommon, type CommonRow } from "../domain/foodSearch";
import type { Food } from "../domain/types";
import { back, open } from "../app/nav";
import { Full, Seg } from "../ui/kit";
import { Btn, Chip, DropMenu, Ring, RingPlus } from "../ui/food";
import { BarcodeCam } from "../ui/BarcodeCam";
import { Find, PaneRow } from "../ui/kitchen";

// Add food (canvas 1 · Add food): one screen for a food into a meal (target "meal") or an ingredient into a recipe or a
// cook ("cook"). Search, then a list in sections; each row shows its usual amount and energy. Tap a row for How much;
// tap its ring to add it at that amount, which ticks the row and offers Undo. Scan, at the bottom, opens the
// barcode camera (ui/BarcodeCam.tsx); Custom ingredient is for what isn't here.
export default function AddFood(p: { target: "meal" | "cook"; scan?: boolean }) {
  const { forMeal, q, setQ, scanning, setScanning, mealAt, setMealAt, cookDraft, lib, ql, pots, recipes, foodRow, foods, db, grouping, savedFoods, openGroups, toggleGroup, inList, already, done, quickPut, openAmount, scanned, custom, tabs, title } = addFoodModel(p);
  const [tab, setTab] = createSignal<Tab>("all");
  // The database search trails the typing by a beat (when the browser is idle, at most a quick beat later), so each
  // letter shows the moment it's typed and the list follows.
  const typed = createDeferred(q, { timeoutMs: duration("--duration-quick") });
  const common = createMemo(() => searchCommon(db(), typed(), grouping() ? 400 : 30));
  // The plain everyday food you typed comes first ("Egg", "Olive oil"), before the database's many kinds of it.
  const plain = createMemo(() => queryOf(typed()).join("").length < COMMON_FROM ? [] : everyday(db()).filter(f => !savedFoods().has(f.id) && matches(f.name, queryOf(typed()))));
  const commonRows = createMemo<CommonRow[]>(() => { const top = new Set(plain().map(f => f.id)), fs = common().foods.filter(g => !savedFoods().has(g.id) && !top.has(g.id));
    return [...plain().map(food => ({ food })), ...(grouping() ? groupCommon(fs, typed()) : fs.map(food => ({ food })))]; });
  const commonShown = progressive(commonRows);
  const generic = createMemo(() => commonRows().flatMap(r => "food" in r ? [foodRow(r.food)] : r.members.map(foodRow)));
  const commonLabel = () => common().exact ? "Common foods" : "Nearest";

  const row = (x: Pick) => { if (x.pot) { const it = potOf(x.pot); return <PotRow it={it} label={x.label} done={done(x)} eat={`Add ${x.label}`} onOpen={() => open({ name: "eatCook", cookId: x.key, target: p.target })} onEat={() => quickPut(x)} />; } const m = () => macrosOf(x.entry()); return <PaneRow name={x.name} sub={x.sub} kcal={m().kcal} m={m()} onClick={() => openAmount(x)} label={x.label ?? x.name}
    end={<RingPlus m={m()} label={`Add ${x.label ?? x.name}`} done={done(x)} onClick={() => quickPut(x)} />} />; };
  // A group of near-identical common foods: one row named by what they share; tap it to show them all.
  const groupRow = (g: Extract<CommonRow, { members: Food[] }>) => { const lead = foodRow(g.members[0]), m = () => macrosOf(lead.entry()), on = () => openGroups().includes(g.key);
    const members = progressive(() => on() ? g.members.map(foodRow) : []);
    return <><PaneRow name={g.name} sub={`${g.members.length} kinds · ${amountText(lead.entry(), lib())}`} kcal={m().kcal} m={m()} label={`${g.name}, ${g.members.length} kinds`} onClick={() => toggleGroup(g.key)}
      end={<span class="fgroup-x jf-touch-end" data-open={on() ? "" : undefined} aria-hidden="true"><Show when={sameMacros(g.members)}><Ring m={m()} plus /></Show><ChevronDown class="fgroup-chev" /></span>} />
      <Show when={on()}><div class="fgroup"><For each={members()}>{(x) => row({ ...x, label: x.name, name: memberName(g.name, x.name) })}</For></div></Show></>; };
  const commonSec = (title: string) => <Show when={commonRows().length}><section class="pn-sec"><span class="lbl">{title}</span><For each={commonShown()}>{(r) => "food" in r ? row(foodRow(r.food)) : groupRow(r)}</For></section></Show>;
  const sec = (title: string, list: Pick[], max?: number): JSX.Element => <Show when={list.length}><section class="pn-sec"><span class="lbl">{title}</span><For each={max ? list.slice(0, max) : list}>{row}</For></section></Show>;
  const nothing = () => !pots().length && !recipes().length && !foods().length && !generic().length && !inList().length;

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
