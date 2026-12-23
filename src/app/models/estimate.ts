import { useEditors } from "../editors";
import { createSheetSubmission } from "../submit";
import { createMemo, createSignal } from "solid-js";
import { BURGER, LIKE, byBurgers, byHands, byMenu, byWeight, type Hands, type Split } from "../../domain/estimate";
import { createStore } from "solid-js/store";
import { haptic, toast } from "../../port";
import { typeKey } from "../../domain/amount";
import { KJ } from "../../domain/calc";
import { macrosOf } from "../../domain/entry";
import { back, unit } from "../nav";
import { takeBack } from "../mealEditor";

export type By = "menu" | "weight" | "hands" | "burgers";
// The way you guessed last time is the way you'll likely guess next. A menu's figure is in your own unit until you say otherwise.
export const [by, setBy] = createSignal<By>("menu"), [picked, setKj] = createSignal<boolean>(), kj = () => picked() ?? unit() === "kJ";

export function estimateModel() {
  const { meal: { addItems, mealAt } } = useEditors();
  const { busy, submit } = createSheetSubmission();
  const [like, setLike] = createSignal(LIKE.findIndex(x => x.name === "Pasta"));
  const [sizes, setSizes] = createStore({ menu: 0, weight: 350, burgers: 2 }), [hands, setHands] = createStore<Hands>({ palm: 1, cup: 1, thumb: 1, fist: 1 });
  // The split follows what it was like until you move it yourself.
  const [own, setOwn] = createSignal<Split>();
  const split = () => own() ?? (by() === "burgers" ? BURGER.split : LIKE[like()].split);
  const [pad, setPad] = createSignal(false), [txt, setTxt] = createSignal<string>();
  const sized = () => by() === "hands" ? "burgers" : by() as Exclude<By, "hands">, size = () => sizes[sized()];
  // Another count of cheeseburgers is cheeseburgers again, whatever the split was dragged to.
  const setSize = (v: number) => { if (by() === "burgers") setOwn(undefined); setSizes(sized(), v); };
  const label = () => by() === "menu" ? kj() ? "kJ" : "kcal" : by() === "weight" ? "g" : size() === 1 ? "cheeseburger" : "cheeseburgers";
  const step = (dir: 1 | -1) => { haptic("select"); setTxt(undefined); const s = by() === "burgers" ? 0.5 : 50; setSize(Math.max(s, (dir > 0 ? Math.floor(size() / s + 1e-9) + 1 : Math.ceil(size() / s - 1e-9) - 1) * s)); };
  const key = (k: string) => { haptic("select"); const v = typeKey(txt() ?? "", k); setTxt(v); setSize(Number(v || 0)); };
  const pickBy = (v: By) => { setBy(v); setTxt(undefined); setOwn(undefined); };
  const called = () => `Estimated ${mealAt().band.toLowerCase()}`;
  const entry = createMemo(() => { switch (by()) {
    case "menu": return byMenu(called(), sizes.menu / (kj() ? KJ : 1), split());
    case "weight": return byWeight(called(), sizes.weight, LIKE[like()].per, split());
    case "hands": return byHands(called(), hands);
    case "burgers": return byBurgers(called(), sizes.burgers, split());
  } });
  const m = () => macrosOf(entry()), ok = () => !busy() && m().kcal > 0;
  const add = () => { if (!ok()) return; const e = entry(); return submit(() => addItems([e]), (meal) => { back(); toast(`${e.name} added to ${mealAt().band}`, () => takeBack(meal.id, [e])); }); };
  return { mealAt, like, setLike, sizes, hands, setHands, setOwn, split, pad, setPad, txt, setTxt, size, setSize, label, step, key, pickBy, m, ok, add };
}
