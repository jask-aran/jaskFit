import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import { ChevronRight } from "lucide-solid";
import { state, putEvent, deleteEvent, addToMeal, saveCook } from "../store/store";
import { cookRemaining, grams } from "../domain/calc";
import { sumOf, rawG, macrosOf, cloneEntry } from "../domain/entry";
import { amountText, fmt } from "../domain/amount";
import { sameJson } from "../domain/parse";
import { back, close, open, E, unit, logTime } from "../ctx";
import { createSheetSubmission } from "./submit";
import { toast, Switch } from "../ui/kit";
import { Bar, Big, Btn, DropMenu, FoodRow, Foot, Macros, MoreButton, Section, Stepper } from "../ui/food";
import { useEditors } from "./editors";
import { mealAtTime, takeBack } from "./mealDraft";
import { canFinishCook, createCookPlan } from "../machines/cook";
import type { Cook as CookT } from "../domain/types";

type Step = "cook" | "weigh" | "portions";
const fmtDay = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });

// A cook (canvas 4, C1–C5, D3, 5): a real pot. Ingredients go in as you cook them, raw, with a running total. Done
// cooking asks for the pot's weight (food only), then how many portions you eat now; the rest goes to the fridge.
// A first cook keeps itself as a recipe; a cook from a recipe can update it.
export default function Cook(p: { cookId?: string; recipeId?: string; forMeal?: boolean }) {
  const { kitchen: { draft, setDraft, resetDraft }, meal: { captureMeal, mealAt, addItems } } = useEditors();
  const { busy, submit } = createSheetSubmission();
  const existing = state.events.find((e): e is CookT => e.kind === "cook" && e.id === p.cookId);
  const recipe = () => state.recipes.find(r => r.id === (existing?.recipeId ?? p.recipeId));
  const opened = recipe();
  onMount(() => {
    if (existing) resetDraft({ kind: "cook", cook: existing });
    else if (opened) resetDraft({ kind: "recipe", recipe: opened });
    else resetDraft({ kind: "blank", serves: 4 });
  });
  const [step, setStep] = createSignal<Step>("cook");
  const [eatN, setEatN] = createSignal(p.forMeal ? 1 : 0);
  const [pad, setPad] = createSignal("");
  const tot = createMemo(() => sumOf(draft.ingredients));
  const raw = () => Math.round(rawG(draft.ingredients));
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
    const serves = () => draft.serves || 1;
  const portion = () => (draft.cookedG ?? 0) / serves();
  const eaten = () => existing ? existing.cookedG - cookRemaining(existing, state.events) : 0;
  // A cook from a recipe that came out different can update the recipe.
  const changed = () => { const r = opened; return !!r && !sameJson(r.ingredients.map(i => ({ ...i, id: "" })), draft.ingredients.map(i => ({ ...cloneEntry(i), id: "" }))); };
  const eatMeal = () => p.forMeal ? mealAt() : mealAtTime(logTime());
  const plan = createCookPlan();

  const goWeigh = () => { if (!draft.name.trim() || !draft.ingredients.length) return; setPad(""); setStep("weigh"); };
  const key = (k: string) => setPad(v => k === "⌫" ? v.slice(0, -1) : k === "." ? (v.includes(".") ? v : (v || "0") + ".") : (v + k).replace(/^0+(?=\d)/, "").slice(0, 6));
  const weighNext = (skip: boolean) => {
    const g = skip ? raw() : Number(pad()) || draft.cookedG || 0;
    if (!(g > 0)) return;
    setDraft("cookedG", g);
    if (existing) return saveExisting();
    setStep("portions");
  };
  function finish() {
    setDraft("eatNowG", eatN() ? grams(Math.min(draft.cookedG ?? 0, eatN() * portion())) : undefined);
    if (busy() || !canFinishCook(draft)) return;
    const { cook, template, item } = plan(draft, recipe(), true);
    const target = p.forMeal ? captureMeal() : undefined;
    const at = target?.at ?? eatMeal();
    return submit(async () => {
      await saveCook([cook], template, { recipe: recipe() });
      if (item) return target ? addItems([item], target) : addToMeal(at, [item]);
    }, (meal) => {
      if (p.forMeal) back(); else close();
      const rest = grams(cook.cookedG - (item?.amt ?? 0));
      toast(item && meal ? `${cook.name}: ${eatN()} eaten, ${fmt(rest)} g to the fridge` : `${cook.name} → fridge`, item && meal ? () => takeBack(meal.id, [item]) : undefined);
      resetDraft();
    });
  }
  function saveExisting() {
    const c = existing;
    if (!c || busy() || !canFinishCook({ ...draft, eatNowG: 0 }, eaten())) return;
    const { cook } = plan({ ...draft, eatNowG: undefined, saveRecipe: false }, recipe(), true);
    return submit(() => saveCook([cook], undefined, { cook: c }), () => { close(); toast("Cook updated"); });
  }
  const del = () => {
    const c = existing;
    if (c) return submit(() => deleteEvent(c), () => { close(); toast(`Deleted ${c.name}`, () => putEvent(c, "absent")); });
  };
  const closeAll = () => { if (!existing) resetDraft(); back(); };
  const addIng = () => { if (!busy()) open({ name: "add", target: "cook" }); };

  return <div class="full fcook" role="dialog" aria-label={existing ? "Cook" : "Cooking"}>
    <Show when={step() === "cook"}>
      <Bar onBack={closeAll} close={!existing} right={<Show when={existing}><DropMenu label="Cook actions" items={() => [{ label: "Delete cook", danger: true, run: del }]} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></Show>} />
      <div class="fscroll">
        <div class="fhead"><label><span class="lbl">{existing ? `Cooked · ${fmtDay(existing.at)}` : opened ? "Cooking the recipe" : `Cooking · ${fmtDay(draft.at)}`}</span>
          <input class="fname" placeholder="Name it" value={draft.name} onInput={(e) => setDraft("name", e.currentTarget.value)} aria-label="Cook name" /></label></div>
        <Big n={E(tot().kcal)} unit={`${unit()} in the pot`} />
        <Macros m={tot()} />
        <div class="fpad"><Section>{opened && changed() ? "Ingredients · as you made it" : `Ingredients · ${draft.ingredients.length}`}</Section></div>
        <div class="flist">
          <For each={draft.ingredients}>{(e) => <FoodRow name={e.name} amount={amountText(e, lib())} kcal={E(macrosOf(e).kcal)} m={macrosOf(e)} label={`${e.name}, ${amountText(e, lib())}`}
            onClick={() => open({ name: "amount", entry: e, target: "cook", editing: true })} />}</For>
        </div>
        <div class="fpad"><Section>Makes</Section></div>
        <button class="fline" style={{ width: "100%", "text-align": "left" }} onClick={goWeigh} disabled={!draft.name.trim() || !draft.ingredients.length}><span>Pot weight</span>
          <span class="quiet">{draft.cookedG ? `${fmt(draft.cookedG)} g` : "weigh when done"}<ChevronRight size={16} /></span></button>
        <div class="fline"><span>Serves</span><Stepper label="servings" value={serves()} sub={draft.ingredients.length ? `${E(tot().kcal / serves())} ${unit()}` : undefined} onChange={(n) => setDraft("serves", Math.max(1, n))} /></div>
        <Show when={opened && changed() && !existing}><label class="fline"><span>Update the recipe too</span><Switch label="Update the recipe too" checked={draft.saveRecipe} onChange={(v) => setDraft("saveRecipe", v)} /></label></Show>
        <Show when={existing && eaten() > 0}><div class="fline"><span class="muted" style={{ "font-size": "var(--text-row)" }}>{fmt(eaten())} g already eaten or thrown out</span></div></Show>
      </div>
      <Foot>
        <Show when={existing} fallback={<><Btn small onClick={goWeigh} disabled={!draft.name.trim() || !draft.ingredients.length}>Done cooking</Btn><Btn onClick={addIng}>Add ingredient</Btn></>}>
          <Btn small onClick={addIng}>Add ingredient</Btn><Btn onClick={saveExisting} disabled={busy() || !canFinishCook({ ...draft, eatNowG: 0 }, eaten())}>Save</Btn>
        </Show>
      </Foot>
    </Show>

    <Show when={step() === "weigh"}>
      <Bar onBack={() => setStep("cook")} />
      <div class="fhead"><div class="lbl">Done cooking</div><h1>Weigh the pot</h1></div>
      <div class="weigh-n"><div><b style={{ color: pad() ? undefined : "var(--faint)" }}>{pad() ? Number(pad()).toLocaleString("en-AU", { maximumFractionDigits: 1 }) + (pad().endsWith(".") ? "." : "") : fmt(draft.cookedG ?? 0)}</b><span>g</span></div><small>food only · minus the pot · {fmt(raw())} g went in</small></div>
      <div style={{ flex: 1 }} />
      <div class="keypad" role="group" aria-label="Pot weight">
        <For each={["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"]}>{(k) => <button aria-label={k === "⌫" ? "Delete digit" : k === "." ? "Point" : k} onClick={() => key(k)}>{k === "." ? "·" : k}</button>}</For>
      </div>
      <div class="ffoot" style={{ "margin-top": 0 }}><Btn small onClick={() => weighNext(true)}>Skip</Btn><Btn onClick={() => weighNext(false)} disabled={!(Number(pad()) > 0 || (draft.cookedG ?? 0) > 0)}>{existing ? "Save" : "Next"}</Btn></div>
    </Show>

    <Show when={step() === "portions"}>
      <Bar onBack={() => setStep("weigh")} />
      <div class="fhead"><div class="lbl">Cooked · {fmtDay(draft.at)}</div><h1>{draft.name}</h1></div>
      <Big n={fmt(draft.cookedG ?? 0)} unit="g pot" />
      <Macros m={tot()} lead={<span style={{ color: "var(--fg)" }}>{E(tot().kcal)} {unit()}</span>} />
      <div class="fbars" aria-hidden="true"><For each={Array.from({ length: Math.min(serves(), 12) })}>{(_, i) => <i data-on={i() < eatN() ? "" : undefined} />}</For></div>
      <div class="fsplit">
        <div><div class="lbl">Eat now · {eatMeal().band}</div><div style={{ "margin-top": "var(--space-md)" }}><Stepper label="now" min={0} value={eatN()} sub={`${fmt(eatN() * portion())} g`} onChange={(n) => setEatN(Math.min(serves(), Math.max(0, n)))} /></div></div>
        <div><div class="lbl">To the fridge</div><div class="fbig-s"><b>{serves() - eatN()}</b><small>{fmt((serves() - eatN()) * portion())} g</small></div></div>
      </div>
      <div style={{ "padding-top": "var(--space-2xl)" }}>
        <div class="fline"><span>Portions</span><span class="quiet">{serves()} × {fmt(portion())} g</span></div>
        <Show when={!opened}><label class="fline"><span>Keep as a recipe</span><Switch label="Keep as a recipe" checked={draft.saveRecipe} onChange={(v) => setDraft("saveRecipe", v)} /></label></Show>
      </div>
      <Foot><Btn onClick={finish} disabled={busy()}>{eatN() ? (serves() - eatN() ? `Eat ${eatN()}, fridge ${serves() - eatN()}` : `Eat all ${eatN()}`) : "All to the fridge"}</Btn></Foot>
    </Show>
  </div>;
}
