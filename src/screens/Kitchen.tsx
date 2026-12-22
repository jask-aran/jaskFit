import { For, Show, createEffect, createMemo, createSignal, type JSX } from "solid-js";
import { haptic } from "@/components/ui/haptics";
import { ChevronRight, CookingPot, Plus, ScanBarcode } from "lucide-solid";
import { matches, queryOf } from "../domain/foodSearch";
import { deleteFood, saveScannedFood, state } from "../store/store";
import { staples, starters } from "../domain/starters";
import { loadFoodDb } from "../services/foods";
import { fridge, byRecent } from "../domain/calc";
import { fromFood, fromRecipe, macrosOf, recipeYield, sumOf } from "../domain/entry";
import { fmt, portionG, potEntry, potServes } from "../domain/amount";
import { open, send, E, unit, logTime } from "../ctx";
import { Page, reportSaveError, toast } from "../ui/kit";
import { DropMenu, Ring, RingPlus, holdable } from "../ui/food";
import { Find, HoldRow, Parts } from "../ui/kitchen";
import { eatPortion } from "../sheets/oneTap";
import { mealAtTime } from "../sheets/mealDraft";
import type { Entry, Food, Macros, Recipe } from "../domain/types";

type KPage = "fridge" | "recipes" | "foods";
const VIEW = { fridge: "Kitchen", recipes: "Recipes", foods: "Ingredients" };
const SOME = 3, FEW = 10;
// Kitchen: one page with what's in the fridge, your recipes and your ingredients, the last used of each first, and one
// search over all three. A section's name opens the whole of it.
export default function Kitchen(props: { page: KPage }) {
  const [q, setQ] = createSignal("");
  const has = (s: string) => matches(s, queryOf(q()));
  const on = (k: KPage) => props.page === "fridge" || props.page === k;
  const go = (view: KPage) => { setQ(""); send({ type: "VIEW", view }); };
  const some = <T,>(all: T[]) => props.page === "fridge" && !q() ? all.slice(0, SOME) : all;
  const pots = createMemo(() => fridge(state.events).filter(it => has(it.cook.name)));
  const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short" });
  const cooked = (rid: string) => state.events.filter((e) => e.kind === "cook" && e.recipeId === rid).length;
  const recipes = createMemo(() => state.recipes.filter(r => has(r.name)).sort(byRecent(state.events)));
  // The whole list reads by name; the few on the front are the last used.
  const foods = createMemo(() => { const l = state.foods.filter(f => has(`${f.name} ${f.brand ?? ""}`)); return props.page === "foods" || q() ? l.sort((a, b) => a.name.localeCompare(b.name)) : l.sort(byRecent(state.events)); });
  // A kitchen with little in it offers starter recipes and staples, from the bundled foods.
  const [db, setDb] = createSignal<Food[]>([]);
  createEffect(() => { if (state.foods.length < FEW || !state.recipes.length) loadFoodDb().then(setDb).catch(() => {}); });
  const staple = createMemo(() => { if (state.foods.length >= FEW) return []; const mine = new Set(state.foods.map(f => f.id)); return staples(db()).filter(f => !mine.has(f.id)).slice(0, 8); });
  const keep = async (f: Food) => { haptic("confirm"); try { await saveScannedFood(f); toast(`${f.name} added`, () => deleteFood(f.id)); } catch (error) { reportSaveError(error); } };
  const log = (e: Entry) => open({ name: "amount", entry: e, target: "log" });
  const eatInto = () => `Add to ${mealAtTime(logTime()).band}`;
  const foodRow = (f: Food) => {
    const e = () => fromFood(f);
    const per = () => f.base === "serving" ? (f.units[0] ? `per ${f.units[0].label}` : "per serving") : `per ${e().amt} ${f.base}`;
    return <HoldRow name={f.name} sub={[f.brand ?? (f.id.startsWith("gen-") ? "Common food" : f.barcode ? "Scanned" : ""), per()].filter(Boolean).join(" · ")}
      kcal={macrosOf(e()).kcal} m={macrosOf(e())} label={f.name} onClick={() => open({ name: "food", foodId: f.id })}
      menu={() => [{ label: eatInto(), run: () => log(fromFood(f)) }, { label: "Edit", run: () => open({ name: "food", foodId: f.id }) }]} />;
  };

  const Act = (a: { label: string; onClick: () => void; children: JSX.Element }) => <button aria-label={a.label} onClick={() => a.onClick()}>{a.children}</button>;
  // The ways to add to each: beside its name on the front, in the header on its own list.
  const acts: Record<KPage, () => JSX.Element> = {
    fridge: () => <Act label="Cook something" onClick={() => open({ name: "cook" })}><Plus /></Act>,
    recipes: () => <Act label="New recipe" onClick={() => open({ name: "recipe" })}><Plus /></Act>,
    foods: () => <><Act label="Scan into kitchen" onClick={() => open({ name: "scan", target: "library" })}><ScanBarcode /></Act><Act label="Custom ingredient" onClick={() => open({ name: "food" })}><Plus /></Act></>,
  };
  const Head = (h: { view: KPage; label: string; n: number }) => <Show when={props.page === "fridge"}><div class="kn-head">
    <Show when={h.view !== "fridge" && !q() && h.n > 0} fallback={<span class="kn-name"><b>{h.label}</b><span class="mono">{h.n || ""}</span></span>}>
      <button class="kn-name" aria-label={h.label} onClick={() => go(h.view)}><b>{h.label}</b><span class="mono">{h.n}</span><ChevronRight aria-hidden="true" /></button></Show>
    <span class="kn-acts">{acts[h.view]()}</span></div></Show>;
  const recipeMenu = (r: Recipe) => [{ label: "Cook it", run: () => open({ name: "cook", recipeId: r.id }) }, { label: eatInto(), run: () => log(fromRecipe(r)) }];
  // A recipe on the front: a serving's energy in its ring, over its name.
  const Card = (c: { name: string; m: Macros; on: JSX.ButtonHTMLAttributes<HTMLButtonElement> }) => <button class="kn-idea" aria-label={c.name} {...c.on}>
    <span class="mk-ring"><Ring m={c.m} plus /><span><b>{E(c.m.kcal)}</b></span></span><b>{c.name}</b></button>;
  // While searching, a section with nothing in it stays out of the way.
  const show = (k: KPage, n: number) => on(k) && (!q() || n > 0);

  return <Page title={VIEW[props.page]} class="kt" sub={props.page === "fridge" ? undefined : String(props.page === "recipes" ? state.recipes.length : state.foods.length)}
    right={<Show when={props.page !== "fridge"}><span class="kn-acts">{acts[props.page]()}</span></Show>} onBack={props.page === "fridge" ? undefined : () => go("fridge")}>
    <div class="full-pane pn-tab">
    <section class="pn-sec kn-find"><Find label={props.page === "recipes" ? "Search recipes" : props.page === "foods" ? "Search ingredients" : "Search kitchen"} value={q()} onInput={setQ} /></section>

    <Show when={show("fridge", pots().length) && props.page === "fridge"}><section class="pn-sec">
      <Head view="fridge" label="Fridge" n={pots().length} />
      <Show when={pots().length} fallback={<button class="kn-cook" onClick={() => open({ name: "cook" })}><span><CookingPot aria-hidden="true" /></span><b>Cook something</b></button>}>
        <div class="kn-pots"><For each={pots()}>{(it) => {
          const pg = () => portionG(it.cook, state.recipes), n = () => potServes(it.cook, state.recipes) ?? 0, left = () => pg() ? Math.floor(it.left / pg()! + 1e-6) : 0;
          const one = () => macrosOf(potEntry(it.cook, { foods: state.foods, recipes: state.recipes, events: state.events }));
          return <div class="kn-pot"><button class="kn-open" aria-label={it.cook.name} onClick={() => open({ name: "eatCook", cookId: it.cook.id })}>
              <b>{it.cook.name}</b><span class="mono"><span data-warn={it.ageDays >= 4 ? "" : undefined}>{it.ageDays >= 4 ? `${it.ageDays} days` : day(it.cook.at)}</span> · {E(one().kcal)} {unit()}</span>
              <Parts n={n() || 1} on={(i) => (i + 0.5) / (n() || 1) < it.left / it.cook.cookedG} />
              <span class="kn-left">{left() || fmt(it.left)}<small class="mono">{left() ? "left" : "g left"}</small></span></button>
            <RingPlus m={one()} label={`Eat a portion of ${it.cook.name}`} onClick={() => void eatPortion(it.cook, logTime())} /></div>;
        }}</For></div></Show></section></Show>

    <Show when={show("recipes", recipes().length)}><section class="pn-sec">
      <Head view="recipes" label="Recipes" n={recipes().length} />
      <Show when={props.page === "fridge" && !q()} fallback={<>
      <For each={recipes()}>{(r) =>
        <HoldRow name={r.name} sub={[r.serves ? `Serves ${r.serves}` : `${fmt(recipeYield(r))} g`, cooked(r.id) ? `cooked ${cooked(r.id)}×` : ""].filter(Boolean).join(" · ")}
          kcal={macrosOf(fromRecipe(r)).kcal} m={sumOf(r.ingredients)} label={r.name} onClick={() => open({ name: "recipe", recipeId: r.id })}
          menu={() => recipeMenu(r)} />}</For></>}>
        <div class="kn-pots"><For each={recipes().slice(0, 4)}>{(r) => <DropMenu label={`${r.name} actions`} align="right" block items={() => recipeMenu(r)}
            trigger={(menu) => <Card name={r.name} m={macrosOf(fromRecipe(r))} on={holdable(menu, () => open({ name: "recipe", recipeId: r.id }))} />} />}</For>
          <Show when={!state.recipes.length}><For each={starters(db())}>{(s) => <Card name={s.name} m={macrosOf(fromRecipe({ id: "", ...s }))} on={{ onClick: () => open({ name: "recipe", start: s }) }} />}</For></Show></div></Show>
</section></Show>

    <Show when={show("foods", foods().length)}><section class="pn-sec">
      <Head view="foods" label="Ingredients" n={foods().length} />
      <For each={some(foods())} >{foodRow}</For>
      <Show when={!q() && staple().length}><div class="kn-staples"><For each={staple()}>{(f) => <button aria-label={`Add ${f.name}`} onClick={() => keep(f)}><Ring m={f.per} />{f.name}<Plus aria-hidden="true" /></button>}</For></div></Show></section></Show>

    <Show when={q() && !(on("fridge") && props.page === "fridge" && pots().length) && !(on("recipes") && recipes().length) && !(on("foods") && foods().length)}>
      <section class="pn-sec"><button class="pn-row pn-quiet" onClick={() => open({ name: "food", name0: q().trim() })}><span class="pn-lead"><Plus />Custom ingredient</span></button></section></Show>
    </div>
  </Page>;
}
