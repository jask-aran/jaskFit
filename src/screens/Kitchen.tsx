import * as kitchen from "../core/kitchen";
import { screen } from "../ui/screen";
import { PotRow } from "../ui/PotRow";
import { For, Match, Show, Switch, type JSX } from "solid-js";
import { Plus } from "lucide-solid";
import { dateKey } from "../domain/calc";
import { open, send, E, unit, today } from "../app/nav";
import { Page, Seg } from "../ui/kit";
import { DropMenu, Ring, holdable } from "../ui/food";
import { AddRow, Figure, Find, HitBar, IconAct } from "../ui/kitchen";
import type { Macros } from "../domain/types";

type KPage = "fridge" | "recipes";
// Kitchen: what's in the fridge and your recipes, a page each, switched in the header. Ingredients are in Settings.
export default function Kitchen(props: { page: KPage }) {
  return <Page title="Kitchen" class="kt" right={<Seg label="Kitchen" value={props.page} onChange={(view) => send({ type: "VIEW", view })}
      options={[{ v: "fridge", label: "Fridge" }, { v: "recipes", label: "Recipes" }]} />}>
    <div class="full-pane pn-tab"><Switch><Match when={props.page === "fridge"}><Fridge /></Match><Match when={props.page === "recipes"}><Recipes /></Match></Switch></div>
  </Page>;
}

function Fridge() {
  const s = screen(kitchen.fridge()), pots = () => s.data.pots;
  return <>
    <Show when={pots().length} fallback={<section class="pn-sec fr-none"><HitBar n={4} left={0} /><b>Nothing cooked</b>
        <div class="kt-two"><button onClick={() => open({ name: "cook" })}>Cook something</button><button onClick={() => send({ type: "VIEW", view: "recipes" })}>From a recipe</button></div></section>}>
      <section class="pn-sec"><Figure n={String(s.data.portions || pots().length)} of={s.data.portions ? s.data.portions === 1 ? "portion" : "portions" : pots().length === 1 ? "pot" : "pots"}><span class="kt-side mono"><b>{E(s.data.kcal)}</b>{unit()}</span></Figure></section>
      <section class="pn-sec fr-list"><For each={pots()}>{(it) => <PotRow it={it} onOpen={() => open({ name: "eatCook", cookId: it.id })} onEat={() => s.act("eat", { pot: it.id })} />}</For>
        <AddRow onClick={() => open({ name: "cook" })}>Cook something</AddRow></section></Show>
    {/* Finished today or last night: gone from the count, but there to put something back into. */}
    <Show when={s.data.finished.length}><section class="pn-sec fr-over"><span class="lbl">Finished</span><For each={s.data.finished}>{(it) => <PotRow it={it} ended={dateKey(it.at) === today() ? "Finished today" : "Finished yesterday"} onOpen={() => open({ name: "eatCook", cookId: it.id })} />}</For></section></Show>
  </>;
}

// A recipe: a serving's energy in its ring, over its name.
const Card = (c: { name: string; sub: string; stocked?: boolean; m: Macros; on: JSX.ButtonHTMLAttributes<HTMLButtonElement> }) => <button class="kn-idea" aria-label={c.name} {...c.on}>
  <span class="mk-ring"><Ring m={c.m} plus /><span><b>{E(c.m.kcal)}</b></span></span><b>{c.name}</b><small class="mono" data-stocked={c.stocked ? "" : undefined}>{c.sub}</small></button>;
function Recipes() {
  const s = screen(kitchen.recipes()), search = (text: string) => s.act("search", { text });
  return <>
    <section class="pn-sec kn-top"><Find label="Search recipes" value={s.data.search} onInput={search} /><span class="kn-acts"><IconAct label="New recipe" onClick={() => open({ name: "recipe" })}><Plus /></IconAct></span></section>
    <section class="pn-sec"><div class="kn-cards">
      <For each={s.data.recipes}>{(r) => <DropMenu label={`${r.name} actions`} align="right" block items={() => [{ label: "Cook it", run: () => open({ name: "cook", recipeId: r.id }) }, { label: `Add to ${s.data.addsTo}`, run: () => s.act("addToMeal", { recipe: r.id }) }]}
        trigger={(menu) => <Card name={r.name} stocked={r.inFridge > 0} sub={r.inFridge ? `${r.inFridge} in the fridge` : r.makes} m={r.serving} on={holdable(menu, () => open({ name: "recipe", recipeId: r.id }))} />} />}</For>
      <Show when={!s.data.search}><For each={s.data.starters}>{(x) => <Card name={x.name} sub={`Serves ${x.serves}`} m={x.serving} on={{ onClick: () => s.act("start", { from: x.name }) }} />}</For></Show></div>
      <Show when={s.data.search && !s.data.recipes.length}><button class="pn-row pn-quiet" onClick={() => open({ name: "recipe" })}><span class="pn-lead"><Plus />New recipe</span></button></Show></section>
  </>;
}
