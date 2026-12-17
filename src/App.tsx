import { Match, Show, Switch, createEffect, createSignal, For, onCleanup, untrack } from "solid-js";
import { duration, reducedMotion } from "@/components/ui/motion";
import { createEditors, EditorContext } from "./sheets/editors";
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
type Shown = { s: Sheet; editors: ReturnType<typeof createEditors>; leaving: () => boolean; leave: () => void };
function entry(s: Sheet, parent?: Shown): Shown {
  const [leaving, setLeaving] = createSignal(false);
  const editors = createEditors(s, () => sheets().at(-1) === s, parent?.editors);
  return { s, editors, leaving, leave: () => setLeaving(true) };
}
function createShown() {
  const [shown, setShown] = createSignal<Shown[]>([]);
  const timers = new Set<ReturnType<typeof setTimeout>>();
  onCleanup(() => timers.forEach(t => clearTimeout(t)));
  createEffect(() => {
    const now = sheets();
    untrack(() => {
      const prev = shown(), stack: Shown[] = [];
      for (const s of now) stack.push(prev.find(x => x.s === s && !x.leaving()) ?? entry(s, stack.at(-1)));
      const gone = prev.filter(x => !x.leaving() && !now.includes(x.s));
      gone.forEach(x => x.leave());
      setShown([...stack, ...prev.filter(x => x.leaving())]);
      if (!gone.length) return;
      const timer = setTimeout(() => {
        timers.delete(timer);
        setShown(list => list.filter(x => !gone.includes(x)));
      }, reducedMotion() ? 0 : duration("--duration-quick"));
      timers.add(timer);
    });
  });
  return shown;
}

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
function renderSheet(s: Sheet) {
  switch (s.name) {
    case "recipe": return <Recipe {...s} />;
    case "scan": return <Scan {...s} />;
    case "meal": return <Meal {...s} />;
    case "cook": return <Cook {...s} />;
    case "eatCook": return <EatCook {...s} />;
    case "reconcile": return <Reconcile {...s} />;
    case "weigh": return <Weigh />;
    case "goals": return <Goals />;
    case "settings": return <Settings {...s} />;
    case "food": return <FoodEdit {...s} />;
    case "add": return <AddFood {...s} />;
    case "amount": return <Amount {...s} />;
    default: return s satisfies never;
  }
}

// A save that fails (storage full, offline database) surfaces here instead of vanishing.
window.addEventListener("unhandledrejection", (e) => toast(`Couldn't save: ${e.reason?.message ?? e.reason ?? "unknown error"}`));

export default function App() {
  const shown = createShown();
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
      <For each={shown()}>{(x) => <div class="sheet-host" data-leaving={x.leaving() ? "" : undefined}><EditorContext.Provider value={x.editors}>{renderSheet(x.s)}</EditorContext.Provider></div>}</For>
      <Toast />
    </Show>
  </div>;
}
