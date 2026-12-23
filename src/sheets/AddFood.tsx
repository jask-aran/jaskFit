import * as core from "../core/food";
import type { PotShown } from "../core/kitchen";
import { screen } from "../ui/screen";
import { PotRow } from "../ui/PotRow";
import { For, Show, createDeferred, createEffect, createSignal, on, onMount, type JSX } from "solid-js";
import { duration } from "@/components/ui/motion";
import { progressive } from "../ui/progressive";
import { ScanBarcode } from "lucide-solid";
import { BANDS } from "../domain/calc";
import { back } from "../app/nav";
import { Full, Seg } from "../ui/kit";
import { Btn, Chip, DropMenu, RingPlus } from "../ui/food";
import { BarcodeCam } from "../ui/BarcodeCam";
import { Find, PaneRow } from "../ui/kitchen";

type Tab = "all" | "fridge" | "recipes" | "foods";
type Data = ReturnType<ReturnType<typeof core.add>["show"]>;
type Common = Data["common"]["rows"][number];
const TABS: { v: Tab; label: string }[] = [{ v: "all", label: "All" }, { v: "fridge", label: "Fridge" }, { v: "recipes", label: "Recipes" }, { v: "foods", label: "Ingredients" }];

// Add food (canvas 1 · Add food): one screen for a food into a meal (target "meal") or an ingredient into a recipe or a
// cook ("cook"). Search, then a list in sections; each row shows its usual amount and energy. Tap a row for How much;
// tap its ring to add it at that amount, which ticks the row and offers Undo. Scan, at the bottom, opens the
// barcode camera (ui/BarcodeCam.tsx); Custom ingredient is for what isn't here.
export default function AddFood(p: { target: "meal" | "cook"; scan?: boolean; swap?: string }) {
  const s = screen(core.add({ name: "add", ...p })), d = () => s.data, forMeal = p.target === "meal";
  const [tab, setTab] = createSignal<Tab>("all");
  // What's being typed shows at once; the search follows by a beat (when the browser is idle, at most a quick beat later).
  const [q, setQ] = createSignal(s.data.search), typed = createDeferred(q, { timeoutMs: duration("--duration-quick") });
  const search = (text: string) => { if (text !== d().search) s.act("search", { text }); };
  createEffect(on(typed, search, { defer: true }));
  const found = () => d().search.trim();
  // Something went into the recipe: on to the next, with the search empty and ready. (A meal keeps it: you may want the same again.)
  let find: HTMLInputElement | undefined;
  if (!forMeal) { createEffect(on(() => d().inRecipe.length, (n, was) => { if (n > (was ?? n)) { setQ(""); search(""); find?.focus({ preventScroll: true }); } return n; }));
    onMount(() => { if (!p.scan && !p.swap) find?.focus({ preventScroll: true }); }); }

  const pot = (x: PotShown & { added: boolean }) => { const label = `${x.name} · ${new Date(x.cookedAt).toLocaleDateString("en-AU", { weekday: "short" })}`;
    return <PotRow it={x} label={label} done={x.added} eat={`Add ${label}`} onOpen={() => s.act("open", { id: x.id })} onEat={() => s.act("add", { id: x.id })} />; };
  const row = (x: Data["foods"][number] | Data["recipes"][number]) => <PaneRow name={x.name} sub={x.detail} kcal={x.kcal} m={x} onClick={() => s.act("open", { id: x.id })} label={x.name}
    end={<RingPlus m={x} label={`Add ${x.name}`} done={x.added} onClick={() => s.act("add", { id: x.id })} />} />;
  // Your own foods draw first, and the common ones in a step of their own after them.
  const commonRows = createDeferred<Common[]>(() => [...d().common.rows], { timeoutMs: duration("--duration-quick") }), commonShown = progressive(commonRows);
  const commonSec = () => <Show when={commonRows().length}><section class="pn-sec"><span class="lbl">{d().common.exact ? "Common foods" : "Nearest"}</span><For each={commonShown()}>{(r) => row(r)}</For></section></Show>;
  const sec = <T,>(title: string, list: T[], draw: (x: T) => JSX.Element, max?: number): JSX.Element => <Show when={list.length}><section class="pn-sec"><span class="lbl">{title}</span><For each={max ? list.slice(0, max) : list}>{(x) => draw(x)}</For></section></Show>;
  const nothing = () => !d().pots.length && !d().recipes.length && !d().foods.length && !d().common.rows.length && (!!found() || !d().inRecipe.length);

  return <Full title={forMeal ? "Add food" : d().swaps ? "Swap ingredient" : "Add ingredient"} label={forMeal ? "Add food" : d().swaps ? "Swap ingredient" : "Add ingredient"} sub={forMeal ? undefined : d().swaps ? `For ${d().swaps}` : `To ${d().into}${d().inRecipe.length ? ` · ${d().inRecipe.length}` : ""}`} onBack={back} pane class="wo kt kt-pick"
    action={<Show when={forMeal}><DropMenu label="Meal" items={() => BANDS.map(b => ({ label: b.name, on: b.name === d().into, run: () => s.act("meal", { name: b.name }) }))}
      trigger={(o) => <Chip menu onClick={o} label={`Meal: ${d().into}`}>{d().into}</Chip>} /></Show>}
    under={<div class="kt-find">
        <Show when={d().scanning}><BarcodeCam looking={d().looking} onCode={(code) => s.act("barcode", { code })} /></Show>
        <Find ref={(el) => find = el} label="Search" value={q()} onInput={setQ} />
        <Seg class="kt-fill" label="Show" value={tab()} onChange={setTab} options={forMeal ? TABS : [TABS[0], TABS[3], TABS[2]]} /></div>}
    foot={<div class="wo-foot"><Btn small onClick={() => s.act("scan", { on: !d().scanning })}>{d().scanning ? "Stop" : <><ScanBarcode size={18} />Scan</>}</Btn><Btn small onClick={() => { search(q()); s.act("custom"); }}>Custom ingredient</Btn></div>}>
    <>
      <Show when={tab() === "all"}>
        {sec("In the fridge", d().pots, pot, found() ? undefined : 3)}
        {sec(found() ? "Yours" : forMeal ? "Recent" : "Cooked with before", found() || forMeal ? d().foods : d().foods.filter(x => x.cookedWith && !x.added), row, found() ? 20 : 8)}
        {sec("Recipes", found() || forMeal ? d().recipes : [], row, found() ? 10 : 4)}
        {sec(`In the recipe · ${d().inRecipe.length}`, found() ? [] : d().inRecipe, row)}
        {commonSec()}
      </Show>
      <Show when={tab() === "fridge"}>{sec(`Pots · ${d().pots.length}`, d().pots, pot)}<Show when={!d().pots.length && !nothing()}><section class="pn-sec"><div class="pn-row pn-quiet">{found() ? "Not in the fridge" : "Nothing cooked"}</div></section></Show></Show>
      <Show when={tab() === "recipes"}>{sec(`Recipes · ${d().recipes.length}`, d().recipes, row)}<Show when={!d().recipes.length && !nothing()}><section class="pn-sec"><div class="pn-row pn-quiet">{found() ? `No recipe called “${found()}”` : "No recipes yet"}</div></section></Show></Show>
      <Show when={tab() === "foods"}>{sec(`Ingredients · ${d().foods.length}`, d().foods, row)}{commonSec()}</Show>
      <Show when={nothing() && (forMeal || found())}><section class="pn-sec"><div class="pn-row pn-quiet">{found() ? `Nothing called “${found()}”` : "Nothing saved yet"}</div></section></Show>
    </>
  </Full>;
}
