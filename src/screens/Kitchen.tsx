import { Button } from "@/components/ui/controls";
import { For, Show, createMemo, createSignal } from "solid-js";
import { matches, queryOf } from "../domain/foodSearch";
import { Search, X } from "lucide-solid";
import { state, addToMeal } from "../store/store";
import { fridge, byRecent, ofGrams, cookPer100, add, zero } from "../domain/calc";
import { fromFood, fromRecipe, macrosOf, recipeYield, sumOf } from "../domain/entry";
import { portionG, potEntry, potServes, amountText } from "../domain/amount";
import { open, send, E, unit, logTime } from "../ctx";
import { Page, Seg, toast, reportSaveError } from "../ui/kit";
import { Big, FoodRow, Macros, RingPlus, Section } from "../ui/food";
import { mealAtTime, takeBack } from "../sheets/mealDraft";

type KPage = "fridge" | "recipes" | "foods";
// Kitchen (canvas 7 and 8): what's in the fridge, your recipes and your ingredients, one tab each.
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
  const search = (label: string) => <div class="af2-search" style={{ "padding-top": "var(--space-xl)" }}><label><Search size={18} />
    <input placeholder="Search" aria-label={label} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
    <Show when={q()}><button aria-label="Clear search" onClick={() => setQ("")}><X size={18} /></button></Show></label></div>;

  return <Page title="Kitchen">
    <div class="ktabs"><Seg label="Kitchen" value={props.page} onChange={(v) => { setQ(""); send({ type: "VIEW", view: v }); }}
      options={[{ v: "fridge", label: "Fridge" }, { v: "recipes", label: "Recipes" }, { v: "foods", label: "Ingredients" }]} /></div>

    <Show when={props.page === "fridge"}>
      <Big n={E(inFridge().kcal)} unit={`${unit()} in the fridge`} />
      <Macros m={inFridge()} />
      <div class="fpad"><Section>{pots().length ? `${pots().length} pot${pots().length === 1 ? "" : "s"}` : "Nothing in the fridge"}</Section></div>
      <div class="flist">
        <For each={pots()} fallback={<div class="af2-empty">Cook something and what you don't eat lands here.</div>}>{(it) => {
          const pg = () => portionG(it.cook, state.recipes), n = () => potServes(it.cook, state.recipes);
          const sub = () => `${it.ageDays >= 4 ? `${it.ageDays} days` : day(it.cook.at)} · ${pg() ? `${Math.floor(it.left / pg()! + 1e-6)} of ${n()} left` : `${Math.round(it.left / it.cook.cookedG * 100)}% left`}`;
          const m = () => ofGrams(cookPer100(it.cook), it.left);
          return <FoodRow name={it.cook.name} sub={sub()} warn={it.ageDays >= 4} amount={`${Math.round(it.left).toLocaleString("en-AU")} / ${it.cook.cookedG.toLocaleString("en-AU")} g`}
            kcal={E(m().kcal)} m={m()} label={it.cook.name} onClick={() => open({ name: "eatCook", cookId: it.cook.id })}
            end={<RingPlus m={m()} label={`Eat a portion of ${it.cook.name}`} onClick={() => eat(it.cook.id)} />} />;
        }}</For>
      </div>
    </Show>

    <Show when={props.page === "recipes"}>
      {search("Search recipes")}
      <div class="af2-more" style={{ "padding-top": "var(--space-2xs)" }}><Button variant="secondary" size="lg" onClick={() => open({ name: "recipe" })}>New recipe</Button><Button variant="secondary" size="lg" onClick={() => open({ name: "cook" })}>Cook something</Button></div>
      <div class="fpad"><Section>Yours · {recipes().length}</Section></div>
      <div class="flist">
        <For each={recipes()} fallback={<div class="af2-empty">{q() ? "No recipe by that name." : "No recipes yet."}</div>}>{(r) => {
          const m = () => { const e = fromRecipe(r); return macrosOf(e); };
          const total = () => sumOf(r.ingredients);
          return <FoodRow name={r.name} sub={[r.serves ? `Serves ${r.serves}` : `${Math.round(recipeYield(r)).toLocaleString("en-AU")} g`, cooked(r.id) ? `cooked ${cooked(r.id)}×` : ""].filter(Boolean).join(" · ")}
            kcal={E(m().kcal)} m={total()} label={r.name} onClick={() => open({ name: "recipe", recipeId: r.id })} />;
        }}</For>
      </div>
    </Show>

    <Show when={props.page === "foods"}>
      {search("Search ingredients")}
      <div class="af2-more" style={{ "padding-top": "var(--space-2xs)" }}><Button variant="secondary" size="lg" onClick={() => open({ name: "scan", target: "library" })}>Scan a label</Button><Button variant="secondary" size="lg" onClick={() => open({ name: "food", name0: q().trim() || undefined })}>New ingredient</Button></div>
      <div class="fpad"><Section>Yours · {foods().length}</Section></div>
      <div class="flist">
        <For each={foods()} fallback={<div class="af2-empty">{q() ? "Nothing by that name." : "Scan a label or add one by hand."}</div>}>{(f) => {
          const e = () => fromFood(f);
          const per = () => f.base === "serving" ? (f.units[0] ? `per ${f.units[0].label}` : "per serving") : `per ${e().amt} ${f.base}`;
          return <FoodRow name={f.name} sub={[f.brand ?? (f.id.startsWith("gen-") ? "Common food" : f.barcode ? "Scanned" : "Typed"), per()].join(" · ")}
            kcal={E(macrosOf(e()).kcal)} m={macrosOf(e())} label={f.name} onClick={() => open({ name: "food", foodId: f.id })} />;
        }}</For>
      </div>
    </Show>
  </Page>;
}
