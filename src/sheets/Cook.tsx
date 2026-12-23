import * as core from "../core/food";
import { screen } from "../ui/screen";
import { Show, type JSX } from "solid-js";
import type { CookDraft } from "../machines/cook";
import { ChevronRight, ChevronsDown, ChevronsUp, CookingPot, Plus, Trash2 } from "lucide-solid";
import { fmt } from "../domain/amount";
import { E } from "../app/nav";
import { Full, Switch } from "../ui/kit";
import { Btn, DropMenu, MoreButton, Stepper, type MenuItem } from "../ui/food";
import { Keypad, Makeup, Parts } from "../ui/kitchen";
import IngredientList from "./IngredientList";

// A cook (canvas 4, C1–C5, D3, 5): a real pot. Ingredients go in as you cook them, raw, with a running total. Done
// cooking asks for the pot's weight (food only), then how many portions you eat now; the rest goes to the fridge.
// A first cook keeps itself as a recipe; a cook from a recipe can update it.
export default function Cook(p: { cookId?: string; recipeId?: string; forMeal?: boolean; stove?: string; start?: CookDraft }) {
  const s = screen(core.cook({ name: "cook", ...p })), d = () => s.data, step = () => d().step, existing = () => d().id !== null, serves = () => d().serves, rest = () => serves() - d().eating, changed = () => !!d().recipe?.changed, pad = () => d().weight;
  const weigh = () => s.act("weigh"), addIng = () => s.act("addIngredient"), some = () => d().ingredients.length > 0, saveRecipe = (on: boolean) => s.act("saveRecipe", { on });
  const menu = (): MenuItem[] => existing() ? [{ label: "Delete cook", icon: <Trash2 />, danger: true, run: () => s.act("delete") }]
    : [...(d().canHalve ? [{ label: "Halve it", icon: <ChevronsDown />, run: () => s.act("scale", { by: "half" }) }] : []), { label: "Double it", icon: <ChevronsUp />, run: () => s.act("scale", { by: "double" }) }, { label: "Discard cook", icon: <Trash2 />, danger: true, run: () => s.act("discard") }];
  return <Full title={d().title} name={step() === "cook" ? { label: "Cook name", value: d().name, icon: <CookingPot aria-hidden="true" />, onInput: (text) => s.act("name", { text }) } : undefined} sub={d().about} label={existing() ? "Cook" : "Cooking"} onBack={() => s.act(step() === "cook" ? "leave" : "back")} close={step() === "cook" && !existing()} pane class={`wo kt ${step() === "weigh" ? "kt-weigh" : ""}`}
    action={<Show when={step() === "cook" && (existing() || some())}><DropMenu label="Cook actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></Show>}
    foot={<div class="wo-foot"><Step step={step()}
      cook={<Show when={some()} fallback={<Btn onClick={addIng}><Plus size={18} />Add ingredient</Btn>}><Btn small onClick={addIng}><Plus size={18} />Add ingredient</Btn>
        <Show when={existing()} fallback={<Btn onClick={weigh} disabled={!d().canWeigh}>Done cooking</Btn>}><Btn onClick={() => s.act("save")} disabled={!d().canSave}>Save</Btn></Show></Show>}
      weigh={<><Btn small onClick={() => s.act("next", { skip: true })} disabled={!d().canSkip}>Skip</Btn><Btn onClick={() => s.act("next", {})} disabled={!d().canGoOn}>{existing() ? "Save" : "Next"}</Btn></>}
      portions={<Btn onClick={() => s.act("finish")} disabled={d().busy}>{d().eating ? (rest() ? `Eat ${d().eating}, fridge ${rest()}` : `Eat all ${d().eating}`) : "All to the fridge"}</Btn>} /></div>}>
    <Step step={step()} cook={<>
      <Show when={some()}>
        <section class="pn-sec"><Makeup kcal={d().total.kcal} m={d().total}><div class="rc-per"><span class="mono">{E(d().total.kcal / serves())} a portion</span>
          <span class="rc-serves"><span>Serves</span><Stepper label="servings" value={serves()} onChange={(n) => s.act("serves", { n })} /></span></div></Makeup></section>
        <section class="pn-sec"><div class="rc-head"><span class="lbl">Ingredients · {d().ingredients.length}</span>
            <button onClick={weigh} disabled={!d().canWeigh}><span class="lbl">Cooked weight</span>{d().cookedG ? `${fmt(d().cookedG!)} g` : "Weigh"}<ChevronRight aria-hidden="true" /></button></div>
          <IngredientList of={d().ingredients} onOpen={(id) => s.act("openIngredient", { id })} onSwap={(id) => s.act("swapIngredient", { id })} onRemove={(id) => s.act("removeIngredient", { id })} /></section>
        <Show when={changed() && !existing() || existing() && d().goneG > 0}><section class="pn-sec">
          <Show when={changed() && !existing()}><label class="fline"><span>Update the recipe too</span><Switch label="Update the recipe too" checked={d().savesRecipe} onChange={saveRecipe} /></label></Show>
          <Show when={existing() && d().goneG > 0}><div class="fline"><span>Already gone</span><span class="quiet">{fmt(d().goneG)} g</span></div></Show></section></Show></Show>
    </>} weigh={<>
      <div class="weigh-n"><div><b style={{ color: pad() ? undefined : "var(--faint)" }}>{pad() ? Number(pad()).toLocaleString("en-AU", { maximumFractionDigits: 1 }) + (pad().endsWith(".") ? "." : "") : fmt(d().cookedG ?? 0)}</b><span>g</span></div></div>
      <Keypad label="Cooked weight" onKey={(key) => s.act("weight", { key })} />
    </>} portions={<>
      <section class="pn-sec"><Makeup kcal={d().total.kcal} m={d().total}><span class="mono">{fmt(d().cookedG ?? 0)} g · {serves()} × {fmt(d().portionG)} g</span></Makeup></section>
      <section class="pn-sec"><span class="lbl">Portions · {serves()}</span>
        <Parts n={serves()} on={(i) => i >= d().eating} />
        <div class="kt-split">
          <div class="pn-tile"><span class="lbl">{d().into}</span><Stepper label="now" min={0} value={d().eating} onChange={(portions) => s.act("eating", { portions })} /><span class="mono">{fmt(d().eating * d().portionG)} g</span></div>
          <div class="pn-tile"><span class="lbl">Fridge</span><b>{rest()}</b><span class="mono">{fmt(rest() * d().portionG)} g</span></div>
        </div></section>
      <Show when={!d().recipe}><section class="pn-sec"><label class="fline"><span>Keep as a recipe</span><Switch label="Keep as a recipe" checked={d().savesRecipe} onChange={saveRecipe} /></label></section></Show>
    </>} />
  </Full>;
}
// The step you're on.
function Step(p: { step: "cook" | "weigh" | "portions"; cook: JSX.Element; weigh: JSX.Element; portions: JSX.Element }) {
  return <><Show when={p.step === "cook"}>{p.cook}</Show><Show when={p.step === "weigh"}>{p.weigh}</Show><Show when={p.step === "portions"}>{p.portions}</Show></>;
}
