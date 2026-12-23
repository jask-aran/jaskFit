import { For, Show, createMemo, createSignal, type JSX } from "solid-js";
import { HeaderButton } from "@/components/ui/header";
import { haptic } from "@/components/ui/haptics";
import { BookOpenText, Hamburger, Hand, Info, Scale } from "lucide-solid";
import { createStore } from "solid-js/store";
import { BURGER, HANDS, LIKE, byBurgers, byHands, byMenu, byWeight, per100Of, type Hands, type Split } from "../domain/estimate";
import { typeKey } from "../domain/amount";
import { KJ } from "../domain/calc";
import { macrosOf } from "../domain/entry";
import { E, back, unit } from "../ctx";
import { Full, Seg, toast } from "../ui/kit";
import { Btn, DropMenu, Ring } from "../ui/food";
import { KeySheet } from "../ui/KeySheet";
import { Makeup } from "../ui/kitchen";
import { SplitBar } from "../ui/SplitBar";
import { createSheetSubmission } from "./submit";
import { useEditors } from "./editors";
import { takeBack } from "./mealDraft";

type By = "menu" | "weight" | "hands" | "burgers";
const WAYS: { v: By; label: string; from: string; icon: () => JSX.Element }[] = [
  { v: "menu", label: "Menu", from: "kJ on the menu", icon: () => <BookOpenText /> },
  { v: "weight", label: "Weight", from: "rough grams", icon: () => <Scale /> },
  { v: "hands", label: "Hands", from: "palms and fists", icon: () => <Hand /> },
  { v: "burgers", label: "Burgers", from: "how big it felt", icon: () => <Hamburger /> },
];
const SHOWN = 6;
// The way you guessed last time is the way you'll likely guess next. A menu's figure is in your own unit until you say otherwise.
const [by, setBy] = createSignal<By>("menu"), [picked, setKj] = createSignal<boolean>(), kj = () => picked() ?? unit() === "kJ";

// A guess, straight into the meal, from whatever you do know: the energy on the menu, about what it weighed, what was on
// the plate in hands, or how many cheeseburgers it felt like. Nothing to look up, and nothing kept but the entry.
export default function Estimate() {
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

  return <Full title="Estimate" sub={WAYS.find(w => w.v === by())!.label}
    action={<><Seg label="Estimate by" value={by()} onChange={pickBy} options={WAYS.map(w => ({ v: w.v, label: w.label, aria: w.label, icon: w.icon() }))} />
      <DropMenu label="Ways to estimate" items={() => WAYS.map(w => ({ label: w.label, detail: w.from, icon: w.icon(), on: w.v === by(), run: () => pickBy(w.v) }))} trigger={(show, isOpen) => <HeaderButton label="Ways to estimate" icon={<Info />} onClick={show} aria-expanded={isOpen} tabIndex={0} />} /></>} onBack={back} pane class="wo kt pt es"
    keys={<KeySheet open={pad()} label="Amount keys" onKey={key} onClose={() => { setPad(false); setTxt(undefined); }} />}
    foot={<div class="wo-foot"><Btn onClick={add} disabled={!ok()}>{m().kcal ? `Add about ${E(m().kcal)} ${unit()} to ${mealAt().band}` : `Add to ${mealAt().band}`}</Btn></div>}>
    <section class="pn-sec"><Makeup kcal={m().kcal} m={m()} /></section>
    <section class="pn-sec"><Show when={by() !== "hands"} fallback={<div class="es-hands"><For each={HANDS}>{(x) => <div class="es-hand"><span class="pn-two"><b>{x.name}</b><span>{x.of}</span></span>
          <button class="amt-pm" aria-label={`Fewer ${x.name.toLowerCase()}`} disabled={!hands[x.k]} onClick={() => { haptic("select"); setHands(x.k, v => Math.max(0, v - 0.5)); }}>−</button><b class="es-n" aria-label={x.name}>{hands[x.k]}</b>
          <button class="amt-pm" aria-label={`More ${x.name.toLowerCase()}`} onClick={() => { haptic("select"); setHands(x.k, v => v + 0.5); }}>+</button></div>}</For></div>}>
        <div class="pt-amt" data-typed={by() === "menu" ? "" : undefined}><Show when={by() !== "menu"}><button class="amt-pm" aria-label="Less of it" onClick={() => step(-1)}>−</button></Show>
          <button class="pt-n" aria-label={`Amount: ${size()} ${label()}`} data-lit={pad() ? "" : undefined} onClick={() => { haptic("select"); setTxt(undefined); setPad(true); }}><b>{txt() || size()}</b><Show when={by() !== "menu"}><span>{label()}</span></Show></button>
          <Show when={by() === "menu"}><div class="es-unit" role="radiogroup" aria-label="Energy unit" data-keys-stay><For each={[true, false]}>{(v) => <button role="radio" aria-checked={kj() === v} onClick={() => { haptic("select"); setKj(v); }}>{v ? "kJ" : "kcal"}</button>}</For></div></Show>
          <Show when={by() !== "menu"}><button class="amt-pm" aria-label="More of it" onClick={() => step(1)}>+</button></Show></div></Show>
      <Show when={by() === "burgers"}><div class="es-burgers" aria-hidden="true"><For each={Array.from({ length: Math.max(SHOWN, Math.min(12, Math.ceil(size()))) })}>{(_, i) => <button tabIndex={-1} onClick={() => { haptic("select"); setTxt(undefined); setSize(i() + 1); }}><Hamburger /><span style={{ width: `${Math.max(0, Math.min(1, size() - i())) * 100}%` }}><Hamburger /></span></button>}</For></div></Show></section>
    <Show when={by() === "menu" || by() === "weight"}><section class="pn-sec"><span class="lbl">Most like</span><div class="es-like" role="radiogroup" aria-label="Most like"><For each={LIKE}>{(x, i) => <button role="radio" aria-checked={like() === i()} onClick={() => { haptic("select"); setLike(i()); setOwn(undefined); }}><span>{x.name}</span><span class="mono"><Ring m={per100Of(x.per, x.split)} /><Show when={by() === "weight"}>{E(sizes.weight * x.per)} {unit()}</Show></span></button>}</For></div></section></Show>
    <Show when={by() !== "hands"}><section class="pn-sec"><span class="lbl">Split · drag to adjust</span><SplitBar split={split()} onChange={setOwn} /></section></Show>
  </Full>;
}
