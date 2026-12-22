import { For, Show, createEffect, createMemo, createSignal, type JSX } from "solid-js";
import { Plus } from "lucide-solid";
import { matches, queryOf } from "../domain/foodSearch";
import { state } from "../store/store";
import { starters } from "../domain/starters";
import { loadFoodDb } from "../services/foods";
import { fridge, byRecent, cookPer100, ofGrams } from "../domain/calc";
import { fromRecipe, macrosOf, recipeYield } from "../domain/entry";
import { fmt, portionG, potEntry, potServes, round2 } from "../domain/amount";
import { open, send, E, unit, logTime } from "../ctx";
import { Page, Seg } from "../ui/kit";
import { DropMenu, Ring, RingPlus, holdable } from "../ui/food";
import { AddRow, Figure, Find, HitBar, IconAct } from "../ui/kitchen";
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

  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  // A pot is one cook: its own energy and macros, whatever its recipe says. A tap opens it; the ring eats a portion.
  const PotRow = (c: { it: Pot }) => {
    const n = () => potServes(c.it.cook, state.recipes) ?? 0, g = () => portionG(c.it.cook, state.recipes) ?? c.it.cook.cookedG, old = () => c.it.ageDays >= 4;
    const one = () => macrosOf(potEntry(c.it.cook, lib())), has = () => round2(c.it.left / g());
    const when = () => c.it.ageDays === 0 ? "Today" : c.it.ageDays === 1 ? "Yesterday" : `${c.it.ageDays} days`;
    return <div class="fr-pot"><button class="fr-open" aria-label={c.it.cook.name} onClick={() => open({ name: "eatCook", cookId: c.it.cook.id })}>
        <span class="fr-name"><b>{c.it.cook.name}</b><span class="mono"><span data-warn={old() ? "" : undefined}>{when()}</span> · {E(n() ? one().kcal : ofGrams(cookPer100(c.it.cook), c.it.left).kcal)} {unit()}{n() ? " each" : ""}</span></span>
        <span class="fr-left"><b>{n() ? has() : fmt(c.it.left)}</b><span class="mono">{n() ? `of ${n()}` : "g"}</span></span>
        <HitBar n={n() || 1} left={n() ? c.it.left / g() : c.it.left / c.it.cook.cookedG} /></button>
      <RingPlus m={one()} label={`Eat a portion of ${c.it.cook.name}`} onClick={() => void eatPortion(c.it.cook, logTime())} /></div>;
  };
  const all = createMemo(() => pots().reduce((t, it) => t + ofGrams(cookPer100(it.cook), it.left).kcal, 0));
  const ready = createMemo(() => pots().reduce((t, it) => t + portions(it), 0));
  // A recipe: a serving's energy in its ring, over its name.
  const Card = (c: { name: string; sub: string; stocked?: boolean; m: Macros; on: JSX.ButtonHTMLAttributes<HTMLButtonElement> }) => <button class="kn-idea" aria-label={c.name} {...c.on}>
    <span class="mk-ring"><Ring m={c.m} plus /><span><b>{E(c.m.kcal)}</b></span></span><b>{c.name}</b><small class="mono" data-stocked={c.stocked ? "" : undefined}>{c.sub}</small></button>;
  const starterCards = () => <For each={state.recipes.length ? [] : starters(db())}>{(s) => <Card name={s.name} sub={`Serves ${s.serves}`} m={macrosOf(fromRecipe({ id: "", ...s }))} on={{ onClick: () => open({ name: "recipe", start: s }) }} />}</For>;
  const recipeMenu = (r: Recipe) => [{ label: "Cook it", run: () => open({ name: "cook", recipeId: r.id }) }, { label: `Add to ${mealAtTime(logTime()).band}`, run: () => open({ name: "amount", entry: fromRecipe(r), target: "log" }) }];

  return <Page title="Kitchen" class="kt" right={<Seg label="Kitchen" value={props.page} onChange={(view) => { setQ(""); send({ type: "VIEW", view }); }}
      options={[{ v: "fridge", label: "Fridge" }, { v: "recipes", label: "Recipes" }]} />}>
    <div class="full-pane pn-tab">
    <Show when={props.page === "fridge"}>
      <Show when={pots().length} fallback={<section class="pn-sec fr-none"><HitBar n={4} left={0} /><b>Nothing cooked</b>
          <div class="kt-two"><button onClick={() => open({ name: "cook" })}>Cook something</button><button onClick={() => send({ type: "VIEW", view: "recipes" })}>From a recipe</button></div></section>}>
        <section class="pn-sec"><Figure n={String(ready() || pots().length)} of={ready() ? ready() === 1 ? "portion" : "portions" : pots().length === 1 ? "pot" : "pots"}><span class="kt-side mono"><b>{E(all())}</b>{unit()}</span></Figure></section>
        <section class="pn-sec fr-list"><For each={pots()}>{(it) => <PotRow it={it} />}</For>
          <AddRow onClick={() => open({ name: "cook" })}>Cook something</AddRow></section></Show>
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
