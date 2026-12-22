import { For, Show, createMemo, onMount, type JSX } from "solid-js";
import { ChevronRight } from "lucide-solid";
import { state, putEvent, deleteEvent, saveCook } from "../store/store";
import { cookRemaining, grams } from "../domain/calc";
import { sumOf, macrosOf, cloneEntry } from "../domain/entry";
import { amountText, fmt } from "../domain/amount";
import { sameJson } from "../domain/parse";
import { back, close, open, E, unit, logTime } from "../ctx";
import { createSheetSubmission } from "./submit";
import { Full, toast, Switch } from "../ui/kit";
import { Btn, DropMenu, MoreButton, Stepper } from "../ui/food";
import { AddRow, Discs, Figure, PaneName, PaneRow, Parts } from "../ui/kitchen";
import { useEditors } from "./editors";
import { mealAtTime, takeBack } from "./mealDraft";
import { canFinishCook, createCookFlow, createCookPlan } from "../machines/cook";
import type { Cook as CookT } from "../domain/types";

const fmtDay = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });

// A cook (canvas 4, C1–C5, D3, 5): a real pot. Ingredients go in as you cook them, raw, with a running total. Done
// cooking asks for the pot's weight (food only), then how many portions you eat now; the rest goes to the fridge.
// A first cook keeps itself as a recipe; a cook from a recipe can update it.
export default function Cook(p: { cookId?: string; recipeId?: string; forMeal?: boolean }) {
  const { kitchen: { draft, setDraft, resetDraft }, meal: { captureMeal, mealAt } } = useEditors();
  const { busy, submit } = createSheetSubmission();
  const existing = state.events.find((e): e is CookT => e.kind === "cook" && e.id === p.cookId);
  const opened = state.recipes.find(r => r.id === (existing?.recipeId ?? p.recipeId));
  onMount(() => {
    if (existing) resetDraft({ kind: "cook", cook: existing });
    else if (opened) resetDraft({ kind: "recipe", recipe: opened });
    else resetDraft({ kind: "blank", serves: 4 });
  });
  const tot = createMemo(() => sumOf(draft.ingredients));
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const eaten = () => existing ? existing.cookedG - cookRemaining(existing, state.events) : 0;
  // A cook from a recipe that came out different can update the recipe.
  const changed = () => { const r = opened; return !!r && !sameJson(r.ingredients.map(i => ({ ...i, id: "" })), draft.ingredients.map(i => ({ ...cloneEntry(i), id: "" }))); };
  const eatMeal = () => p.forMeal ? mealAt() : mealAtTime(logTime());
  const plan = createCookPlan();

  const flow = createCookFlow(draft, {
    busy, taken: eaten, forMeal: p.forMeal, setWeight: g => setDraft("cookedG", g),
  });
  const { step, pad, raw, key, serves, goWeigh, previous, portion, eatN, setEatN } = flow;
  const weighNext = (skip: boolean) => {
    if (flow.weighNext(skip) === "save") return saveExisting();
  };
  function finish() {
    const input = flow.finish();
    if (!input) return;
    const target = p.forMeal ? captureMeal() : undefined;
    const command = plan(input, opened, target?.at ?? eatMeal());
    const { cook } = command, portions = eatN();
    return submit(() => saveCook(command, { recipe: opened }), result => {
      if (result) target?.committed(result.meal);
      if (p.forMeal) back(); else close();
      const rest = grams(cook.cookedG - (result?.item.amt ?? 0));
      toast(result ? `${cook.name}: ${portions} eaten, ${fmt(rest)} g to the fridge` : `${cook.name} → fridge`,
        result ? () => takeBack(result.meal.id, [result.item]) : undefined);
      resetDraft();
    });
  }
  function saveExisting() {
    const c = existing;
    if (!c || busy() || !canFinishCook(draft, eaten())) return;
    const command = plan({ ...draft, saveRecipe: false }, opened);
    return submit(() => saveCook(command, { cook: c }), () => { close(); toast("Cook updated"); });
  }
  const del = () => {
    const c = existing;
    if (c) return submit(() => deleteEvent(c), () => { close(); toast(`Deleted ${c.name}`, () => putEvent(c, "absent")); });
  };
  const closeAll = () => { if (!existing) resetDraft(); back(); };
  const addIng = () => { if (!busy()) open({ name: "add", target: "cook" }); };

  const title = () => step() === "weigh" ? "Weigh the food" : step() === "portions" ? draft.name || "Cooked" : existing ? "Cook" : "Cooking";
  const sub = () => step() === "weigh" ? `${fmt(raw())} g raw` : step() === "portions" ? `Cooked · ${fmtDay(draft.at)}` : fmtDay(existing?.at ?? draft.at);
  return <Full title={title()} sub={sub()} label={existing ? "Cook" : "Cooking"} onBack={step() === "cook" ? closeAll : previous} close={step() === "cook" && !existing} pane class={`wo kt ${step() === "weigh" ? "kt-weigh" : ""}`}
    action={<Show when={existing && step() === "cook"}><DropMenu label="Cook actions" items={() => [{ label: "Delete cook", danger: true, run: del }]} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></Show>}
    foot={<div class="wo-foot"><Step step={step()}
      cook={<Show when={existing} fallback={<Btn onClick={goWeigh} disabled={!flow.canWeigh()}>Done cooking</Btn>}><Btn onClick={saveExisting} disabled={busy() || !canFinishCook(draft, eaten())}>Save</Btn></Show>}
      weigh={<><Btn small onClick={() => weighNext(true)} disabled={!flow.canAdvance(true)}>Skip</Btn><Btn onClick={() => weighNext(false)} disabled={!flow.canAdvance(false)}>{existing ? "Save" : "Next"}</Btn></>}
      portions={<Btn onClick={finish} disabled={busy()}>{eatN() ? (serves() - eatN() ? `Eat ${eatN()}, fridge ${serves() - eatN()}` : `Eat all ${eatN()}`) : "All to the fridge"}</Btn>} /></div>}>
    <Step step={step()} cook={<>
      <section class="pn-sec"><PaneName label="Cook name" value={draft.name} onInput={(v) => setDraft("name", v)} />
        <Figure n={E(tot().kcal)}><Show when={draft.ingredients.length}><span class="kt-side mono"><b>{E(tot().kcal / serves())}</b>a portion</span></Show></Figure>
        <Discs m={tot()} /></section>
      <section class="pn-sec"><span class="lbl">{opened && changed() ? "Ingredients · as you made it" : `Ingredients · ${draft.ingredients.length}`}</span>
        <For each={draft.ingredients}>{(e) => <PaneRow name={e.name} sub={amountText(e, lib())} kcal={macrosOf(e).kcal} m={macrosOf(e)} label={`${e.name}, ${amountText(e, lib())}`}
          onClick={() => open({ name: "amount", entry: e, target: "cook", editing: true })} />}</For>
        <AddRow onClick={addIng}>Add ingredient</AddRow></section>
      <section class="pn-sec"><span class="lbl">Makes</span>
        <div class="fline"><span>Serves</span><Stepper label="servings" value={serves()} onChange={(n) => setDraft("serves", Math.max(1, n))} /></div>
        <button class="pn-row" onClick={goWeigh} disabled={!flow.canWeigh()}><span>Cooked weight</span><span class="pn-lead pn-quiet">{draft.cookedG ? `${fmt(draft.cookedG)} g` : "Weigh"}<ChevronRight /></span></button>
        <Show when={opened && changed() && !existing}><label class="fline"><span>Update the recipe too</span><Switch label="Update the recipe too" checked={draft.saveRecipe} onChange={(v) => setDraft("saveRecipe", v)} /></label></Show>
        <Show when={existing && eaten() > 0}><div class="fline"><span>Already gone</span><span class="quiet">{fmt(eaten())} g</span></div></Show></section>
    </>} weigh={<>
      <div class="weigh-n"><div><b style={{ color: pad() ? undefined : "var(--faint)" }}>{pad() ? Number(pad()).toLocaleString("en-AU", { maximumFractionDigits: 1 }) + (pad().endsWith(".") ? "." : "") : fmt(draft.cookedG ?? 0)}</b><span>g</span></div></div>
      <div class="keypad" role="group" aria-label="Cooked weight">
        <For each={["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"]}>{(k) => <button aria-label={k === "⌫" ? "Delete digit" : k === "." ? "Point" : k} onClick={() => key(k)}>{k === "." ? "·" : k}</button>}</For>
      </div>
    </>} portions={<>
      <section class="pn-sec"><Figure n={E(tot().kcal)}><span class="kt-side mono"><b>{fmt(draft.cookedG ?? 0)} g</b>{serves()} × {fmt(portion())} g</span></Figure><Discs m={tot()} /></section>
      <section class="pn-sec"><span class="lbl">Portions · {serves()}</span>
        <Parts n={serves()} on={(i) => i >= eatN()} />
        <div class="kt-split">
          <div class="pn-tile"><span class="lbl">{eatMeal().band}</span><Stepper label="now" min={0} value={eatN()} onChange={setEatN} /><span class="mono">{fmt(eatN() * portion())} g</span></div>
          <div class="pn-tile"><span class="lbl">Fridge</span><b>{serves() - eatN()}</b><span class="mono">{fmt((serves() - eatN()) * portion())} g</span></div>
        </div></section>
      <Show when={!opened}><section class="pn-sec"><label class="fline"><span>Keep as a recipe</span><Switch label="Keep as a recipe" checked={draft.saveRecipe} onChange={(v) => setDraft("saveRecipe", v)} /></label></section></Show>
    </>} />
  </Full>;
}
// The step you're on.
function Step(p: { step: "cook" | "weigh" | "portions"; cook: JSX.Element; weigh: JSX.Element; portions: JSX.Element }) {
  return <><Show when={p.step === "cook"}>{p.cook}</Show><Show when={p.step === "weigh"}>{p.weigh}</Show><Show when={p.step === "portions"}>{p.portions}</Show></>;
}
