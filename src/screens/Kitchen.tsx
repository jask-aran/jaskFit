import * as kitchen from "../core/kitchen";
import { screen } from "../ui/screen";
import { PotRow } from "../ui/PotRow";
import { For, Match, Show, Switch, type JSX } from "solid-js";
import { BookOpen, CookingPot, Copy, Pencil, Plus, Scale, Trash2, Utensils } from "lucide-solid";
import { dateKey } from "../domain/calc";
import { open, send, E, unit, today } from "../app/nav";
import { Page, Seg } from "../ui/kit";
import type { PotShown } from "../core/kitchen";
import { arrivals, rolling } from "../ui/arrive";
import { DropMenu, Ring, holdable, type MenuItem } from "../ui/food";
import { AddRow, Figure, Find, HitBar, HoldRow, IconAct } from "../ui/kitchen";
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
  const s = screen(kitchen.fridge()), pots = () => s.data.pots, count = rolling(() => ({ n: s.data.portions || s.data.pots.length, kcal: s.data.kcal }), ["n", "kcal"]);
  // A pot cooked or put back slides into its list.
  const newPot = arrivals();
  const potMenu = (it: PotShown): MenuItem[] => [{ label: it.of ? "Eat a portion" : "Eat some", icon: <Utensils />, run: () => it.of ? s.act("eat", { pot: it.id }) : open({ name: "eatCook", cookId: it.id }) },
    { label: "Weigh what's left", icon: <Scale />, run: () => open({ name: "reconcile", cookId: it.id }) }, { label: "Edit this cook", icon: <Pencil />, run: () => open({ name: "cook", cookId: it.id }) },
    ...(it.recipeId ? [{ label: "Open the recipe", icon: <BookOpen />, run: () => open({ name: "recipe", recipeId: it.recipeId! }) }] : [])];
  return <>
    {/* A pot still on the stove, kept as it was left. */}
    <Show when={s.data.cooking.length}><section class="pn-sec"><span class="lbl">Cooking</span><For each={s.data.cooking}>{(c) => { const go = () => open({ name: "cook", stove: c.id });
      return <HoldRow name={c.name} sub={`${c.ingredients} ingredient${c.ingredients === 1 ? "" : "s"} · since ${dateKey(c.since) === today() ? new Date(c.since).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }) : new Date(c.since).toLocaleDateString("en-AU", { weekday: "short" })}`} kcal={c.kcal} m={c} label={`Keep cooking ${c.name}`} onClick={go}
        menu={() => [{ label: "Keep cooking", icon: <CookingPot />, run: go }, { label: "Discard cook", icon: <Trash2 />, danger: true, run: () => s.act("discard", { cooking: c.id }) }]} />; }}</For></section></Show>
    <Show when={pots().length} fallback={<Show when={!s.data.cooking.length}><section class="pn-sec fr-none"><HitBar n={4} left={0} /><b>Nothing cooked</b>
        <div class="kt-two"><button onClick={() => open({ name: "cook" })}>Cook something</button><button onClick={() => send({ type: "VIEW", view: "recipes" })}>From a recipe</button></div></section></Show>}>
      <section class="pn-sec"><Figure n={String(Math.round(count.n()))} of={s.data.portions ? s.data.portions === 1 ? "portion" : "portions" : pots().length === 1 ? "pot" : "pots"}><span class="kt-side mono"><b>{E(count.kcal())}</b>{unit()}</span></Figure></section>
      <section class="pn-sec fr-list"><For each={pots()}>{(it) => <div ref={newPot}><PotRow it={it} menu={() => potMenu(it)} onOpen={() => open({ name: "eatCook", cookId: it.id })} onEat={() => s.act("eat", { pot: it.id })} /></div>}</For>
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
      <For each={s.data.recipes}>{(r) => <DropMenu label={`${r.name} actions`} align="right" block items={() => [{ label: r.cooking ? "Keep cooking" : "Cook it", icon: <CookingPot />, run: () => open({ name: "cook", recipeId: r.id }) }, { label: `Add to ${s.data.addsTo}`, icon: <Utensils />, run: () => s.act("addToMeal", { recipe: r.id }) }, { label: "Duplicate", icon: <Copy />, run: () => s.act("duplicate", { recipe: r.id }) }, { label: "Delete recipe", icon: <Trash2 />, danger: true, run: () => s.act("delete", { recipe: r.id }) }]}
        trigger={(menu) => <Card name={r.name} stocked={r.cooking || r.inFridge > 0} sub={r.cooking ? "Cooking" : r.inFridge ? `${r.inFridge} in the fridge` : r.makes} m={r.serving} on={holdable(menu, () => open({ name: "recipe", recipeId: r.id }))} />} />}</For>
      <Show when={!s.data.search}><For each={s.data.starters}>{(x) => <Card name={x.name} sub={`Serves ${x.serves}`} m={x.serving} on={{ onClick: () => s.act("start", { from: x.name }) }} />}</For></Show></div>
      <Show when={s.data.search && !s.data.recipes.length}><button class="pn-row pn-quiet" onClick={() => open({ name: "recipe" })}><span class="pn-lead"><Plus />New recipe</span></button></Show></section>
  </>;
}
