import { Match, Show, Switch, createEffect, For } from "solid-js";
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
import PlusMenu from "./sheets/PlusMenu";
import Goals from "./sheets/Goals";
import Settings from "./sheets/Settings";
import FoodEdit from "./sheets/FoodEdit";
import { Toast, Spinner } from "./ui/kit";
import type { Sheet } from "./machines/app";

const SHEETS: Record<Sheet["name"], (p: any) => any> = { recipe: Recipe, scan: Scan, meal: Meal, plus: PlusMenu, cook: Cook, eatCook: EatCook, reconcile: Reconcile, weigh: Weigh, goals: Goals, settings: Settings, food: FoodEdit };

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
      </Switch>
      <Dock />
      {/* Sheets stack; each keeps its own state while others sit on top. */}
      <For each={sheets()}>{(s) => <Dynamic component={SHEETS[s.name]} {...s} />}</For>
      <Toast />
    </Show>
  </div>;
}
