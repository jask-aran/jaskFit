import { For, Show, createMemo, createSignal, type JSX } from "solid-js";
import { ChevronRight, Plus, ScanBarcode } from "lucide-solid";
import { matches, queryOf } from "../domain/foodSearch";
import { state } from "../store/store";
import { fridge, byRecent } from "../domain/calc";
import { fromFood, fromRecipe, macrosOf, recipeYield, sumOf } from "../domain/entry";
import { fmt, portionG, potEntry, potServes } from "../domain/amount";
import { open, send, E, unit, logTime } from "../ctx";
import { Page } from "../ui/kit";
import { RingPlus } from "../ui/food";
import { Find, HoldRow, Parts } from "../ui/kitchen";
import { eatPortion } from "../sheets/oneTap";
import { mealAtTime } from "../sheets/mealDraft";
import type { Entry, Food } from "../domain/types";

type KPage = "fridge" | "recipes" | "foods";
const VIEW = { fridge: "Kitchen", recipes: "Recipes", foods: "Ingredients" };
const SOME = 3;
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
  // While searching, a section with nothing in it stays out of the way.
  const show = (k: KPage, n: number) => on(k) && (!q() || n > 0);

  return <Page title={VIEW[props.page]} class="kt" sub={props.page === "fridge" ? undefined : String(props.page === "recipes" ? state.recipes.length : state.foods.length)}
    right={<Show when={props.page !== "fridge"}><span class="kn-acts">{acts[props.page]()}</span></Show>} onBack={props.page === "fridge" ? undefined : () => go("fridge")}>
    <div class="full-pane pn-tab">
    <section class="pn-sec kn-find"><Find label={props.page === "recipes" ? "Search recipes" : props.page === "foods" ? "Search ingredients" : "Search kitchen"} value={q()} onInput={setQ} /></section>

    <Show when={show("fridge", pots().length) && props.page === "fridge"}><section class="pn-sec">
      <Head view="fridge" label="Fridge" n={pots().length} />
      <Show when={pots().length} fallback={<button class="pn-row pn-quiet" onClick={() => open({ name: "cook" })}>Cook something</button>}>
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
      <For each={some(recipes())} fallback={<button class="pn-row pn-quiet" onClick={() => open({ name: "recipe" })}>New recipe</button>}>{(r) =>
        <HoldRow name={r.name} sub={[r.serves ? `Serves ${r.serves}` : `${fmt(recipeYield(r))} g`, cooked(r.id) ? `cooked ${cooked(r.id)}×` : ""].filter(Boolean).join(" · ")}
          kcal={macrosOf(fromRecipe(r)).kcal} m={sumOf(r.ingredients)} label={r.name} onClick={() => open({ name: "recipe", recipeId: r.id })}
          menu={() => [{ label: "Cook it", run: () => open({ name: "cook", recipeId: r.id }) }, { label: eatInto(), run: () => log(fromRecipe(r)) }]} />}</For></section></Show>

    <Show when={show("foods", foods().length)}><section class="pn-sec">
      <Head view="foods" label="Ingredients" n={foods().length} />
      <For each={some(foods())} fallback={<button class="pn-row pn-quiet" onClick={() => open({ name: "scan", target: "library" })}>Scan food</button>}>{foodRow}</For></section></Show>

    <Show when={q() && !(on("fridge") && props.page === "fridge" && pots().length) && !(on("recipes") && recipes().length) && !(on("foods") && foods().length)}>
      <section class="pn-sec"><button class="pn-row pn-quiet" onClick={() => open({ name: "food", name0: q().trim() })}><span class="pn-lead"><Plus />Custom ingredient</span></button></section></Show>
    </div>
  </Page>;
}
