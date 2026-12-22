import { For, Show, createMemo, createSignal } from "solid-js";
import { haptic } from "@/components/ui/haptics";
import { ChevronRight } from "lucide-solid";
import { state, addToMeal, deleteEvents, putEvent, reconcileCook } from "../store/store";
import { macrosOf } from "../domain/entry";
import { amountText, currentUnit, fmt, portionG, potEntry, potServes, round2, setUnit, stepOf, typeKey, unitChoices, unitLabel } from "../domain/amount";
import { BANDS, bandOf, cookPer100, cookRemaining, dateKey, daysBetween, grams, ofGrams } from "../domain/calc";
import type { Cook, Discard, Entry, Unit } from "../domain/types";
import type { Target } from "../machines/app";
import { E, back, close, logTime, open, today, unit } from "../ctx";
import { Full, toast } from "../ui/kit";
import { Btn, Chip, DropMenu, MoreButton, holdable, type MenuItem } from "../ui/food";
import { KeySheet } from "../ui/KeySheet";
import { HitBar, Makeup, PaneRow } from "../ui/kitchen";
import { createSheetSubmission } from "./submit";
import { useEditors } from "./editors";
import { mealAtTime, takeBack } from "./mealDraft";

// A pot in the fridge: one cook of something. Choose how much of it, on its bar, with − and +, or typed; then eat that
// or throw it out. Under it, how this cook came out against its recipe, and where the rest went.
export function EatCook(p: { cookId: string; target?: Target }) {
  const { busy, submit } = createSheetSubmission();
  const { meal: { addItems, mealAt } } = useEditors();
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const cook = () => state.events.find((e): e is Cook => e.kind === "cook" && e.id === p.cookId);
  const left = () => cook() ? cookRemaining(cook()!, state.events) : 0;
  const n = () => cook() ? potServes(cook()!, state.recipes) : undefined, one = () => cook() ? portionG(cook()!, state.recipes) ?? cook()!.cookedG : 1;
  const age = () => cook() ? daysBetween(dateKey(cook()!.at), today()) : 0;
  const recipe = () => state.recipes.find(r => r.id === cook()?.recipeId);

  // How much: a portion to start with, or what's usual of it.
  const [e, setE] = createSignal<Entry | undefined>(cook() && left() > 0 ? potEntry(cook()!, lib()) : undefined);
  const units = createMemo(() => e() ? unitChoices(e()!, lib()) : []), u = () => currentUnit(e()!, units()), count = () => round2(e()!.amt / u().amt);
  const [txt, setTxt] = createSignal<string>(), [pad, setPad] = createSignal(false);
  const take = (g: number) => { setTxt(undefined); setE({ ...e()!, amt: grams(Math.max(0, Math.min(left(), g))) }); };
  const step = (dir: 1 | -1) => { haptic("select"); const s = stepOf(e()!, u(), units()), c = e()!.amt / u().amt; take(Math.max(s, (dir > 0 ? Math.floor(c / s + 1e-9) + 1 : Math.ceil(c / s - 1e-9) - 1) * s) * u().amt); };
  const key = (k: string) => { haptic("select"); const v = typeKey(txt() ?? "", k); setTxt(v); setE({ ...e()!, amt: grams(Number(v || 0) * u().amt) }); };
  // Changing the unit keeps the amount, except All, which is the amount.
  const pick = (x: Unit) => { haptic("select"); setTxt(undefined); if (x.label === "all of it") return setE({ ...e()!, amt: left(), unit: undefined, unitAmt: undefined }); setE(setUnit(e()!, x)); };
  // The bar moves by half portions, or by tens of grams in a pot with none.
  const drag = (portions: number) => { const s = n() ? 0.5 : 10 / one(), v = Math.max(s, Math.round(portions / s) * s); if (round2(v * one()) !== round2(e()!.amt)) haptic("select"); take(v * one()); };
  const all = () => e()!.amt >= left() - 1e-6, valid = () => !busy() && !!e() && e()!.amt > 0 && e()!.amt <= left() + 1e-6;
  const m = () => macrosOf(e()!), stays = () => Math.max(0, left() - e()!.amt);
  const amountOf = (g: number) => n() ? `${round2(g / one())} of ${n()}` : `${fmt(g)} g`;

  const [band, setBand] = createSignal(p.target === "meal" ? mealAt().band : mealAtTime(logTime()).band);
  const eat = () => { const c = cook(), x = e(); if (!c || !x || !valid()) return;
    const to = p.target === "meal" && band() === mealAt().band ? undefined : { ...mealAtTime(logTime()), band: band() };
    return submit(() => to ? addToMeal(to, [x]) : addItems([x]), (meal) => { if (p.target === "meal") back(); else close(); toast(`${amountText(x, lib())} ${c.name} added to ${band()}`, () => takeBack(meal.id, [x])); }); };
  const bin = () => { const c = cook(), x = e(), had = left(); if (!c || !x || !valid()) return; const g = Math.min(had, x.amt);
    return submit(() => reconcileCook(c, had, grams(had - g), { kind: "threw" }), (made) => { close(); toast(`Threw out ${fmt(g)} g of ${c.name}`, () => deleteEvents(made)); }); };
  const menu = (): MenuItem[] => [{ label: "Weigh what's left", run: () => open({ name: "reconcile", cookId: p.cookId }) }, { label: "Edit this cook", run: () => open({ name: "cook", cookId: p.cookId }) },
    ...(recipe() ? [{ label: "Open the recipe", run: () => open({ name: "recipe", recipeId: recipe()!.id }) }] : [])];

  // Where the rest of it went: eaten, a meal at a time, or thrown out.
  const gone = createMemo(() => state.events.flatMap((ev): { at: number; meal?: string; item?: Entry; bin?: Discard }[] => ev.kind === "meal" ? ev.items.filter(i => i.src.kind === "cook" && i.src.id === p.cookId).map(item => ({ at: ev.at, meal: ev.id, item }))
    : ev.kind === "discard" && ev.cookId === p.cookId ? [{ at: ev.at, bin: ev }] : []).sort((a, b) => b.at - a.at));
  const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
  // This cook against its recipe, a portion of each.
  const portion = () => ofGrams(cookPer100(cook()!), one()).kcal;
  const planned = () => { const r = recipe(); return r && r.serves ? r.ingredients.reduce((t, i) => t + macrosOf(i).kcal, 0) / r.serves : undefined; };

  return <Full title={cook()?.name ?? "Pot"} sub={cook() && (age() === 0 ? "Cooked today" : age() < 7 ? `Cooked ${new Date(cook()!.at).toLocaleDateString("en-AU", { weekday: "short" })} · ${age()} day${age() === 1 ? "" : "s"}` : `${age()} days`)} onBack={back} pane class="wo kt pt"
    action={<><MealPick /><DropMenu label="Pot actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></>}
    keys={<KeySheet open={pad()} label="Amount keys" onKey={key} onClose={() => { setPad(false); setTxt(undefined); }} />}
    foot={<Show when={e() && left() > 0}><div class="wo-foot"><Btn small onClick={bin} disabled={!valid()}>Throw out</Btn><Btn onClick={eat} disabled={!valid()}>{`Eat ${all() ? "all" : amountText(e()!, lib())}`}</Btn></div></Show>}><Show when={cook()}>
    <section class="pn-sec"><div class="pt-left"><b>{amountOf(left())}</b><span class="mono">{fmt(left())} g left</span></div>
      <HitBar n={n() ?? 1} left={left() / one()} take={e() && left() > 0 ? Math.min(left(), e()!.amt) / one() : undefined} onTake={e() && left() > 0 ? drag : undefined} />
      <Show when={e() && left() > 0}><div class="pt-amt"><button class="amt-pm" aria-label="Less of it" onClick={() => step(-1)}>−</button>
        <button class="pt-n" aria-label={`Amount: ${amountText(e()!, lib())}`} data-lit={pad() ? "" : undefined} onClick={() => { haptic("select"); setTxt(undefined); setPad(true); }}><b>{txt() ?? count()}</b><span>{stays() > 0.5 ? `${amountOf(stays())} stays` : "none stays"}</span></button>
        <button class="amt-pm" aria-label="More of it" onClick={() => step(1)}>+</button></div>
        <div class="amt-units" role="radiogroup" aria-label="Unit"><For each={units()}>{(x) => <button role="radio" aria-checked={x.label === u().label} aria-label={`Unit: ${unitLabel(x)}`} onClick={() => pick(x)}>{unitLabel(x)}<Show when={x.amt !== 1}><span class="mono">{fmt(x.amt)} g</span></Show></button>}</For></div></Show></section>
    <Show when={e() && left() > 0}><section class="pn-sec"><Makeup kcal={m().kcal} m={m()} /></section></Show>
    <section class="pn-sec"><span class="lbl">This cook</span>
      <button class="pn-row" onClick={() => open({ name: "cook", cookId: p.cookId })}><span class="pn-two"><b>{cook()!.ingredients.length} ingredient{cook()!.ingredients.length === 1 ? "" : "s"}</b><span class="mono">{fmt(cook()!.cookedG)} g cooked · {E(portion())} {unit()}{n() ? " a portion" : ""}</span></span><ChevronRight /></button>
      <Show when={recipe()}>{(r) => <button class="pn-row" onClick={() => open({ name: "recipe", recipeId: r().id })}><span class="pn-two"><b>{r().name} recipe</b><span class="mono">{planned() !== undefined ? Math.round(portion() - planned()!) === 0 ? "same as the recipe" : `${E(planned()!)} ${unit()} · this cook ${portion() > planned()! ? "+" : "−"}${E(Math.abs(portion() - planned()!))}` : ""}</span></span><ChevronRight /></button>}</Show></section>
    <Show when={gone().length}><section class="pn-sec"><span class="lbl">Gone · {fmt(cook()!.cookedG - left())} g</span>
      <For each={gone()}>{(h) => h.item ? <PaneRow name={`${day(h.at)}, ${bandOf(h.at).name}`} sub={amountText(h.item, lib())} kcal={macrosOf(h.item).kcal} m={macrosOf(h.item)} onClick={() => open({ name: "meal", mealId: h.meal! })} />
        : <DropMenu label="Thrown out" align="right" block items={() => [{ label: "Put it back", run: () => { const d = h.bin!; void deleteEvents([d]).then(() => toast("Back in the fridge", () => putEvent(d, "absent"))); } }]}
            trigger={(show) => <div class="pn-row" {...holdable(show, show)} role="button" tabindex={0}><span class="pn-two"><b>{day(h.at)}</b><span class="mono">thrown out</span></span><span class="mono">{fmt(h.bin!.g)} g</span></div>} />}</For></section></Show>
  </Show></Full>;

  // The meal it goes into.
  function MealPick() { return <Show when={left() > 0}><DropMenu label="Meal" items={() => BANDS.map(b => ({ label: b.name, on: b.name === band(), run: () => setBand(b.name) }))} trigger={(o) => <Chip menu onClick={o} label={`Meal: ${band()}`}>{band()}</Chip>} /></Show>; }
}
