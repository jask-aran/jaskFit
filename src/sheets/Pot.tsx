import * as kitchen from "../core/kitchen";
import { screen } from "../ui/screen";
import { haptic } from "../port";
import { For, Show, createSignal } from "solid-js";
import { BookOpen, ChevronRight, Pencil, Scale, Undo2 } from "lucide-solid";
import { fmt, round2, typeKey } from "../domain/amount";
import { BANDS } from "../domain/calc";
import type { Target } from "../machines/app";
import { E, back, open, unit } from "../app/nav";
import { Full } from "../ui/kit";
import { Btn, Chip, DropMenu, MoreButton, type MenuItem } from "../ui/food";
import { KeySheet } from "../ui/KeySheet";
import { stepped } from "../ui/arrive";
import { HitBar, Makeup } from "../ui/kitchen";

// A pot in the fridge: one cook of something. Choose how much of it, on its bar, with − and +, or typed; then eat that
// or throw it out. Under it, how this cook came out against its recipe, and where the rest went.
export function EatCook(p: { cookId: string; target?: Target }) {
  const s = screen(kitchen.eatCook({ name: "eatCook", ...p }));
  // What's being typed is the pad's own until it's a number.
  const [txt, setTxt] = createSignal<string>(), [pad, setPad] = createSignal(false);
  let num: HTMLElement | undefined;
  const key = (k: string) => { haptic("select"); const v = typeKey(txt() ?? "", k); setTxt(v); s.act("count", { to: Number(v || 0) }); };
  const now = <T,>(f: () => T) => { setTxt(undefined); return f(); };
  const day = (at: number, date = true) => new Date(at).toLocaleDateString("en-AU", { weekday: "short", ...(date ? { day: "numeric", month: "short" } : {}) });

  return <Show when={s.data} fallback={<Full title="Pot" onBack={back} pane class="wo kt pt"><></></Full>}>{(d) => {
    const amountOf = (g: number) => d().of ? `${round2(g / d().portionG)} of ${d().of}` : `${fmt(g)} g`, went = (h: ReturnType<typeof d>["gone"][number]) => h.meal ? h.meal.took : `${fmt(h.binnedG!)} g`;
    const menu = (): MenuItem[] => [{ label: "Weigh what's left", icon: <Scale />, run: () => open({ name: "reconcile", cookId: p.cookId }) }, { label: "Edit this cook", icon: <Pencil />, run: () => open({ name: "cook", cookId: p.cookId }) },
      ...(d().recipe ? [{ label: "Open the recipe", icon: <BookOpen />, run: () => open({ name: "recipe", recipeId: d().recipe!.id }) }] : [])];
    return <Full title={d().name} sub={d().ageDays === 0 ? "Cooked today" : d().ageDays < 7 ? `Cooked ${day(d().cookedAt, false)} · ${d().ageDays} day${d().ageDays === 1 ? "" : "s"}` : `${d().ageDays} days`} onBack={back} pane class="wo kt pt"
      action={<><Show when={d().leftG > 0}><DropMenu label="Meal" items={() => BANDS.map(b => ({ label: b.name, on: b.name === d().meal, run: () => s.act("meal", { name: b.name }) }))} trigger={(o) => <Chip menu onClick={o} label={`Meal: ${d().meal}`}>{d().meal}</Chip>} /></Show>
        <DropMenu label="Pot actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></>}
      keys={<KeySheet open={pad()} label="Amount keys" onKey={key} onClose={() => { setPad(false); setTxt(undefined); }} />}
      foot={<Show when={d().taking} fallback={<Show when={d().gone[0]}>{(h) => <div class="wo-foot"><Btn onClick={() => s.act("putBack", { i: 0 })}><Undo2 size={18} />Put back {went(h())}</Btn></div>}</Show>}>{(t) => <div class="wo-foot"><Btn small onClick={() => s.act("throwOut")} disabled={!d().valid}>Throw out</Btn><Btn onClick={() => s.act("eat")} disabled={!d().valid}>{`Eat ${t().all ? "all" : t().reads}`}</Btn></div>}</Show>}>
      <section class="pn-sec"><div class="pt-left"><b>{amountOf(d().leftG)}</b><span class="mono">{fmt(d().leftG)} g left</span></div>
        <HitBar n={d().of ?? 1} left={d().leftG / d().portionG} take={d().taking ? Math.min(d().leftG, d().taking!.g) / d().portionG : undefined} onTake={d().taking ? (to) => now(() => s.act("portions", { to })) : undefined} />
        <Show when={d().taking}>{(t) => <><div class="pt-amt"><button class="amt-pm" aria-label="Less of it" onClick={() => { now(() => s.act("less")); stepped(num, -1); }}>−</button>
          <button class="pt-n" aria-label={`Amount: ${t().reads}`} data-lit={pad() ? "" : undefined} onClick={() => { haptic("select"); now(() => setPad(true)); }}><b ref={num}>{txt() ?? t().count}</b><span>{t().staysG > 0.5 ? `${amountOf(t().staysG)} stays` : "none stays"}</span></button>
          <button class="amt-pm" aria-label="More of it" onClick={() => { now(() => s.act("more")); stepped(num, 1); }}>+</button></div>
          <div class="amt-units" role="radiogroup" aria-label="Unit"><For each={d().units}>{(x) => <button role="radio" aria-checked={x.label === t().unit} aria-label={`Unit: ${x.name}`} onClick={() => now(() => s.act("unit", { label: x.label }))}>{x.name}<Show when={x.g !== 1}><span class="mono">{fmt(x.g)} g</span></Show></button>}</For></div></>}</Show></section>
      <Show when={d().taking}>{(t) => <section class="pn-sec"><Makeup kcal={t().kcal} m={t()} /></section>}</Show>
      <section class="pn-sec"><span class="lbl">This cook</span>
        <button class="pn-row" onClick={() => open({ name: "cook", cookId: p.cookId })}><span class="pn-two"><b>{d().ingredients} ingredient{d().ingredients === 1 ? "" : "s"}</b><span class="mono">{fmt(d().cookedG)} g cooked · {E(d().portionKcal)} {unit()}{d().of ? " a portion" : ""}</span></span><ChevronRight /></button>
        <Show when={d().recipe}>{(r) => { const more = () => d().portionKcal - (r().plannedKcal ?? 0);
          return <button class="pn-row" onClick={() => open({ name: "recipe", recipeId: r().id })}><span class="pn-two"><b>{r().name} recipe</b><span class="mono">{r().plannedKcal === null ? "" : Math.round(more()) === 0 ? "same as the recipe" : `${E(r().plannedKcal!)} ${unit()} · this cook ${more() > 0 ? "+" : "−"}${E(Math.abs(more()))}`}</span></span><ChevronRight /></button>; }}</Show></section>
      <Show when={d().gone.length}><section class="pn-sec"><span class="lbl">Gone · {fmt(d().cookedG - d().leftG)} g</span>
        <For each={d().gone}>{(h) => <div class="pn-row pt-gone"><button class="pn-two" disabled={!h.meal} onClick={() => open({ name: "meal", mealId: h.meal!.id })}><b>{went(h)}{h.meal ? "" : " thrown out"}</b><span class="mono">{day(h.at)}{h.meal ? ` · ${h.meal.name} · ${E(h.meal.kcal)} ${unit()}` : ""}</span></button>
          <button class="pn-ib" aria-label={`Put back ${went(h)}`} onClick={() => s.act("putBack", { i: h.i })}><Undo2 /></button></div>}</For></section></Show>
    </Full>;
  }}</Show>;
}
