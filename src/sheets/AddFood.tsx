import * as core from "../core/food";
import type { PotShown } from "../core/kitchen";
import { screen } from "../ui/screen";
import { PotRow } from "../ui/PotRow";
import { For, Show, createDeferred, createEffect, createSignal, on, type JSX } from "solid-js";
import { duration } from "@/components/ui/motion";
import { progressive } from "../ui/progressive";
import { ScanBarcode, ChevronDown } from "lucide-solid";
import { BANDS } from "../domain/calc";
import { back } from "../app/nav";
import { Full, Seg } from "../ui/kit";
import { Btn, Chip, DropMenu, Ring, RingPlus } from "../ui/food";
import { BarcodeCam } from "../ui/BarcodeCam";
import { Find, PaneRow } from "../ui/kitchen";

type Tab = "all" | "fridge" | "recipes" | "foods";
type Data = ReturnType<ReturnType<typeof core.add>["show"]>;
type Common = Data["common"]["rows"][number];
type Group = Extract<Common, { kind: "group" }>;
const TABS: { v: Tab; label: string }[] = [{ v: "all", label: "All" }, { v: "fridge", label: "Fridge" }, { v: "recipes", label: "Recipes" }, { v: "foods", label: "Ingredients" }];

// Add food (canvas 1 · Add food): one screen for a food into a meal (target "meal") or an ingredient into a recipe or a
// cook ("cook"). Search, then a list in sections; each row shows its usual amount and energy. Tap a row for How much;
// tap its ring to add it at that amount, which ticks the row and offers Undo. Scan, at the bottom, opens the
// barcode camera (ui/BarcodeCam.tsx); Custom ingredient is for what isn't here.
export default function AddFood(p: { target: "meal" | "cook"; scan?: boolean }) {
  const s = screen(core.add({ name: "add", ...p })), d = () => s.data, forMeal = p.target === "meal";
  const [tab, setTab] = createSignal<Tab>("all");
  // What's being typed shows at once; the search follows by a beat (when the browser is idle, at most a quick beat later).
  const [q, setQ] = createSignal(""), typed = createDeferred(q, { timeoutMs: duration("--duration-quick") });
  const search = (text: string) => { if (text !== d().search) s.act("search", { text }); };
  createEffect(on(typed, search, { defer: true }));
  const found = () => d().search.trim();

  const pot = (x: PotShown & { added: boolean }) => { const label = `${x.name} · ${new Date(x.cookedAt).toLocaleDateString("en-AU", { weekday: "short" })}`;
    return <PotRow it={x} label={label} done={x.added} eat={`Add ${label}`} onOpen={() => s.act("open", { id: x.id })} onEat={() => s.act("add", { id: x.id })} />; };
  const row = (x: Data["foods"][number] | Data["recipes"][number], short?: string) => <PaneRow name={short ?? x.name} sub={x.detail} kcal={x.kcal} m={x} onClick={() => s.act("open", { id: x.id })} label={x.name}
    end={<RingPlus m={x} label={`Add ${x.name}`} done={x.added} onClick={() => s.act("add", { id: x.id })} />} />;
  // A group of near-identical common foods: one row named by what they share; tap it to show them all.
  const groupRow = (g: Group) => { const members = progressive(() => g.members ? [...g.members] : []);
    return <><PaneRow name={g.name} sub={`${g.kinds} kinds · ${g.detail}`} kcal={g.kcal} m={g} label={`${g.name}, ${g.kinds} kinds`} onClick={() => s.act("openGroup", { id: g.id })}
      end={<span class="fgroup-x jf-touch-end" data-open={g.members ? "" : undefined} aria-hidden="true"><Show when={g.alike}><Ring m={g} plus /></Show><ChevronDown class="fgroup-chev" /></span>} />
      <Show when={g.members}><div class="fgroup"><For each={members()}>{(x) => row(x, x.short)}</For></div></Show></>; };
  // Your own foods draw first, and the common ones in a step of their own after them.
  const commonRows = createDeferred<Common[]>(() => [...d().common.rows], { timeoutMs: duration("--duration-quick") }), commonShown = progressive(commonRows);
  const commonSec = () => <Show when={commonRows().length}><section class="pn-sec"><span class="lbl">{d().common.exact ? "Common foods" : "Nearest"}</span><For each={commonShown()}>{(r) => r.kind === "food" ? row(r) : groupRow(r)}</For></section></Show>;
  const sec = <T,>(title: string, list: T[], draw: (x: T) => JSX.Element, max?: number): JSX.Element => <Show when={list.length}><section class="pn-sec"><span class="lbl">{title}</span><For each={max ? list.slice(0, max) : list}>{(x) => draw(x)}</For></section></Show>;
  const nothing = () => !d().pots.length && !d().recipes.length && !d().foods.length && !d().common.rows.length && !d().inRecipe.length;

  return <Full title={forMeal ? "Add food" : "Add ingredient"} label={forMeal ? "Add food" : "Add ingredient"} sub={forMeal ? undefined : `To ${d().into}`} onBack={back} pane class="wo kt"
    action={<Show when={forMeal}><DropMenu label="Meal" items={() => BANDS.map(b => ({ label: b.name, on: b.name === d().into, run: () => s.act("meal", { name: b.name }) }))}
      trigger={(o) => <Chip menu onClick={o} label={`Meal: ${d().into}`}>{d().into}</Chip>} /></Show>}
    under={<div class="kt-find">
        <Show when={d().scanning}><BarcodeCam looking={d().looking} onCode={(code) => s.act("barcode", { code })} /></Show>
        <Find label="Search" value={q()} onInput={setQ} />
        <Seg class="kt-fill" label="Show" value={tab()} onChange={setTab} options={forMeal ? TABS : [TABS[0], TABS[3], TABS[2]]} /></div>}
    foot={<div class="wo-foot"><Btn small onClick={() => s.act("scan", { on: !d().scanning })}>{d().scanning ? "Stop" : <><ScanBarcode size={18} />Scan</>}</Btn><Btn small onClick={() => { search(q()); s.act("custom"); }}>Custom ingredient</Btn></div>}>
    <>
      <Show when={tab() === "all"}>
        {sec(`In the recipe · ${d().inRecipe.length}`, d().inRecipe, row)}
        {sec("In the fridge", d().pots, pot, found() ? undefined : 3)}
        {sec(found() ? "Yours" : forMeal ? "Recent" : "Recent ingredients", found() ? d().foods : d().foods.filter(x => !x.listed), row, found() ? 20 : 8)}
        {sec("Recipes", d().recipes, row, found() ? 10 : 4)}
        {commonSec()}
      </Show>
      <Show when={tab() === "fridge"}>{sec(`Pots · ${d().pots.length}`, d().pots, pot)}<Show when={!d().pots.length && !nothing()}><section class="pn-sec"><div class="pn-row pn-quiet">{found() ? "Not in the fridge" : "Nothing cooked"}</div></section></Show></Show>
      <Show when={tab() === "recipes"}>{sec(`Recipes · ${d().recipes.length}`, d().recipes, row)}</Show>
      <Show when={tab() === "foods"}>{sec(`Ingredients · ${d().foods.length}`, d().foods, row)}{commonSec()}</Show>
      <Show when={nothing()}><section class="pn-sec"><div class="pn-row pn-quiet">{found() ? `Nothing called “${found()}”` : "Nothing saved yet"}</div></section></Show>
    </>
  </Full>;
}
