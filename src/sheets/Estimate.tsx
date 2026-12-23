import * as core from "../core/food";
import { screen } from "../ui/screen";
import { haptic } from "../port";
import { For, Show, createSignal, type JSX } from "solid-js";
import { HeaderButton } from "@/components/ui/header";
import { BookOpenText, Hamburger, Hand, Info, Scale } from "lucide-solid";
import { typeKey } from "../domain/amount";
import { E, back, unit } from "../app/nav";
import { Full, Seg } from "../ui/kit";
import { Btn, DropMenu, Ring } from "../ui/food";
import { KeySheet } from "../ui/KeySheet";
import { Makeup } from "../ui/kitchen";
import { SplitBar } from "../ui/SplitBar";
type By = ReturnType<ReturnType<typeof core.estimate>["show"]>["by"];
const WAYS: { v: By; label: string; from: string; icon: () => JSX.Element }[] = [
  { v: "menu", label: "Menu", from: "kJ on the menu", icon: () => <BookOpenText /> },
  { v: "weight", label: "Weight", from: "rough grams", icon: () => <Scale /> },
  { v: "hands", label: "Hands", from: "palms and fists", icon: () => <Hand /> },
  { v: "burgers", label: "Burgers", from: "how big it felt", icon: () => <Hamburger /> },
];
const SHOWN = 6;

// A guess, straight into the meal, from whatever you do know: the energy on the menu, about what it weighed, what was on
// the plate in hands, or how many cheeseburgers it felt like. Nothing to look up, and nothing kept but the entry.
export default function Estimate() {
  const s = screen(core.estimate()), d = () => s.data, by = () => d().by, size = () => d().size, label = () => d().unit;
  // The keys put away, or anything else setting the size, forgets what was half typed.
  const [pad, setPad] = createSignal(false), [txt, setTxt] = createSignal<string>(), afresh = (f: () => void) => { setTxt(undefined); f(); };
  const key = (k: string) => { haptic("select"); const v = typeKey(txt() ?? "", k); setTxt(v); s.act("size", { to: Number(v || 0) }); };
  const pickBy = (way: By) => afresh(() => s.act("by", { way })), step = (dir: 1 | -1) => afresh(() => s.act(dir > 0 ? "more" : "less")), hand = (k: keyof ReturnType<typeof d>["hands"], by: number) => { haptic("select"); s.act("hands", { [k]: d().hands[k] + by }); };
  return <Full title="Estimate" sub={WAYS.find(w => w.v === by())!.label}
    action={<><Seg label="Estimate by" value={by()} onChange={pickBy} options={WAYS.map(w => ({ v: w.v, label: w.label, aria: w.label, icon: w.icon() }))} />
      <DropMenu label="Ways to estimate" items={() => WAYS.map(w => ({ label: w.label, detail: w.from, icon: w.icon(), on: w.v === by(), run: () => pickBy(w.v) }))} trigger={(show, isOpen) => <HeaderButton label="Ways to estimate" icon={<Info />} onClick={show} aria-expanded={isOpen} tabIndex={0} />} /></>} onBack={back} pane class="wo kt pt es"
    keys={<KeySheet open={pad()} label="Amount keys" onKey={key} onClose={() => { setPad(false); setTxt(undefined); }} />}
    foot={<div class="wo-foot"><Btn onClick={() => s.act("add")} disabled={!d().valid}>{d().kcal ? `Add about ${E(d().kcal)} ${unit()} to ${d().meal}` : `Add to ${d().meal}`}</Btn></div>}>
    <section class="pn-sec"><Makeup kcal={d().kcal} m={d()} /></section>
    <section class="pn-sec"><Show when={by() !== "hands"} fallback={<div class="es-hands"><For each={d().handsAre}>{(x) => <div class="es-hand"><span class="pn-two"><b>{x.name}</b><span>{x.of}</span></span>
          <button class="amt-pm" aria-label={`Fewer ${x.name.toLowerCase()}`} disabled={!d().hands[x.hand]} onClick={() => hand(x.hand, -0.5)}>−</button><b class="es-n" aria-label={x.name}>{d().hands[x.hand]}</b>
          <button class="amt-pm" aria-label={`More ${x.name.toLowerCase()}`} onClick={() => hand(x.hand, 0.5)}>+</button></div>}</For></div>}>
        <div class="pt-amt" data-typed={by() === "menu" ? "" : undefined}><Show when={by() !== "menu"}><button class="amt-pm" aria-label="Less of it" onClick={() => step(-1)}>−</button></Show>
          <button class="pt-n" aria-label={`Amount: ${size()} ${label()}`} data-lit={pad() ? "" : undefined} onClick={() => { haptic("select"); setTxt(undefined); setPad(true); }}><b>{txt() || size()}</b><Show when={by() !== "menu"}><span>{label()}</span></Show></button>
          <Show when={by() === "menu"}><div class="es-unit" role="radiogroup" aria-label="Energy unit" data-keys-stay><For each={[true, false]}>{(v) => <button role="radio" aria-checked={d().kj === v} onClick={() => { haptic("select"); s.act("kj", { on: v }); }}>{v ? "kJ" : "kcal"}</button>}</For></div></Show>
          <Show when={by() !== "menu"}><button class="amt-pm" aria-label="More of it" onClick={() => step(1)}>+</button></Show></div></Show>
      <Show when={by() === "burgers"}><div class="es-burgers" aria-hidden="true"><For each={Array.from({ length: Math.max(SHOWN, Math.min(12, Math.ceil(size()))) })}>{(_, i) => <button tabIndex={-1} onClick={() => { haptic("select"); afresh(() => s.act("size", { to: i() + 1 })); }}><Hamburger /><span style={{ width: `${Math.max(0, Math.min(1, size() - i())) * 100}%` }}><Hamburger /></span></button>}</For></div></Show></section>
    <Show when={by() === "menu" || by() === "weight"}><section class="pn-sec"><span class="lbl">Most like</span><div class="es-like" role="radiogroup" aria-label="Most like"><For each={d().likes}>{(x) => <button role="radio" aria-checked={d().like === x.name} onClick={() => { haptic("select"); s.act("like", { dish: x.name }); }}><span>{x.name}</span><span class="mono"><Ring m={x.per100} /><Show when={by() === "weight"}>{E(size() * x.per100.kcal / 100)} {unit()}</Show></span></button>}</For></div></section></Show>
    <Show when={by() !== "hands"}><section class="pn-sec"><span class="lbl">Split · drag to adjust</span><SplitBar split={d().split} onChange={(to) => s.act("split", to)} /></section></Show>
  </Full>;
}
