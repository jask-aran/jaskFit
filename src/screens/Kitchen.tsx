import { For, Show, createEffect, createMemo, createSignal, type JSX } from "solid-js";
import { CookingPot, Plus } from "lucide-solid";
import { matches, queryOf } from "../domain/foodSearch";
import { state } from "../store/store";
import { starters } from "../domain/starters";
import { loadFoodDb } from "../services/foods";
import { fridge, byRecent } from "../domain/calc";
import { fromRecipe, macrosOf, recipeYield } from "../domain/entry";
import { fmt, portionG, potEntry, potServes } from "../domain/amount";
import { open, send, E, unit, logTime } from "../ctx";
import { Page, Seg } from "../ui/kit";
import { DropMenu, Ring, RingPlus, holdable } from "../ui/food";
import { Find, IconAct, Parts } from "../ui/kitchen";
import { eatPortion } from "../sheets/oneTap";
import { mealAtTime } from "../sheets/mealDraft";
import type { Food, Macros, Recipe } from "../domain/types";

type KPage = "fridge" | "recipes";
type Pot = ReturnType<typeof fridge>[number];
// Kitchen: what's in the fridge and your recipes, a page each, switched in the header. Ingredients are in Settings.
export default function Kitchen(props: { page: KPage }) {
  const [q, setQ] = createSignal("");
  // The oldest first: it's what to eat next.
  const pots = createMemo(() => fridge(state.events).sort((a, b) => a.cook.at - b.cook.at));
  const mine = createMemo(() => state.recipes.slice().sort(byRecent(state.events)));
  const recipes = createMemo(() => mine().filter(r => matches(r.name, queryOf(q()))));
  // With no recipes yet, a few to start from, made of the bundled foods.
  const [db, setDb] = createSignal<Food[]>([]);
  createEffect(() => { if (!state.recipes.length) loadFoodDb().then(setDb).catch(() => {}); });
  const portions = (it: Pot) => { const g = portionG(it.cook, state.recipes); return g ? Math.floor(it.left / g + 1e-6) : 0; };
  const inFridge = createMemo(() => { const n = new Map<string, number>(); for (const it of pots()) if (it.cook.recipeId) n.set(it.cook.recipeId, (n.get(it.cook.recipeId) ?? 0) + portions(it)); return n; });
  const makes = (r: Recipe) => r.serves ? `Serves ${r.serves}` : `${fmt(recipeYield(r))} g`;

  // A pot: its name, age and a portion's energy, how many portions are left, a ring that eats one, and under it all a bar
  // of the portions, lit while they're still there.
  const PotCard = (c: { it: Pot }) => {
    const n = () => potServes(c.it.cook, state.recipes) ?? 0, old = () => c.it.ageDays >= 4;
    const one = () => macrosOf(potEntry(c.it.cook, { foods: state.foods, recipes: state.recipes, events: state.events }));
    const when = () => c.it.ageDays === 0 ? "Today" : c.it.ageDays === 1 ? "Yesterday" : `${c.it.ageDays} days`;
    return <div class="kn-pot"><button class="kn-open" aria-label={c.it.cook.name} onClick={() => open({ name: "eatCook", cookId: c.it.cook.id })}>
        <span class="kn-what"><b>{c.it.cook.name}</b><span class="mono"><span data-warn={old() ? "" : undefined}>{when()}</span> · {E(one().kcal)} {unit()}</span></span>
        <span class="kn-left"><b>{portions(c.it) || fmt(c.it.left)}</b><span class="mono">{portions(c.it) ? `of ${n()}` : "g"}</span></span>
        <Parts n={n() || 1} on={(i) => (i + 0.5) / (n() || 1) < c.it.left / c.it.cook.cookedG} /></button>
      <RingPlus m={one()} label={`Eat a portion of ${c.it.cook.name}`} onClick={() => void eatPortion(c.it.cook, logTime())} /></div>;
  };
  // A recipe: a serving's energy in its ring, over its name.
  const Card = (c: { name: string; sub: string; stocked?: boolean; m: Macros; on: JSX.ButtonHTMLAttributes<HTMLButtonElement> }) => <button class="kn-idea" aria-label={c.name} {...c.on}>
    <span class="mk-ring"><Ring m={c.m} plus /><span><b>{E(c.m.kcal)}</b></span></span><b>{c.name}</b><small class="mono" data-stocked={c.stocked ? "" : undefined}>{c.sub}</small></button>;
  const starterCards = () => <For each={state.recipes.length ? [] : starters(db())}>{(s) => <Card name={s.name} sub={`Serves ${s.serves}`} m={macrosOf(fromRecipe({ id: "", ...s }))} on={{ onClick: () => open({ name: "recipe", start: s }) }} />}</For>;
  const toCook = () => mine().filter(r => !inFridge().get(r.id)).slice(0, 4);
  const recipeMenu = (r: Recipe) => [{ label: "Cook it", run: () => open({ name: "cook", recipeId: r.id }) }, { label: `Add to ${mealAtTime(logTime()).band}`, run: () => open({ name: "amount", entry: fromRecipe(r), target: "log" }) }];

  return <Page title="Kitchen" class="kt" right={<Seg label="Kitchen" value={props.page} onChange={(view) => { setQ(""); send({ type: "VIEW", view }); }}
      options={[{ v: "fridge", label: "Fridge" }, { v: "recipes", label: "Recipes" }]} />}>
    <div class="full-pane pn-tab">
    <Show when={props.page === "fridge"}>
      <Show when={pots().length}><section class="pn-sec"><div class="kn-shelf"><For each={pots()}>{(it) => <PotCard it={it} />}</For></div></section></Show>
      <section class="pn-sec"><Show when={pots().length}><span class="lbl kn-lbl">Cook</span></Show>
        <div class="kn-cards"><button class="kn-cook" onClick={() => open({ name: "cook" })}><span><CookingPot aria-hidden="true" /></span><b>Cook something</b></button>
          <For each={toCook()}>{(r) => <Card name={r.name} sub={makes(r)} m={macrosOf(fromRecipe(r))} on={{ onClick: () => open({ name: "cook", recipeId: r.id }) }} />}</For>{starterCards()}</div></section>
    </Show>

    <Show when={props.page === "recipes"}>
      <section class="pn-sec kn-top"><Find label="Search recipes" value={q()} onInput={setQ} /><span class="kn-acts"><IconAct label="New recipe" onClick={() => open({ name: "recipe" })}><Plus /></IconAct></span></section>
      <section class="pn-sec"><div class="kn-cards">
        <For each={recipes()}>{(r) => { const n = () => inFridge().get(r.id) ?? 0; return <DropMenu label={`${r.name} actions`} align="right" block items={() => recipeMenu(r)}
          trigger={(menu) => <Card name={r.name} stocked={n() > 0} sub={n() ? `${n()} in the fridge` : makes(r)} m={macrosOf(fromRecipe(r))} on={holdable(menu, () => open({ name: "recipe", recipeId: r.id }))} />} />; }}</For>
        <Show when={!q()}>{starterCards()}</Show></div>
        <Show when={q() && !recipes().length}><button class="pn-row pn-quiet" onClick={() => open({ name: "recipe" })}><span class="pn-lead"><Plus />New recipe</span></button></Show></section>
    </Show>
    </div>
  </Page>;
}
