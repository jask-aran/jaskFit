import { For, Show, createMemo } from "solid-js";
import { CookingPot, Scale, Soup, ArrowUp, PenLine, Target, UserRound, Refrigerator, BookOpen } from "lucide-solid";
import { state, putEvent, deleteEvent } from "../store/store";
import { mealTitle, mealTotal, uid, fridge, cookPer100, ofGrams, currentKg, goalOn, dateKey } from "../domain/calc";
import { close, replace, E, unit, logTime } from "../ctx";
import { toast } from "../ui/kit";
import { resetDraft } from "./draft";
import { setPendingCode } from "./Scan";
import { LiveCam } from "../ui/LiveCam";
import { setPickQuery } from "./pick";
import type { Meal } from "../domain/types";

// Plus: the same overlay on every page, filled with what that page is for. Choosing grows the overlay into that flow.
type Page = "day" | "fridge" | "recipes" | "trends";
const cook = (recipeId?: string) => { resetDraft(); replace({ name: "cook", recipeId }); };
function Tile(p: { icon: any; label: string; onClick: () => void }) { return <button class="pm-tile" onClick={p.onClick}><p.icon size={23} stroke-width={1.7} />{p.label}</button>; }
function Cam(p: { target: "log" | "library"; title: string; cap: string }) {
  return <button class="pm-scan-btn" aria-label="Scan" onClick={() => replace({ name: "scan", target: p.target })}>
    <LiveCam class="pm-scan" onCode={(c) => { setPendingCode(c); replace({ name: "scan", target: p.target }); }}>
      <span class="pm-pill frost"><span class="dot live" />{p.title}</span><span class="pm-cap">{p.cap}</span>
    </LiveCam></button>;
}
function Typer(p: { placeholder: string; go: (q: string) => void }) {
  let inp!: HTMLInputElement;
  return <form class="pm-type" onSubmit={(e) => { e.preventDefault(); const q = inp.value.trim(); if (q) p.go(q); }}>
    <input ref={inp} class="input" placeholder={p.placeholder} aria-label={p.placeholder} enterkeyhint="go" />
    <button class="icon-btn" aria-label="Go" type="submit"><ArrowUp size={18} /></button></form>;
}
export default function PlusMenu(props: { page?: Page }) {
  const page = () => props.page ?? "day";
  const again = createMemo(() => { const seen = new Set<string>(); return (state.events.filter((e) => e.kind === "meal") as Meal[]).sort((a, b) => b.at - a.at).filter((m) => { const k = mealTitle(m) + m.items.length; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3); });
  const relog = async (m: Meal) => { const n: Meal = { ...m, id: uid(), at: logTime(), items: m.items.map((i) => ({ ...i, id: uid() })) }; await putEvent(n); close(); toast(`Logged ${mealTitle(n)} · ${E(mealTotal(n).kcal)}`, () => deleteEvent(n)); };
  const items = createMemo(() => fridge(state.events));
  const recipes = createMemo(() => [...state.recipes].slice(-4).reverse());
  const kg = () => currentKg(state.events); const goal = () => goalOn(state.events, dateKey(Date.now()));
  return <><div class="scrim" onClick={close} />
    <div class="plusmenu frost" role="dialog" aria-label="Add">
      <div class="grab" />
      <Show when={page() === "day"}>
        <div class="pm-tiles"><Tile icon={Soup} label="Meal" onClick={() => replace({ name: "meal" })} /><Tile icon={CookingPot} label="Cook" onClick={() => cook()} /><Tile icon={Scale} label="Weigh-in" onClick={() => replace({ name: "weigh" })} /></div>
      </Show>
      <Show when={page() === "fridge"}>
        <div class="pm-tiles"><Tile icon={CookingPot} label="Start a cook" onClick={() => cook()} /><Tile icon={Soup} label="Meal" onClick={() => replace({ name: "meal" })} /><Tile icon={Scale} label="Weigh-in" onClick={() => replace({ name: "weigh" })} /></div>
        <Show when={items().length} fallback={<div class="pm-empty"><Refrigerator size={20} />Leftovers from a finished cook land here</div>}>
          <div class="lbl pm-l">Eat from the fridge</div>
          <div class="list"><For each={items()}>{(it) => <button class="row tap" onClick={() => replace({ name: "eatCook", cookId: it.cook.id })}><span class="main">{it.cook.name}<div class="sub">{it.left} g left · {E(ofGrams(cookPer100(it.cook), it.left).kcal)} {unit()}</div></span><span class="pm-go">Eat some</span></button>}</For></div>
        </Show>
      </Show>
      <Show when={page() === "recipes"}>
        <div class="pm-tiles"><Tile icon={BookOpen} label="New recipe" onClick={() => replace({ name: "recipe" })} /><Tile icon={PenLine} label="Add food" onClick={() => replace({ name: "food" })} /><Tile icon={CookingPot} label="Cook" onClick={() => cook()} /></div>
        <Show when={recipes().length}>
          <div class="lbl pm-l">Cook again</div>
          <div class="list"><For each={recipes()}>{(r) => <button class="row tap" onClick={() => cook(r.id)}><BookOpen size={16} class="faint" /><span class="main">{r.name}</span><span class="pm-go">Cook</span></button>}</For></div>
        </Show>
      </Show>
      <Show when={page() === "trends"}>
        <div class="pm-tiles"><Tile icon={Scale} label="Weigh-in" onClick={() => replace({ name: "weigh" })} /><Tile icon={Target} label="Goal" onClick={() => replace({ name: "goals" })} /><Tile icon={UserRound} label="Profile" onClick={() => replace({ name: "settings" })} /></div>
        <div class="pm-facts">
          <div><span class="lbl">Trend</span><b class="mono">{kg() ? kg()!.toFixed(1) : "None"}<small>{kg() ? " kg" : ""}</small></b></div>
          <div><span class="lbl">Goal</span><b class="mono">{goal()?.targetKg ? goal()!.targetKg : goal() ? E(goal()!.kcal).replace(/ .*/, "") : "None"}<small>{goal()?.targetKg ? " kg" : goal() ? ` ${unit()}` : ""}</small></b></div>
        </div>
      </Show>
    </div></>;
}
