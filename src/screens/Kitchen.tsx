import { kitchenModel } from "../app/models/kitchen";
import { state } from "../app/log";
import { PotRow } from "../ui/PotRow";
import { For, Show, type JSX } from "solid-js";
import { Plus } from "lucide-solid";
import { starters } from "../domain/starters";
import { dateKey } from "../domain/calc";
import { fromRecipe, macrosOf } from "../domain/entry";
import { open, send, E, unit, logTime, today } from "../app/nav";
import { Page, Seg } from "../ui/kit";
import { DropMenu, Ring, holdable } from "../ui/food";
import { AddRow, Figure, Find, HitBar, IconAct } from "../ui/kitchen";
import { eatPortion } from "../app/oneTap";
import type { Macros } from "../domain/types";

type KPage = "fridge" | "recipes";
// Kitchen: what's in the fridge and your recipes, a page each, switched in the header. Ingredients are in Settings.
export default function Kitchen(props: { page: KPage }) {
  const { q, setQ, pots, over, recipes, db, inFridge, makes, all, ready, recipeMenu } = kitchenModel();
  // A recipe: a serving's energy in its ring, over its name.
  const Card = (c: { name: string; sub: string; stocked?: boolean; m: Macros; on: JSX.ButtonHTMLAttributes<HTMLButtonElement> }) => <button class="kn-idea" aria-label={c.name} {...c.on}>
    <span class="mk-ring"><Ring m={c.m} plus /><span><b>{E(c.m.kcal)}</b></span></span><b>{c.name}</b><small class="mono" data-stocked={c.stocked ? "" : undefined}>{c.sub}</small></button>;
  const starterCards = () => <For each={state.recipes.length ? [] : starters(db())}>{(s) => <Card name={s.name} sub={`Serves ${s.serves}`} m={macrosOf(fromRecipe({ id: "", ...s }))} on={{ onClick: () => open({ name: "recipe", start: s }) }} />}</For>;

  return <Page title="Kitchen" class="kt" right={<Seg label="Kitchen" value={props.page} onChange={(view) => { setQ(""); send({ type: "VIEW", view }); }}
      options={[{ v: "fridge", label: "Fridge" }, { v: "recipes", label: "Recipes" }]} />}>
    <div class="full-pane pn-tab">
    <Show when={props.page === "fridge"}>
      <Show when={pots().length} fallback={<section class="pn-sec fr-none"><HitBar n={4} left={0} /><b>Nothing cooked</b>
          <div class="kt-two"><button onClick={() => open({ name: "cook" })}>Cook something</button><button onClick={() => send({ type: "VIEW", view: "recipes" })}>From a recipe</button></div></section>}>
        <section class="pn-sec"><Figure n={String(ready() || pots().length)} of={ready() ? ready() === 1 ? "portion" : "portions" : pots().length === 1 ? "pot" : "pots"}><span class="kt-side mono"><b>{E(all())}</b>{unit()}</span></Figure></section>
        <section class="pn-sec fr-list"><For each={pots()}>{(it) => <PotRow it={it} onOpen={() => open({ name: "eatCook", cookId: it.cook.id })} onEat={() => void eatPortion(it.cook, logTime())} />}</For>
          <AddRow onClick={() => open({ name: "cook" })}>Cook something</AddRow></section></Show>
      {/* Finished today or last night: gone from the count, but there to put something back into. */}
      <Show when={over().length}><section class="pn-sec fr-over"><span class="lbl">Finished</span><For each={over()}>{(it) => <PotRow it={it} ended={dateKey(it.at) === today() ? "Finished today" : "Finished yesterday"} onOpen={() => open({ name: "eatCook", cookId: it.cook.id })} />}</For></section></Show>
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
