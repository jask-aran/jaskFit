import * as core from "../core/food";
import { screen } from "../ui/screen";
import { numberField } from "../ui/NumberKeys";
import { For, Show } from "solid-js";
import { Plus, ScanBarcode } from "lucide-solid";
import { fmt, round2 } from "../domain/amount";
import { open } from "../app/nav";
import { Full, Seg } from "../ui/kit";
import { Btn, DropMenu, MoreButton, Ring, Stepper } from "../ui/food";
import { AddRow, Makeup, PaneName, PaneRow } from "../ui/kitchen";
import IngredientList from "./IngredientList";
import { type Starter } from "../domain/starters";
export default function Recipe(p: { recipeId?: string; start?: Starter }) {
  const s = screen(core.recipe({ name: "recipe", ...p })), d = () => s.data, existing = () => d().id !== null, some = () => d().ingredients.length > 0, addIng = (scan = false) => s.act("addIngredient", { scan });
  return <Full title={existing() ? "Recipe" : "New recipe"} sub={d().about ?? undefined} onBack={() => s.act("leave")} close={!existing()} pane class="wo kt"
    action={<Show when={existing()}><DropMenu label="Recipe actions" items={() => [{ label: "Delete recipe", danger: true, run: () => s.act("delete") }]} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></Show>}
    foot={<div class="wo-foot"><Show when={some()} fallback={<><Btn small onClick={() => addIng(true)}><ScanBarcode size={18} />Scan</Btn><Btn onClick={() => addIng()}>Add ingredient</Btn></>}>
      <Show when={existing() && !d().changed} fallback={<><Btn small onClick={() => s.act("save", {})} disabled={!d().valid}>Save</Btn><Btn onClick={() => s.act("save", { thenCook: true })} disabled={!d().valid}>Save and cook</Btn></>}><Btn small onClick={() => s.act("addToMeal")}>Add to {d().into}</Btn><Btn onClick={() => s.act("cook")}>Cook it</Btn></Show></Show></div>}>
    <section class="pn-sec"><PaneName label="Recipe name" value={d().name} placeholder={d().suggested ?? undefined} onInput={(text) => s.act("name", { text })} />
      <Show when={some()}><Makeup kcal={d().shown.kcal} m={d().shown}><Seg label="Per" value={d().per} onChange={(what) => s.act("per", { what })} options={[{ v: "serving", label: "serving" }, { v: "100g", label: "100 g" }]} /></Makeup>
        <div class="pn-tiles rc-makes"><div class="pn-tile"><span class="lbl">Serves</span><Stepper label="servings" value={d().serves ?? 1} onChange={(n) => s.act("serves", { n })} /></div>
          <label class="pn-tile"><span class="lbl">Cooked weight</span><span class="rc-g"><input {...numberField()} aria-label="Cooked weight" placeholder={fmt(d().rawG)} value={d().makesG} onInput={(e) => s.act("makes", { g: e.currentTarget.value })} /><small class="mono">g</small></span></label></div></Show></section>
    <section class="pn-sec"><Show when={some()}><span class="lbl">Ingredients · {d().ingredients.length}</span><IngredientList of={d().ingredients} onOpen={(id) => s.act("openIngredient", { id })} onStep={(id, by) => s.act("stepIngredient", { id, by })} onRemove={(id) => s.act("removeIngredient", { id })} /><AddRow onClick={() => addIng()}>Add ingredient</AddRow></Show>
      <Show when={d().offers.length}><div class="kn-staples"><For each={d().offers}>{(f) => <button aria-label={`Put in ${f.name}`} onClick={() => s.act("addOffered", { food: f.id })}><Ring m={f} /><span>{f.name}</span><Plus aria-hidden="true" /></button>}</For></div></Show></section>
    {/* Each cook of it is its own pot, with its own figures. */}
    <Show when={d().cooks.length}><section class="pn-sec"><span class="lbl">Cooks · {d().cooks.length}</span>
      <For each={d().cooks.slice(0, 5)}>{(c) => <PaneRow name={new Date(c.at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} sub={c.leftG > 0 ? `${round2(c.left)} of ${c.of} in the fridge` : "finished"} kcal={c.portion.kcal} m={c.portion}
          onClick={() => open(c.leftG > 0 ? { name: "eatCook", cookId: c.id } : { name: "cook", cookId: c.id })} />}</For></section></Show>
  </Full>;
}
