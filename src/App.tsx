import { Match, Show, Switch, createEffect, createSignal, For, untrack } from "solid-js";
import { duration, reducedMotion } from "@/components/ui/motion";
import { Dynamic } from "solid-js/web";
import { state, storeStatus } from "./store/store";
import { view, sheets, open, back, send } from "./ctx";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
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
import Amount from "./sheets/Amount";
import { Toast, Spinner, toast } from "./ui/kit";
import type { Sheet } from "./machines/app";

// Screens on the stack, plus any just closed: a closed screen stays for its leave move (Conduit's quick out), then goes.
// One entry per screen for its whole life: closing flips its own leaving flag, so the screen is never remounted (a
// remount would rerun its camera, draft resets and other setup while it animates out).
type Shown = { s: Sheet; leaving: () => boolean; leave: () => void };
const entry = (s: Sheet): Shown => { const [l, setL] = createSignal(false); return { s, leaving: l, leave: () => setL(true) }; };
const [shown, setShown] = createSignal<Shown[]>([]);
createEffect(() => {
  const now = sheets(), prev = untrack(shown);
  const gone = prev.filter((x) => !x.leaving() && !now.includes(x.s)); gone.forEach((x) => x.leave());
  setShown([...now.map((s) => prev.find((x) => x.s === s && !x.leaving()) ?? entry(s)), ...prev.filter((x) => x.leaving())]);
  if (gone.length) setTimeout(() => setShown((l) => l.filter((x) => !gone.includes(x))), reducedMotion() ? 0 : duration("--duration-quick"));
});

// Android Back does what the top screen's own back button does (so a screen with a step inside it, like Quick add,
// steps back first); with no screen open it closes the plus menu, then returns to Home, then leaves the app.
if (Capacitor.isNativePlatform()) CapApp.addListener("backButton", () => {
  const top = [...document.querySelectorAll(".sheet-host:not([data-leaving])")].pop();
  const btn = top?.querySelector<HTMLElement>("[aria-label=Back], [aria-label=Close]");
  if (btn) return btn.click();
  if (sheets().length) return back();
  const scrim = document.querySelector<HTMLElement>(".dk-scrim"); if (scrim) return scrim.click();
  if (view() !== "day") return send({ type: "VIEW", view: "day" });
  CapApp.minimizeApp();
});
const SHEETS: Record<Sheet["name"], (p: any) => any> = { recipe: Recipe, scan: Scan, meal: Meal, cook: Cook, eatCook: EatCook, reconcile: Reconcile, weigh: Weigh, goals: Goals, settings: Settings, food: FoodEdit, add: AddFood, amount: Amount };

// A save that fails (storage full, offline database) surfaces here instead of vanishing.
window.addEventListener("unhandledrejection", (e) => toast(`Couldn't save: ${e.reason?.message ?? e.reason ?? "unknown error"}`));

export default function App() {
  // First run: profile, then goal.
  let asked = false;
  createEffect(() => { if (state.loaded && !state.settings.onboarded && !asked && !sheets().length) { asked = true; open({ name: "settings", first: true }); } });
  return <div class="app">
    <Show when={state.loaded} fallback={<div style={{ flex: 1, display: "grid", "place-items": "center" }}><div style={{ "text-align": "center" }}><Spinner /><div class="muted" style={{ "margin-top": "var(--space-lg)", "font-size": "var(--text-row)" }}>{storeStatus().note ?? "Loading your log…"}</div></div></div>}>
      <Switch>
        <Match when={view() === "day"}><Day /></Match>
        <Match when={view() === "week"}><Week /></Match>
        <Match when={view() === "month"}><Month /></Match>
        <Match when={view() === "fridge"}><Kitchen page="fridge" /></Match>
        <Match when={view() === "recipes"}><Kitchen page="recipes" /></Match>
        <Match when={view() === "foods"}><Kitchen page="foods" /></Match>
        <Match when={view() === "trends"}><Trends /></Match>
        <Match when={view() === "settings"}><SettingsPage /></Match>
      </Switch>
      <Dock />
      {/* Sheets stack; each keeps its own state while others sit on top. */}
      <For each={shown()}>{(x) => <div class="sheet-host" data-leaving={x.leaving() ? "" : undefined}><Dynamic component={SHEETS[x.s.name]} {...x.s} /></div>}</For>
      <Toast />
    </Show>
  </div>;
}
