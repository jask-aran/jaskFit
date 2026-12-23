import { recipeModel } from "../app/models/recipe";
import { state } from "../app/log";
import { numberField } from "../ui/NumberKeys";
import { For, Show } from "solid-js";
import { Plus, ScanBarcode } from "lucide-solid";
import { ofGrams } from "../domain/calc";
import { nameOf } from "../domain/recipeName";
import { rawG, cookPer100, macrosOf, fromFood } from "../domain/entry";
import { fmt, portionG, potServes, round2 } from "../domain/amount";
import { close, open, logTime } from "../app/nav";
import { Full, Seg } from "../ui/kit";
import { Btn, DropMenu, MoreButton, Ring, Stepper } from "../ui/food";
import { AddRow, Makeup, PaneName, PaneRow } from "../ui/kitchen";
import { mealAtTime } from "../app/mealEditor";
import IngredientList from "./IngredientList";
import { type Starter } from "../domain/starters";
export default function Recipe(p: { recipeId?: string; start?: Starter }) {
  const { draft, setDraft, existing, yieldText, changeYield, leave, per, setPer, shown, dirty, ok, save, cookIt, addTo, del, cooks, sub, addIng, offers, put, some } = recipeModel(p);
  return <Full title={existing() ? "Recipe" : "New recipe"} sub={sub()} onBack={leave} close={!existing()} pane class="wo kt"
    action={<Show when={existing()}><DropMenu label="Recipe actions" items={() => [{ label: "Delete recipe", danger: true, run: del }]} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></Show>}
    foot={<div class="wo-foot"><Show when={some()} fallback={<><Btn small onClick={() => addIng(true)}><ScanBarcode size={18} />Scan</Btn><Btn onClick={() => addIng()}>Add ingredient</Btn></>}>
      <Show when={existing() && !dirty()} fallback={<><Btn small onClick={() => save()} disabled={!ok()}>Save</Btn><Btn onClick={() => save("cook")} disabled={!ok()}>Save and cook</Btn></>}><Btn small onClick={addTo}>Add to {mealAtTime(logTime()).band}</Btn><Btn onClick={cookIt}>Cook it</Btn></Show></Show></div>}>
    <section class="pn-sec"><PaneName label="Recipe name" value={draft.name} placeholder={nameOf(draft.ingredients) || undefined} onInput={(v) => setDraft("name", v)} />
      <Show when={some()}><Makeup kcal={shown().kcal} m={shown()}><Seg label="Per" value={per()} onChange={setPer} options={[{ v: "serving", label: "serving" }, { v: "100g", label: "100 g" }]} /></Makeup>
        <div class="pn-tiles rc-makes"><div class="pn-tile"><span class="lbl">Serves</span><Stepper label="servings" value={draft.serves ?? 1} onChange={(n) => setDraft("serves", Math.max(1, n))} /></div>
          <label class="pn-tile"><span class="lbl">Cooked weight</span><span class="rc-g"><input {...numberField()} aria-label="Cooked weight" placeholder={fmt(rawG(draft.ingredients) || 0)} value={yieldText()} onInput={(e) => changeYield(e.currentTarget.value)} /><small class="mono">g</small></span></label></div></Show></section>
    <section class="pn-sec"><Show when={some()}><span class="lbl">Ingredients · {draft.ingredients.length}</span><IngredientList /><AddRow onClick={() => addIng()}>Add ingredient</AddRow></Show>
      <Show when={offers().length}><div class="kn-staples"><For each={offers()}>{(f) => <button aria-label={`Put in ${f.name}`} onClick={() => put(f)}><Ring m={macrosOf(fromFood(f))} /><span>{f.name}</span><Plus aria-hidden="true" /></button>}</For></div></Show></section>
    {/* Each cook of it is its own pot, with its own figures. */}
    <Show when={cooks().length}><section class="pn-sec"><span class="lbl">Cooks · {cooks().length}</span>
      <For each={cooks().slice(0, 5)}>{({ c, left }) => { const g = () => portionG(c, state.recipes) ?? c.cookedG, one = () => ofGrams(cookPer100(c), g());
        return <PaneRow name={new Date(c.at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} sub={left > 0 ? `${round2(left / g())} of ${potServes(c, state.recipes) ?? 1} in the fridge` : "finished"} kcal={one().kcal} m={one()}
          onClick={() => open(left > 0 ? { name: "eatCook", cookId: c.id } : { name: "cook", cookId: c.id })} />; }}</For></section></Show>
  </Full>;
}
