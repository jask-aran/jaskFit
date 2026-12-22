import { For, Show, createMemo, createSignal } from "solid-js";
import { matches, queryOf } from "../domain/foodSearch";
import { state, addToMeal } from "../store/store";
import { fridge, byRecent, ofGrams, cookPer100, add, zero } from "../domain/calc";
import { fromFood, fromRecipe, macrosOf, recipeYield, sumOf } from "../domain/entry";
import { portionG, potEntry, potServes, amountText } from "../domain/amount";
import { open, send, E, unit, logTime } from "../ctx";
import { Page, Seg, toast, reportSaveError } from "../ui/kit";
import { RingPlus } from "../ui/food";
import { AddRow, Discs, Figure, Find, PaneRow, Parts } from "../ui/kitchen";
import { mealAtTime, takeBack } from "../sheets/mealDraft";
import type { Food } from "../domain/types";

type KPage = "fridge" | "recipes" | "foods";
// Kitchen: what's in the fridge, your recipes and your ingredients, one tab each, on the card every tab uses.
export default function Kitchen(props: { page: KPage }) {
  const [q, setQ] = createSignal("");
  const has = (s: string) => matches(s, queryOf(q()));
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const pots = createMemo(() => fridge(state.events));
  const inFridge = createMemo(() => pots().reduce((t, it) => add(t, ofGrams(cookPer100(it.cook), it.left)), zero()));
  const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short" });
  const cooked = (rid: string) => state.events.filter((e) => e.kind === "cook" && e.recipeId === rid).length;
  // The ring on a pot eats a portion: into the meal of the hour, with Undo.
  const eat = async (cookId: string) => {
    const c = pots().find(x => x.cook.id === cookId)?.cook;
    if (!c) return;
    try {
      const e = potEntry(c, lib()), at = mealAtTime(logTime()), m = await addToMeal(at, [e]);
      toast(`${amountText(e, lib())} ${c.name} added to ${at.band}`, () => takeBack(m.id, [e]));
    } catch (error) { reportSaveError(error); }
  };
  const recipes = createMemo(() => state.recipes.filter(r => has(r.name)).sort(byRecent(state.events)));
  const foods = createMemo(() => state.foods.filter(f => has(`${f.name} ${f.brand ?? ""}`)).sort((a, b) => a.name.localeCompare(b.name)));
  // What you've used lately comes first, once the list is long enough to scroll.
  const recent = createMemo(() => { if (q() || foods().length <= 8) return []; const used = new Set(state.events.flatMap(e => e.kind === "meal" ? e.items : e.kind === "cook" ? e.ingredients : []).map(i => i.src.kind === "food" ? i.src.id : "")); return foods().filter(f => used.has(f.id)).sort(byRecent(state.events)).slice(0, 4); });
  const portions = () => pots().reduce((n, it) => { const g = portionG(it.cook, state.recipes); return n + (g ? Math.floor(it.left / g + 1e-6) : 0); }, 0);
  const find = (label: string) => <Find label={label} value={q()} onInput={setQ} />;
  const foodRow = (f: Food) => {
    const e = () => fromFood(f);
    const per = () => f.base === "serving" ? (f.units[0] ? `per ${f.units[0].label}` : "per serving") : `per ${e().amt} ${f.base}`;
    return <PaneRow name={f.name} sub={[f.brand ?? (f.id.startsWith("gen-") ? "Common food" : f.barcode ? "Scanned" : ""), per()].filter(Boolean).join(" · ")}
      kcal={macrosOf(e()).kcal} m={macrosOf(e())} label={f.name} onClick={() => open({ name: "food", foodId: f.id })} />;
  };

  return <Page title="Kitchen" class="kt" right={<Seg label="Kitchen" value={props.page} onChange={(v) => { setQ(""); send({ type: "VIEW", view: v }); }}
      options={[{ v: "fridge", label: "Fridge" }, { v: "recipes", label: "Recipes" }, { v: "foods", label: "Ingredients" }]} />}>

    <div class="full-pane pn-tab">
    <Show when={props.page === "fridge"}>
      <section class="pn-sec"><span class="lbl">In the fridge</span>
        <Figure n={E(inFridge().kcal)}><Show when={portions()}><span class="kt-side mono"><b>{portions()}</b>portion{portions() === 1 ? "" : "s"}</span></Show></Figure>
        <Discs m={inFridge()} /></section>
      <section class="pn-sec"><span class="lbl">Pots</span>
        <For each={pots()}>{(it) => {
          const pg = () => portionG(it.cook, state.recipes), n = () => potServes(it.cook, state.recipes) ?? 0;
          const m = () => ofGrams(cookPer100(it.cook), it.left);
          return <PaneRow name={it.cook.name} warn={it.ageDays >= 4} label={it.cook.name} kcal={m().kcal} m={m()}
            sub={`${it.ageDays >= 4 ? `${it.ageDays} days` : day(it.cook.at)} · ${Math.round(it.left).toLocaleString("en-AU")} / ${it.cook.cookedG.toLocaleString("en-AU")} g`}
            side={pg() ? `${Math.floor(it.left / pg()! + 1e-6)} of ${n()}` : `${Math.round(it.left / it.cook.cookedG * 100)}%`}
            under={<Parts n={n() || 1} on={(i) => (i + 0.5) / (n() || 1) < it.left / it.cook.cookedG} />} onClick={() => open({ name: "eatCook", cookId: it.cook.id })}
            end={<RingPlus m={m()} label={`Eat a portion of ${it.cook.name}`} onClick={() => eat(it.cook.id)} />} />;
        }}</For>
        <AddRow onClick={() => open({ name: "cook" })}>Cook something</AddRow></section>
    </Show>

    <Show when={props.page === "recipes"}>
      <section class="pn-sec">{find("Search recipes")}</section>
      <section class="pn-sec"><span class="lbl">Recipes · {recipes().length}</span>
        <For each={recipes()} fallback={<Show when={q()}><div class="pn-row pn-quiet">No recipe by that name</div></Show>}>{(r) =>
          <PaneRow name={r.name} sub={[r.serves ? `Serves ${r.serves}` : `${Math.round(recipeYield(r)).toLocaleString("en-AU")} g`, cooked(r.id) ? `cooked ${cooked(r.id)}×` : ""].filter(Boolean).join(" · ")}
            kcal={macrosOf(fromRecipe(r)).kcal} m={sumOf(r.ingredients)} label={r.name} onClick={() => open({ name: "recipe", recipeId: r.id })} />}</For>
        <AddRow onClick={() => open({ name: "recipe" })}>New recipe</AddRow></section>
    </Show>

    <Show when={props.page === "foods"}>
      <section class="pn-sec">{find("Search ingredients")}
        <div class="kt-two" style={{ "margin-top": "var(--space-md)" }}><button onClick={() => open({ name: "scan", target: "library" })}>Scan a label</button><button onClick={() => open({ name: "food", name0: q().trim() || undefined })}>New ingredient</button></div></section>
      <Show when={recent().length}><section class="pn-sec"><span class="lbl">Recent</span><For each={recent()}>{foodRow}</For></section></Show>
      <section class="pn-sec"><span class="lbl">Ingredients · {foods().length}</span>
        <For each={foods()} fallback={<div class="pn-row pn-quiet">{q() ? "Nothing by that name" : "No ingredients yet"}</div>}>{foodRow}</For></section>
    </Show>
    </div>
  </Page>;
}
