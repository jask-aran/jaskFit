import * as core from "../core/food";
import { screen } from "../ui/screen";
import { numberField } from "../ui/NumberKeys";
import { For, Show } from "solid-js";
import { BookOpen, ChevronsDown, ChevronsUp, CookingPot, Copy, Plus, Trash2, X, ScanBarcode } from "lucide-solid";
import { fmt, round2 } from "../domain/amount";
import { open } from "../app/nav";
import { Full, Seg } from "../ui/kit";
import { Btn, DropMenu, MoreButton, Stepper, type MenuItem } from "../ui/food";
import { AddRow, Makeup, PaneRow } from "../ui/kitchen";
import IngredientList from "./IngredientList";
import { type Starter } from "../domain/starters";
// A recipe: its name in the header, what a serving comes to, then what goes in it. While it's being made the one big
// button adds an ingredient; a saved one being changed saves; one saved as it stands cooks.
export default function Recipe(p: { recipeId?: string; start?: Starter }) {
  const s = screen(core.recipe({ name: "recipe", ...p })), d = () => s.data, existing = () => d().id !== null, some = () => d().ingredients.length > 0, settled = () => existing() && !d().changed, addIng = (scan = false) => s.act("addIngredient", { scan });
  const menu = (): MenuItem[] => [...(some() && !settled() && !d().cooking ? [{ label: "Save and cook", icon: <CookingPot />, run: () => s.act("save", { thenCook: true }) }] : []), ...(some() ? [...(d().canHalve ? [{ label: "Halve it", icon: <ChevronsDown />, run: () => s.act("scale", { by: "half" }) }] : []), { label: "Double it", icon: <ChevronsUp />, run: () => s.act("scale", { by: "double" }) }] : []),
    ...(existing() ? [{ label: "Duplicate", icon: <Copy />, run: () => s.act("duplicate") }, { label: "Delete recipe", icon: <Trash2 />, danger: true, run: () => s.act("delete") }] : [])];
  return <Full title={existing() ? "Recipe" : "New recipe"} name={{ label: "Recipe name", value: d().name, icon: <BookOpen aria-hidden="true" />, onInput: (text) => s.act("name", { text }) }} sub={d().about ?? undefined} onBack={() => s.act("leave")} close={!existing()} pane class="wo kt"
    action={<Show when={menu().length}><DropMenu label="Recipe actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></Show>}
    foot={<div class="wo-foot"><Show when={settled()} fallback={<Show when={existing() && some()} fallback={<>
        <Show when={some()} fallback={<Btn small onClick={() => addIng(true)}><ScanBarcode size={18} />Scan</Btn>}><Btn small onClick={() => s.act("save", {})} disabled={!d().valid}>Save</Btn></Show>
        <Btn onClick={() => addIng()}><Plus size={18} />Add ingredient</Btn></>}><Btn small onClick={() => addIng()}><Plus size={18} />Add ingredient</Btn><Btn onClick={() => s.act("save", {})} disabled={!d().valid}>Save</Btn></Show>}>
      <Btn small onClick={() => s.act("addToMeal")}>Add to {d().into}</Btn><Btn onClick={() => s.act("cook")}>{d().cooking ? "Keep cooking" : "Cook it"}</Btn></Show></div>}>
    <Show when={some()}>
      <section class="pn-sec"><Makeup kcal={d().shown.kcal} m={d().shown}><div class="rc-per"><Show when={d().weighed} fallback={<span class="mono">a serving</span>}><Seg label="Per" value={d().per} onChange={(what) => s.act("per", { what })} options={[{ v: "serving", label: "serving" }, { v: "100g", label: "100 g" }]} /></Show>
        <span class="rc-serves"><span>Serves</span><Stepper label="servings" value={d().serves ?? 1} onChange={(n) => s.act("serves", { n })} /></span></div></Makeup></section>
      <section class="pn-sec"><div class="rc-head"><span class="lbl">Ingredients · {d().ingredients.length}</span>
          <label><span class="lbl">Cooked weight</span><input {...numberField()} aria-label="Cooked weight" placeholder={fmt(d().rawG)} value={d().makesG} onInput={(e) => s.act("makes", { g: e.currentTarget.value })} /><small class="mono">g</small></label></div>
        <IngredientList of={d().ingredients} onOpen={(id) => s.act("openIngredient", { id })} onSwap={(id) => s.act("swapIngredient", { id })} onRemove={(id) => s.act("removeIngredient", { id })} />
        <Show when={settled()}><AddRow onClick={() => addIng()}>Add ingredient</AddRow></Show></section></Show>
    {/* Each cook of it is its own pot, with its own figures. */}
    <Show when={d().cooks.length}><section class="pn-sec"><span class="lbl">Cooks · {d().cooks.length}</span>
      <For each={d().cooks.slice(0, 5)}>{(c) => <PaneRow name={new Date(c.at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} sub={c.leftG > 0 ? `${round2(c.left)} of ${c.of} in the fridge` : "finished"} kcal={c.portion.kcal} m={c.portion}
          onClick={() => open(c.leftG > 0 ? { name: "eatCook", cookId: c.id } : { name: "cook", cookId: c.id })} />}</For></section></Show>
  </Full>;
}
