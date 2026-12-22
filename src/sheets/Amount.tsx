import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { haptic } from "@/components/ui/haptics";
import { state, addToMeal, changeMealItems, removeFromMeal } from "../store/store";
import { macrosOf, cloneEntry } from "../domain/entry";
import { ALL, currentUnit, fmt, otherReading, round2, setUnit, stepOf, typeKey, unitChoices, unitLabel } from "../domain/amount";
import { cookRemaining } from "../domain/fridge";
import type { Entry, Unit } from "../domain/types";
import { back, backToEditor, close, E, logTime } from "../ctx";
import { createSheetSubmission } from "./submit";
import { Full, reportSaveError, toast } from "../ui/kit";
import { Btn } from "../ui/food";
import { Figure, Keypad, Macros } from "../ui/kitchen";
import { mealAtTime, takeBack } from "./mealDraft";
import { dayMacros } from "../store/derived";
import { useEditors } from "./editors";

export type AmountTarget = "meal" | "cook" | "log";

// How much: what it comes to on top (energy, and the macros against the day's targets), then the amount between − and +
// with its units as chips, then a number pad, so an amount is typed without the phone's keyboard. The first key replaces
// what's there. Add more goes back to Add food for the next thing; Add & done goes back to what you are building.
// Opened on an item already in the list, it saves or removes it.
export default function Amount(p: { entry: Entry; target: AmountTarget; editing?: boolean }) {
  const { kitchen: { draft, setDraft }, meal: { addItems, currentMeal, mealAt } } = useEditors();
  const { busy, submit } = createSheetSubmission();
  const [e, setE] = createSignal<Entry>(cloneEntry(p.entry));
  // Grams of a pot this entry already holds in a saved meal still count as there to take.
  const own = p.editing && p.target === "meal" ? p.entry.amt : 0;
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const units = createMemo(() => unitChoices(e(), lib(), own));
  const u = () => currentUnit(e(), units());
  const n = () => round2(e().amt / u().amt);
  const [txt, setTxt] = createSignal(String(n()));
  const setN = (v: number) => { const x = Math.max(0, v); setE({ ...e(), amt: x * u().amt }); setTxt(String(round2(x))); };
  const step = (dir: 1 | -1) => { setTyping(false); haptic("select"); const s = stepOf(e(), u(), units()); setN(Math.max(s, (dir > 0 ? Math.floor(n() / s + 1e-9) + 1 : Math.ceil(n() / s - 1e-9) - 1) * s)); };
  const pick = (x: Unit) => {
    haptic("select"); setTyping(false);
    if (x.label === ALL) { setE({ ...e(), amt: x.amt, unit: undefined, unitAmt: undefined }); setTxt(String(round2(x.amt))); return; }
    // Changing the unit never changes the amount, only how it reads (220 g is 2 medium).
    setE(setUnit(e(), x)); setTxt(String(round2(e().amt / x.amt)));
  };
  const m = () => macrosOf(e());
  const left = () => {
    const src = e().src;
    if (src.kind !== "cook") return undefined;
    const c = state.events.find(x => x.kind === "cook" && x.id === src.id);
    return c && c.kind === "cook" ? cookRemaining(c, state.events) + own : undefined;
  };
  const under = () => [otherReading(e(), units()), left() !== undefined ? `${fmt(left()!)} g left` : ""].filter(Boolean).join(" · ");
  const sub = () => {
    const src = e().src;
    if (src.kind === "recipe") { const r = state.recipes.find(x => x.id === src.id); return r?.serves ? `Recipe · serves ${r.serves}` : "Recipe"; }
    if (src.kind === "cook") { const c = state.events.find(x => x.id === src.id); return c ? `Cooked ${new Date(c.at).toLocaleDateString("en-AU", { weekday: "long" })}` : "From the fridge"; }
    if (src.kind === "quick") return "Quick add";
    const f = state.foods.find(x => x.id === src.id);
    return f?.unconfirmed ? [f.brand, "Unconfirmed"].filter(Boolean).join(" · ") : f?.brand ? f.brand : f?.id.startsWith("gen-") ? "Common food" : f?.barcode ? "Scanned" : undefined;
  };
  // Against the day it goes into, less what this entry already gives it. An ingredient has no day.
  const day = () => p.target === "cook" ? {} : dayMacros(p.target === "meal" ? mealAt().day : mealAtTime(logTime()).day, p.editing ? macrosOf(p.entry) : undefined);
  const chips = createMemo(() => { const base = (x: Unit) => x.amt === 1 && e().base !== "serving"; return [...units().filter(x => !base(x)), ...units().filter(base)]; });
  const weighs = (x: Unit) => e().base === "serving" || x.amt === 1 || /\d ?(g|ml)\b/.test(x.label) ? "" : `${fmt(x.amt)} ${e().base === "ml" ? "ml" : "g"}`;
  const valid = () => !busy() && Number.isFinite(e().amt) && e().amt > 0 && (left() === undefined || e().amt <= left()! + 1e-6);
  const where = () => p.target === "cook" ? (draft.name.trim() || (draft.recipeId ? "Recipe" : "New recipe")) : p.target === "meal" ? mealAt().band : mealAtTime(logTime()).band;

  // The list this amount goes into, and how to take it back out.
  async function put(entry: Entry): Promise<() => Promise<unknown>> {
    if (p.target === "cook") {
      setDraft("ingredients", l => [...l, entry]);
      return async () => setDraft("ingredients", l => l.filter(x => x.id !== entry.id));
    }
    const meal = await (p.target === "meal" ? addItems([entry]) : addToMeal(mealAtTime(logTime()), [entry]));
    return () => takeBack(meal.id, [entry]);
  }
  const add = (more: boolean) => {
    if (!valid()) return;
    const entry = e();
    return submit(() => put(entry), (undo) => {
      toast(`${entry.name} added to ${where()}`, undo);
      if (p.target === "log") close(); else if (more) back(); else backToEditor();
    });
  };
  const save = () => {
    if (!valid()) return;
    const entry = e();
    if (p.target === "cook") { setDraft("ingredients", l => l.map(x => x.id === entry.id ? entry : x)); return back(); }
    const id = currentMeal()?.id;
    if (!id) return reportSaveError(new Error("This meal has changed. Reopen it before saving."));
    return submit(() => changeMealItems(id, new Map([[entry.id, entry]]), [p.entry]), () => back());
  };
  const remove = () => {
    const entry = p.entry;
    if (p.target === "cook") { setDraft("ingredients", l => l.filter(x => x.id !== entry.id)); return back(); }
    const id = currentMeal()?.id;
    if (!id) return reportSaveError(new Error("This meal has changed. Reopen it before saving."));
    return submit(() => removeFromMeal(id, [entry.id], [entry]), () => { back(); toast(`Removed ${entry.name}`); });
  };

  const enter = (v: string) => { setTxt(v); const x = Number(v); if (Number.isFinite(x)) setE({ ...e(), amt: Math.max(0, x) * u().amt }); };
  const [typing, setTyping] = createSignal(false);
  const key = (k: string) => { haptic("select"); enter(typeKey(typing() ? txt() : "", k)); setTyping(true); };
  // The number shrinks to fit between − and +, however many digits.
  let numEl: HTMLInputElement | undefined;
  const [room, setRoom] = createSignal(0);
  const ems = () => Math.max(1.4, txt().length * 0.62);
  const fit = () => { const el = numEl, w = room(); u(); if (!el || !w) return 1;
    const unitW = (el.nextElementSibling as HTMLElement | null)?.offsetWidth ?? 0, gap = parseFloat(getComputedStyle(el.parentElement!).columnGap) || 0;
    const fullPx = parseFloat(getComputedStyle(el).fontSize) / (Number(el.style.getPropertyValue("--fit")) || 1) * ems();
    return Math.min(1, (w - unitW - gap) / fullPx); };
  onMount(() => { const mid = numEl?.closest(".amt-mid"); if (!mid) return; const ro = new ResizeObserver(() => setRoom(mid.clientWidth)); ro.observe(mid); onCleanup(() => ro.disconnect()); });

  return <Full title={e().name} label={`How much ${e().name}`} sub={[p.editing ? where() : `To ${where()}`, sub()].filter(Boolean).join(" · ")} onBack={back} pane class="wo kt kt-how"
    foot={<div class="wo-foot"><Show when={p.editing} fallback={<>
        <Btn small onClick={() => add(false)} disabled={!valid()}>Add &amp; done</Btn>
        <Btn onClick={() => add(true)} disabled={!valid()}>Add more</Btn></>}>
        <Btn small onClick={remove} disabled={busy()}>Remove</Btn>
        <Btn onClick={save} disabled={!valid()}>Save</Btn>
      </Show></div>}>
    <section class="pn-sec"><Figure n={E(m().kcal)} /><Macros m={m()} {...day()} /></section>
    <section class="pn-sec kt-amt">
      <div class="amt-row">
        <button class="amt-pm" aria-label="Less" onClick={() => step(-1)}>−</button>
        <div class="amt-mid"><div class="amt-num">
          <input ref={numEl} inputmode="none" aria-label="Amount" value={txt()} style={{ width: `${ems()}em`, "--fit": fit() }}
            onFocus={() => setTyping(false)}
            onInput={(ev) => { setTyping(true); const v = ev.currentTarget.value.replace(",", "."); if (v === "") setTxt(v); else enter(v); }}
            onBlur={() => { setTxt(String(n())); setTyping(false); }} />
        </div><div class="amt-g">{under()}</div></div>
        <button class="amt-pm" aria-label="More" onClick={() => step(1)}>+</button>
      </div>
      <div class="amt-units" role="radiogroup" aria-label="Unit"><For each={chips()}>{(x) =>
        <button role="radio" aria-checked={x.label === u().label} aria-label={`Unit: ${unitLabel(x)}`} onClick={() => pick(x)}>{unitLabel(x)}<Show when={weighs(x)}><span class="mono">{weighs(x)}</span></Show></button>}</For></div>
    </section>
    <Keypad label="Amount keys" onKey={key} />
  </Full>;
}
