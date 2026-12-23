import { createComponent, createEffect, createRoot, mapArray, onCleanup } from "solid-js";
import { cookPer100, ofGrams } from "../domain/calc";
import { macrosOf } from "../domain/entry";
import { portionG, potServes, round2, takenText } from "../domain/amount";
import type { AppEvent, Sheet, View } from "../machines/app";
import { connectUi, reportSaveError, type Feel } from "../port";
import { createEditors, EditorContext } from "./editors";
import { state } from "./log";
import { date, logTime, send as navigate, sheets, today, unit, view } from "./nav";
import { eatPortion } from "./oneTap";
import { takeOut } from "./takeOut";
import { dayModel } from "./models/day";
import { kitchenModel, type Pot } from "./models/kitchen";
import { eatCookModel } from "./models/pot";

/* The app for a UI that isn't JavaScript. It runs in a script engine with no page, and everything that crosses is a line
   of JSON: what's on each screen goes out whenever it changes, and what was done comes in by name. A native UI draws the
   one and sends the other; it never holds a function, a signal or a class of ours.

   A screen is a contract: show() is everything on it as plain data, and acts are what can be done there. CONTRACTS lists
   the ones that have one; any other is announced with data: null. */
export type Out =
  | { type: "at"; view: View; date: string; today: string; unit: string; screens: { id: number; name: Sheet["name"] | View }[] }
  | { type: "screen"; id: number; data: unknown }
  | { type: "say"; id: number; text: string; action?: string; ms: number }
  | { type: "ask"; id: number; question: string; yes: string }
  | { type: "feel"; kind: Feel };
export type In =
  | { type: "go"; event: AppEvent }
  | { type: "act"; screen: number; name: string; args?: unknown }
  | { type: "action"; id: number }
  | { type: "answer"; id: number; yes: boolean };

type Contract = { show: () => unknown; acts: Record<string, (args: never) => unknown> };
const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
const potOf = (it: Pick<Pot, "cook" | "left" | "ageDays">) => { const n = potServes(it.cook, state.recipes), g = portionG(it.cook, state.recipes) ?? it.cook.cookedG;
  return { id: it.cook.id, name: it.cook.name, ageDays: it.ageDays, leftG: it.left, of: n ?? null, left: n ? round2(it.left / g) : null, portion: ofGrams(cookPer100(it.cook), g) }; };

const day = (): Contract => {
  const m = dayModel(), mealOf = (id: string) => m.dv().meals.find(x => x.id === id);
  return {
    show: () => ({ date: date(), isToday: m.isToday(), eaten: m.dv().total, target: m.ref(), trendKg: m.kg() ?? null, weighedKg: m.lastW()?.kg ?? null, nudge: m.nudge(), now: m.nowBand() ?? null,
      meals: m.bands().map(b => ({ name: b.name, kcal: b.total, foods: b.items.flatMap(i => i.kind === "cook" ? [] : i.m.items.map(e => ({ meal: i.m.id, id: e.id, name: e.name, amount: takenText(e, lib()), fromPot: e.src.kind === "cook" ? e.src.id : null, ...macrosOf(e) }))) })) }),
    acts: { remove: ({ meal, food }: { meal: string; food: string }) => { const x = mealOf(meal), e = x?.items.find(i => i.id === food); return x && e && takeOut(x, e); } },
  };
};
const kitchen = (): Contract => {
  const m = kitchenModel(), find = (id: string) => m.pots().find(x => x.cook.id === id);
  return { show: () => ({ portions: m.ready(), kcal: m.all(), pots: m.pots().map(potOf), finished: m.over().map(x => ({ ...potOf(x), at: x.at })) }),
    acts: { eat: ({ pot }: { pot: string }) => { const it = find(pot); return it && eatPortion(it.cook, logTime()); } } };
};
const pot = (s: Extract<Sheet, { name: "eatCook" }>): Contract => {
  const m = eatCookModel(s);
  return {
    show: () => { const c = m.cook(); if (!c) return null; const e = m.e();
      return { name: c.name, ageDays: m.age(), leftG: m.left(), of: m.n() ?? null, left: round2(m.left() / m.one()), meal: m.band(),
        taking: e && m.left() > 0 ? { count: m.count(), unit: m.u().label, g: e.amt, valid: m.valid(), ...m.m() } : null, units: m.units().map(u => u.label),
        gone: m.gone().map((h, i) => ({ i, at: h.at, what: h.item ? takenText(h.item, lib()) : null, binnedG: h.bin?.g ?? null })) }; },
    acts: { more: () => m.step(1), less: () => m.step(-1), unit: ({ label }: { label: string }) => { const u = m.units().find(x => x.label === label); if (u) m.pick(u); },
      meal: ({ name }: { name: Parameters<typeof m.setBand>[0] }) => m.setBand(name), eat: () => m.eat(), throwOut: () => m.bin(), putBack: ({ i }: { i: number }) => { const h = m.gone()[i]; if (h) m.putBack(h); } },
  };
};
export const CONTRACTS: { [name: string]: ((s: never) => Contract) | undefined } = { day, fridge: kitchen, eatCook: pot };

export function startCore(out: (line: string) => void) {
  const tell = (m: Out) => out(JSON.stringify(m));
  let ids = 0;
  const open = new Map<number, Contract>(), actions = new Map<number, () => unknown>(), asked = new Map<number, (yes: boolean) => void>();
  connectUi({
    say: ({ text, action, ms }) => { const id = ++ids; if (action) { actions.set(id, action.run); setTimeout(() => actions.delete(id), ms + 1000); } tell({ type: "say", id, text, action: action?.label, ms }); },
    ask: (question, yes) => new Promise(done => { const id = ++ids; asked.set(id, done); tell({ type: "ask", id, question, yes }); }),
    feel: kind => tell({ type: "feel", kind }),
  });
  // A screen's contract runs for as long as it's on the stack, and says what's on it when that has really changed.
  const run = (id: number, make: ((s: never) => Contract) | undefined, s: unknown) => {
    if (!make) return tell({ type: "screen", id, data: null });
    const c = make(s as never); open.set(id, c); onCleanup(() => open.delete(id));
    let last = ""; createEffect(() => { const data = JSON.stringify(c.show()); if (data !== last) { last = data; tell({ type: "screen", id, data: JSON.parse(data) }); } });
  };
  const stop = createRoot(dispose => {
    type Shown = { id: number; name: Sheet["name"] | View; editors?: ReturnType<typeof createEditors> };
    const base = mapArray(() => [view()], (v): Shown => { const id = ++ids; run(id, CONTRACTS[v], undefined); return { id, name: v }; });
    const stack: Shown[] = [];
    const pushed = mapArray(sheets, (s, i): Shown => {
      const id = ++ids, editors = createEditors(s, () => sheets().at(-1) === s, stack[i() - 1]?.editors), me = { id, name: s.name, editors };
      stack[i()] = me;
      createComponent(EditorContext.Provider, { value: editors, get children() { run(id, CONTRACTS[s.name], s); return null; } });
      return me;
    });
    createEffect(() => { const screens = [...base(), ...pushed()].map(({ id, name }) => ({ id, name })); stack.length = pushed().length; tell({ type: "at", view: view(), date: date(), today: today(), unit: unit(), screens }); });
    return dispose;
  });
  return {
    /** One line from the UI. Anything it can't make sense of is refused, never guessed at. */
    send(line: string) {
      const m = JSON.parse(line) as In;
      if (m.type === "go") return navigate(m.event);
      if (m.type === "action") { const f = actions.get(m.id); actions.delete(m.id); return void f?.(); }
      if (m.type === "answer") { const f = asked.get(m.id); asked.delete(m.id); return f?.(m.yes); }
      const acts = open.get(m.screen)?.acts;
      if (!acts || !Object.hasOwn(acts, m.name)) throw new Error(`No ${m.name} on screen ${m.screen}`);
      Promise.resolve(acts[m.name](m.args as never)).catch(reportSaveError);
    },
    stop,
  };
}
