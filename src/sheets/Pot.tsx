import { eatCookModel } from "../app/models/pot";
import { haptic } from "../port";
import { For, Show } from "solid-js";
import { ChevronRight, Undo2 } from "lucide-solid";
import { macrosOf } from "../domain/entry";
import { amountText, fmt, takenText, unitLabel } from "../domain/amount";
import { BANDS, bandOf } from "../domain/calc";
import type { Target } from "../machines/app";
import { E, back, open, unit } from "../app/nav";
import { Full } from "../ui/kit";
import { Btn, Chip, DropMenu, MoreButton } from "../ui/food";
import { KeySheet } from "../ui/KeySheet";
import { HitBar, Makeup } from "../ui/kitchen";

// A pot in the fridge: one cook of something. Choose how much of it, on its bar, with − and +, or typed; then eat that
// or throw it out. Under it, how this cook came out against its recipe, and where the rest went.
export function EatCook(p: { cookId: string; target?: Target }) {
  const { lib, cook, left, n, one, age, recipe, e, units, u, count, txt, setTxt, pad, setPad, step, key, pick, drag, all, valid, m, stays, amountOf, band, setBand, eat, bin, menu, gone, putBack, portion, planned } = eatCookModel(p);
  const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });

  return <Full title={cook()?.name ?? "Pot"} sub={cook() && (age() === 0 ? "Cooked today" : age() < 7 ? `Cooked ${new Date(cook()!.at).toLocaleDateString("en-AU", { weekday: "short" })} · ${age()} day${age() === 1 ? "" : "s"}` : `${age()} days`)} onBack={back} pane class="wo kt pt"
    action={<><MealPick /><DropMenu label="Pot actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></>}
    keys={<KeySheet open={pad()} label="Amount keys" onKey={key} onClose={() => { setPad(false); setTxt(undefined); }} />}
    foot={<Show when={e() && left() > 0} fallback={<Show when={gone()[0]}>{(h) => <div class="wo-foot"><Btn onClick={() => putBack(h())}><Undo2 size={18} />Put back {h().item ? takenText(h().item!, lib()) : `${fmt(h().bin!.g)} g`}</Btn></div>}</Show>}><div class="wo-foot"><Btn small onClick={bin} disabled={!valid()}>Throw out</Btn><Btn onClick={eat} disabled={!valid()}>{`Eat ${all() ? "all" : amountText(e()!, lib())}`}</Btn></div></Show>}><Show when={cook()}>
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
      <For each={gone()}>{(h) => <div class="pn-row pt-gone"><button class="pn-two" disabled={!h.meal} onClick={() => open({ name: "meal", mealId: h.meal! })}><b>{h.item ? takenText(h.item, lib()) : `${fmt(h.bin!.g)} g thrown out`}</b><span class="mono">{day(h.at)}{h.item ? ` · ${bandOf(h.at).name} · ${E(macrosOf(h.item).kcal)} ${unit()}` : ""}</span></button>
        <button class="pn-ib" aria-label={`Put back ${h.item ? takenText(h.item, lib()) : `${fmt(h.bin!.g)} g`}`} onClick={() => putBack(h)}><Undo2 /></button></div>}</For></section></Show>
  </Show></Full>;

  // The meal it goes into.
  function MealPick() { return <Show when={left() > 0}><DropMenu label="Meal" items={() => BANDS.map(b => ({ label: b.name, on: b.name === band(), run: () => setBand(b.name) }))} trigger={(o) => <Chip menu onClick={o} label={`Meal: ${band()}`}>{band()}</Chip>} /></Show>; }
}
