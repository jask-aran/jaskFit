import { Row } from "@/components/ui/row";
import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import { Trash2 } from "lucide-solid";
import { state, putEvent, deleteEvent, saveCook } from "../store/store";
import { cookRemaining, grams, ofGrams } from "../domain/calc";
import { cookPer100, sumOf, rawG } from "../domain/entry";
import { addItem } from "./mealDraft";
import { back, close, open, E, unit, toU } from "../ctx";
import { createSheetSubmission } from "./submit";
import { toast } from "../ui/kit";
import { Items, Figures, BHead, Commit } from "./Builder";
import { Switch } from "../ui/kit";
import { draft, setDraft, resetDraft } from "./draft";
import { canFinishCook, createCookPlan } from "../machines/cook";
import type { Cook as CookT } from "../domain/types";

// A cook: raw ingredients in, weigh the pot, done. It lands in the fridge; save it as a recipe and/or eat some now.
export default function Cook(p: { cookId?: string; recipeId?: string; forMeal?: boolean }) {
  const { busy, submit } = createSheetSubmission();
  const existing = state.events.find((e): e is CookT => e.kind === "cook" && e.id === p.cookId);
  const [recipe, setRecipe] = createSignal(state.recipes.find(r => r.id === (existing?.recipeId ?? p.recipeId)));
  onMount(() => {
    const c = existing, r = recipe();
    if (c) resetDraft({ kind: "cook", cook: c });
    else if (r) resetDraft({ kind: "recipe", recipe: r, eatNowG: p.forMeal ? r.yieldG : undefined });
    else resetDraft();
  });
  const raw = createMemo(() => rawG(draft.ingredients));
  const tot = createMemo(() => sumOf(draft.ingredients));
  const per = createMemo(() => cookPer100({ ingredients: draft.ingredients, cookedG: draft.cookedG ?? raw() }));
  const eaten = () => existing ? existing.cookedG - cookRemaining(existing, state.events) : 0;
  const plan = createCookPlan();
  const canFinish = () => !busy() && canFinishCook(draft, eaten());
  const finish = () => {
    if (!canFinish()) return;
    const editing = !!existing;
    const { cook, template, events, item } = plan(draft, recipe(), !!p.forMeal);
    return submit(() => saveCook(events, template, { cook: existing, recipe: recipe() }), () => {
      if (p.forMeal) {
        if (item) addItem(item);
        back();
        toast(!item ? `${cook.name} → fridge` : item.amt < cook.cookedG
          ? `Added ${item.amt} g, ${grams(cook.cookedG - item.amt)} g to the fridge` : `Added ${cook.name}`);
      } else {
        close();
        toast(editing ? "Cook updated" : item ? `Logged ${item.amt} g, rest to the fridge` : `${cook.name} → fridge`);
      }
      resetDraft();
    });
  };
  const del = () => {
    const c = existing;
    if (c) return submit(() => deleteEvent(c), () => { close(); toast(`Deleted ${c.name}`, () => putEvent(c, "absent")); });
  };
  const eatG = () => Math.min(draft.eatNowG ?? 0, draft.cookedG ?? 0);
  const restG = () => Math.max(0, grams((draft.cookedG ?? 0) - eaten() - eatG()));
  const close2 = () => { if (!existing) resetDraft(); back(); };
  const sub = () => [`fridge ${restG().toLocaleString()} g`, draft.saveRecipe && !existing ? (recipe() ? "recipe updated" : "recipe saved") : "", eatG() ? `${p.forMeal ? "meal" : "logged"} ${E(ofGrams(per(), eatG()).kcal)}` : ""].filter(Boolean).join(" · ");
  const verb = () => existing ? "Save cook" : !draft.name.trim() ? "Name it first" : !draft.ingredients.length ? "Add ingredients" : !draft.cookedG ? "Weigh the pot when it's done" : p.forMeal && eatG() ? `Add ${eatG()} g to the meal` : "Finish cook";
  return <div class="full bld" role="dialog" aria-label={existing ? "Cook" : "New cook"}>
    <BHead onBack={close2} label={<>{existing ? "Cook" : "New cook"}{recipe() ? " · from recipe" : ""}</>}
      title={<input placeholder="What are you cooking?" value={draft.name} onInput={(e) => setDraft("name", e.currentTarget.value)} aria-label="Cook name" />}
      action={<Show when={existing}><button aria-label="Delete cook" onClick={del}><Trash2 size={17} /></button></Show>} />
    <div class="bld-scroll">
      <Show when={!existing && !recipe() && !draft.ingredients.length && state.recipes.length}>
        <div class="lbl it-head"><span>Cook again</span></div>
        <div class="list" style={{ padding: "0 20px" }}><For each={state.recipes.slice(0, 4)}>{(r) => <Row element="button" onClick={() => { setRecipe(r); resetDraft({ kind: "recipe", recipe: r, eatNowG: draft.eatNowG }); }} label={r.name} detail={`${r.ingredients.length} ingredients${r.yieldG ? ` · makes ${r.yieldG.toLocaleString()} g` : ""}`} />}</For></div>
      </Show>
      <Items head="Ingredients · as weighed" items={draft.ingredients} add={() => open({ name: "add", target: "cook" })} addLabel="Add ingredient"
        onChange={(i, e) => setDraft("ingredients", i, e)} onRemove={(i) => setDraft("ingredients", (l) => l.filter((_, j) => j !== i))} />
      <Show when={draft.ingredients.length}><div class="pot">
        <div class="pot-top"><div><div class="lbl">Weigh the pot (cooked)</div><small>{Math.round(raw()).toLocaleString()} g went in raw</small></div>
          <label class="mono pot-g"><input inputmode="decimal" aria-label="Cooked weight" value={draft.cookedG ?? ""} placeholder={String(recipe()?.yieldG ?? (Math.round(raw()) || ""))} onInput={(e) => setDraft("cookedG", e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} />g</label></div>
        <Figures items={[{ v: E(tot().kcal).replace(/ .*/, ""), l: unit() }, { v: (toU(per().kcal) / 100).toFixed(2), l: `${unit()}/g` }, { v: (per().p / 100).toFixed(2), l: "P/g", c: "var(--p)" }, { v: `${Math.round(tot().p)}`, l: "P g", c: "var(--p)" }]} />
      </div></Show>
      <Show when={existing && eaten() > 0}><div class="note" style={{ margin: "12px 20px 0" }}>{Math.round(eaten())} g already eaten or thrown out. Changes apply to what's left.</div></Show>
    </div>
    <div class="bld-foot">
      <Show when={!existing}>
        <div class="lbl" style={{ "margin-bottom": "6px" }}>Finish cook · the rest goes to the fridge</div>
        <Row element="label" label={recipe() ? "Update recipe" : "Save as recipe"} detail={recipe() ? `updates "${recipe()!.name}"` : "cook it again in one tap"} end={<Switch label="Save as recipe" checked={draft.saveRecipe} onChange={(v) => setDraft("saveRecipe", v)} />} />
        <Row label={p.forMeal ? "Eat in this meal" : "Eat some now"} detail={p.forMeal ? "a dish in the meal" : "logs a meal, the rest stays"}
          end={<label class="mono it-amt"><input inputmode="decimal" aria-label="Eat now grams" value={draft.eatNowG ?? ""} placeholder="0" style={{ width: "5ch" }} onInput={(e) => setDraft("eatNowG", e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} />g</label>} />
      </Show>
      <Commit onClick={finish} disabled={!canFinish()} label={verb()} sub={canFinish() && !existing ? sub() : undefined} />
    </div>
  </div>;
}
