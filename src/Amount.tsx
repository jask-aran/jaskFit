// Amount: how much, in grams/ml/servings or the food's own units, then add it to the day (or change / remove a logged item).
import { For, Show, createMemo, createSignal } from "solid-js";
import { state, putEvent, putFood, deleteEvent } from "./store/store";
import { fromFood, macrosOf, unitsOf, entryUnits, qtyOf, withQty, perLabel } from "./domain/entry";
import { oneItemMeal } from "./domain/calc";
import type { Entry, Food, Meal } from "./domain/types";
import { Sheet, toast, num } from "./ui/kit";
import { close, logTime } from "./nav";

export default function Amount(p: { food?: Food; entry?: Entry; meal?: Meal }) {
  const editing = !!p.entry;
  const start = p.entry ?? fromFood(p.food!);
  const units = p.entry ? entryUnits(p.entry, state.foods) : unitsOf(p.food!.base, p.food!.units);
  const q0 = qtyOf(start, units);
  const [n, setN] = createSignal(String(q0.n));
  const [u, setU] = createSignal(q0.unit);
  const entry = createMemo(() => withQty(start, num(n()) ?? 0, u()));
  const m = () => macrosOf(entry());
  const r = Math.round;

  const save = async () => {
    if (!(num(n())! > 0)) return;
    if (editing) await putEvent({ ...p.meal!, items: p.meal!.items.map((x) => x.id === start.id ? entry() : x) });
    else { await putEvent(oneItemMeal(logTime(), entry())); await putFood({ ...p.food!, usedAt: Date.now() }); toast(`Added ${entry().name}`); }
    close();
  };
  const remove = async () => {
    const meal = p.meal!, rest = meal.items.filter((x) => x.id !== start.id);
    if (rest.length) await putEvent({ ...meal, items: rest }); else await deleteEvent(meal);
    close(); toast(`Removed ${start.name}`, () => putEvent(meal));
  };

  return <Sheet title={start.name} onClose={close} bottom foot={<div class="row-btns">
    <Show when={editing}><button class="btn danger" onClick={remove}>Remove</button></Show>
    <button class="btn primary block" disabled={!(num(n())! > 0)} onClick={save}>{editing ? "Save" : "Add to day"}</button>
  </div>}>
    <p class="muted">{r(start.per.kcal)} kcal per {perLabel(start.base)}</p>
    <div class="qty">
      <input class="input mono big" inputmode="decimal" value={n()} onInput={(e) => setN(e.currentTarget.value)} onFocus={(e) => e.currentTarget.select()} autofocus aria-label="Amount" />
      <Show when={units.length > 1} fallback={<span class="unit-one">{u().label}</span>}>
        <div class="units"><For each={units}>{(x) => <button aria-pressed={x.label === u().label} onClick={() => { setN(String(Math.round((entry().amt / x.amt) * 100) / 100)); setU(x); }}>{x.label}</button>}</For></div>
      </Show>
    </div>
    <div class="result">
      <div class="kcal"><span class="mono">{r(m().kcal)}</span> kcal</div>
      <div class="macros mono">
        <span><i style={{ background: "var(--p)" }} />P {r(m().p)}g</span>
        <span><i style={{ background: "var(--c)" }} />C {r(m().c)}g</span>
        <span><i style={{ background: "var(--f)" }} />F {r(m().f)}g</span>
      </div>
    </div>
  </Sheet>;
}
