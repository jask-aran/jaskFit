import { Match, Show, Switch, createEffect, createSignal, For, untrack } from "solid-js";
import { duration, reducedMotion } from "@/components/ui/motion";
import { Dynamic } from "solid-js/web";
import { state, storeStatus } from "./store/store";
import { view, sheets, open } from "./ctx";
import Day from "./screens/Day";
import { Week, Month } from "./screens/Calendar";
import Trends from "./screens/Trends";
import Dock from "./ui/Dock";
import Recipe from "./sheets/Recipe";
import Kitchen from "./screens/Kitchen";
import Scan from "./sheets/Scan";
import Cook from "./sheets/Cook";
import { EatCook, Reconcile, Weigh } from "./sheets/Small";
import Meal from "./sheets/Meal";
import Goals from "./sheets/Goals";
import Settings, { SettingsPage } from "./sheets/Settings";
import FoodEdit from "./sheets/FoodEdit";
import AddFood from "./sheets/AddFood";
import { Toast, Spinner } from "./ui/kit";
import type { Sheet } from "./machines/app";

// Screens on the stack, plus any just closed: a closed screen stays for its leave move (Conduit's quick out), then goes.
type Shown = { s: Sheet; leaving?: boolean };
const [shown, setShown] = createSignal<Shown[]>([]);
createEffect(() => {
  const now = sheets(), prev = untrack(shown);
  const gone: Shown[] = prev.filter((x) => !x.leaving && !now.includes(x.s)).map((x) => ({ s: x.s, leaving: true }));
  // Entries keep their identity, so a screen already open is never remounted; closing ones draw on top as they go.
  setShown([...now.map((s) => prev.find((x) => x.s === s && !x.leaving) ?? { s }), ...prev.filter((x) => x.leaving), ...gone]);
  if (gone.length) setTimeout(() => setShown((l) => l.filter((x) => !gone.includes(x))), reducedMotion() ? 0 : duration("--duration-quick"));
});
const SHEETS: Record<Sheet["name"], (p: any) => any> = { recipe: Recipe, scan: Scan, meal: Meal, cook: Cook, eatCook: EatCook, reconcile: Reconcile, weigh: Weigh, goals: Goals, settings: Settings, food: FoodEdit, add: AddFood };

export default function App() {
  // First run: profile, then goal.
  let asked = false;
  createEffect(() => { if (state.loaded && !state.settings.onboarded && !asked && !sheets().length) { asked = true; open({ name: "settings", first: true }); } });
  return <div class="app">
    <Show when={state.loaded} fallback={<div style={{ flex: 1, display: "grid", "place-items": "center" }}><div style={{ "text-align": "center" }}><Spinner /><div class="muted" style={{ "margin-top": "12px", "font-size": "14px" }}>{storeStatus().note ?? "Loading your log…"}</div></div></div>}>
      <Switch>
        <Match when={view() === "day"}><Day /></Match>
        <Match when={view() === "week"}><Week /></Match>
        <Match when={view() === "month"}><Month /></Match>
        <Match when={view() === "fridge"}><Kitchen page="fridge" /></Match>
        <Match when={view() === "recipes"}><Kitchen page="recipes" /></Match>
        <Match when={view() === "trends"}><Trends /></Match>
        <Match when={view() === "settings"}><SettingsPage /></Match>
      </Switch>
      <Dock />
      {/* Sheets stack; each keeps its own state while others sit on top. */}
      <For each={shown()}>{(x) => <div class="sheet-host" data-leaving={x.leaving ? "" : undefined}><Dynamic component={SHEETS[x.s.name]} {...x.s} /></div>}</For>
      <Toast />
    </Show>
  </div>;
}
