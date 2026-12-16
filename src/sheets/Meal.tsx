import { For, Show, createMemo, onMount } from "solid-js";
import { Trash2, ChevronDown, CookingPot, Copy, BookOpen } from "lucide-solid";
import { diary } from "../store/derived";
import { state, putEvent, deleteEvent, putRecipe } from "../store/store";
import { BANDS, bandOf, mealTotal, mealTitle, uid, remainingAfterMeal, dateKey, withMeal, cookBalance } from "../domain/calc";
import { copy } from "../domain/entry";
import { close, open, E, unit, logTime, today } from "../ctx";
import { createSheetSubmission } from "./submit";
import { toast } from "../ui/kit";
import { meal, setMeal, resetMeal } from "./mealDraft";
import { Items, Figures, BHead, Commit } from "./Builder";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/controls";
import type { Meal as MealT, Cook } from "../domain/types";

const hhmm = (t: number) => new Date(t).toTimeString().slice(0, 5);
const withTime = (t: number, v: string) => { const d = new Date(t); const [h, m] = v.split(":").map(Number); d.setHours(h, m); return d.getTime(); };
const atHour = (t: number, h: number) => { const d = new Date(t); d.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0); return d.getTime(); };

// Add meal (spec N1): no name. A meal type and a time, what it adds up to and what's left today, a numbered list, and a frosted action bar.
export default function Meal(p: { mealId?: string; items?: MealT["items"]; at?: number }) {
  const { busy, submit } = createSheetSubmission();
  const existing = p.mealId ? state.events.find((e): e is MealT => e.kind === "meal" && e.id === p.mealId) : undefined;
  onMount(() => {
    const m = existing;
    resetMeal(m ? { id: m.id, at: m.at, items: m.items.map(i => ({ ...i, src: { ...i.src }, per: { ...i.per } })) }
      : { at: p.at ?? logTime(), items: p.items ?? [] });
  });
  const tot = createMemo(() => mealTotal(meal));
  // What's left today once this meal is in: the day's other meals plus this one, against the day's target.
  const day = createMemo(() => diary().day(dateKey(meal.at)));
  const left = () => remainingAfterMeal(day(), meal);
  const recent = createMemo(() => { const seen = new Set<string>(); return state.events.filter(e => e.kind === "meal").sort((a, b) => b.at - a.at)
    .filter((m) => { const k = m.items.map((i) => i.name).join("|"); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4); });
  const addFrom = (m: MealT) => setMeal("items", (l) => [...l, ...m.items.map(copy)]);
  const valid = () => Number.isFinite(meal.at) && meal.items.length > 0 &&
    meal.items.every(i => Number.isFinite(i.amt) && i.amt > 0);
  const save = () => {
    if (!valid()) return;
    const editing = !!existing;
    const m: MealT = { id: meal.id ?? uid(), kind: "meal", at: meal.at,
      items: meal.items.map(i => ({ ...i, src: { ...i.src }, per: { ...i.per } })) };
    return submit(() => putEvent(m, existing ?? "absent"), () => {
      close();
      toast(`${editing ? "Saved" : "Logged"} ${mealTitle(m)} · ${E(mealTotal(m).kcal)} ${unit()}`,
        editing ? undefined : () => deleteEvent(m));
    });
  };
  const del = () => {
    const m = existing;
    if (m) return submit(() => deleteEvent(m), () => { close(); toast("Meal deleted", () => putEvent(m, "absent")); });
  };
  const again = () => {
    if (!valid()) return;
    const n: MealT = { id: uid(), kind: "meal", at: Date.now(), items: meal.items.map(copy) };
    return submit(() => putEvent(n, "absent"), () => { close(); toast(`Logged ${mealTitle(n)} today`, () => deleteEvent(n)); });
  };
  const asRecipe = () => {
    const m = existing;
    if (!m || !valid()) return;
    const r = { id: uid(), name: mealTitle({ ...m, items: meal.items }), ingredients: meal.items.map(copy) };
    return submit(() => putRecipe(r, "absent"), () => { close(); open({ name: "recipe", recipeId: r.id }); });
  };
  // Preview all pot deductions together, substituting this draft exactly once.
  const short = createMemo(() => {
    const ev = withMeal(state.events, meal);
    const ids = new Set(meal.items.flatMap(i => i.src.kind === "cook" ? [i.src.id] : []));
    return state.events.filter((e): e is Cook => e.kind === "cook" && ids.has(e.id) && cookBalance(e, ev) < 0);
  });
  const band = () => bandOf(meal.at).name;
  const go = () => { if (!busy()) open({ name: "add", target: "meal" }); };
  const cookNow = () => { if (!busy()) open({ name: "cook", forMeal: true }); };
  return <div class="full bld" role="dialog" aria-label={existing ? "Meal" : "Add meal"}>
    <BHead onBack={close}
      label={<>{existing ? "Meal" : "New meal"} · <input class="meal-time" type="time" aria-label="Time" value={hhmm(meal.at)} onInput={(e) => { if (e.currentTarget.value) setMeal({ at: withTime(meal.at, e.currentTarget.value) }); }} /></>}
      title={<label class="meal-band">{band()}<ChevronDown size={14} />
        <select aria-label="Meal type" value={band()} onChange={(e) => { const b = BANDS.find((x) => x.name === e.currentTarget.value)!; setMeal({ at: atHour(meal.at, b.at) }); }}><For each={BANDS}>{(b) => <option value={b.name}>{b.name}</option>}</For></select></label>}
      action={<Show when={existing}><button aria-label="Delete meal" onClick={del}><Trash2 size={17} /></button></Show>} />
    <div class="bld-scroll">
      <Items head="Food items" items={meal.items} add={go} addLabel="Add food"
        onChange={(i, e) => setMeal("items", i, e)} onRemove={(i) => setMeal("items", (l) => l.filter((_, j) => j !== i))} />
      <div class="bld-acts"><Button variant="secondary" size="sm" onClick={cookNow}><CookingPot size={14} /> Cook something</Button>
        <Show when={existing}>
          <Button variant="secondary" size="sm" onClick={again}><Copy size={14} /> {existing && dateKey(existing.at) === today() ? "Log again now" : "Copy to today"}</Button>
          <Button variant="secondary" size="sm" onClick={asRecipe}><BookOpen size={14} /> Save as recipe</Button>
        </Show></div>
      <Show when={meal.items.length}><Figures items={[{ v: E(tot().kcal).replace(/ .*/, ""), l: unit() }, { v: `${Math.round(tot().p)}`, l: "P g", c: "var(--p)" }, { v: `${Math.round(tot().c)}`, l: "C g", c: "var(--c)" }, { v: `${Math.round(tot().f)}`, l: "F g", c: "var(--f)" }]} /></Show>
      <Show when={!meal.items.length && recent().length}>
        <div class="lbl it-head"><span>Again? · one tap adds it</span></div>
        <div class="list" style={{ padding: "0 20px" }}><For each={recent()}>{(m) => <Row element="button" onClick={() => addFrom(m)} label={m.items.map((x) => x.name).join(", ")} detail={bandOf(m.at).name} meta={E(mealTotal(m).kcal).replace(/ .*/, "")} />}</For></div>
      </Show>
    </div>
    <div class="bld-foot">
      <Show when={left()}>{(l) => <Row label="Left today" meta={<span style={l().kcal < 0 ? { color: "var(--warn)" } : undefined}>{E(Math.abs(l().kcal))}{l().kcal < 0 ? " over" : ""}</span>} />}</Show>
      <Commit onClick={save} disabled={busy() || !valid() || short().length > 0} label={existing ? "Save meal" : "Log meal"} sub={short().length ? `More ${short()[0].name} than is left` : meal.items.length ? `${meal.items.length} item${meal.items.length > 1 ? "s" : ""} · ${E(tot().kcal)} · ${band().toLowerCase()}` : undefined} />
    </div>
  </div>;
}
