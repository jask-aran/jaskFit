import { HeldLog, held, state, storeStatus } from "./app/log";
import { toast } from "./port";
import { Show, createEffect, type JSX } from "solid-js";
import { Stack } from "./ui/stack";
import { Tabs } from "./ui/tabs";
import { createEditors, EditorContext } from "./app/editors";
import { dayInView, view, sheets, open, back, send } from "./app/nav";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import Day from "./screens/Day";
import { Week, Month } from "./screens/Calendar";
import Trends from "./screens/Trends";
import Workouts from "./screens/Workouts";
import Workout from "./sheets/Workout";
import Template from "./sheets/Template";
import Exercise from "./sheets/Exercise";
import ExercisePage from "./sheets/ExercisePage";
import { EndGoal, GoalReviewPage, PastGoals } from "./sheets/GoalPages";
import TrainingPage from "./sheets/Training";
import MovementPage from "./sheets/Movement";
import NewExercise from "./sheets/NewExercise";
import Dock from "./ui/Dock";
import Recipe from "./sheets/Recipe";
import Kitchen from "./screens/Kitchen";
import Scan from "./sheets/Scan";
import Cook from "./sheets/Cook";
import {  Reconcile, Weigh } from "./sheets/Small";
import { NumberKeys } from "./ui/NumberKeys";
import { watchStatusBar } from "./ui/statusBar";
import { stepBack } from "@/components/ui/back";
import { DecisionDialogs } from "@/components/ui/decision-dialog";
import { closeKeys } from "./ui/KeySheet";
import { EatCook } from "./sheets/Pot";
import Estimate from "./sheets/Estimate";
import Meal from "./sheets/Meal";
import Goals from "./sheets/Goals";
import Settings, { SettingsPage, SettingsPartPage } from "./sheets/Settings";
import FoodEdit from "./sheets/FoodEdit";
import AddFood from "./sheets/AddFood";
import Amount from "./sheets/Amount";
import { Toast, Spinner } from "./ui/kit";
import type { Sheet, View } from "./machines/app";

// Android Back does what the top screen's own back button does (so a screen with a step inside it
// steps back first); with no screen open it closes the plus menu, then returns to Home, then leaves the app.
// A swipe back on a screen takes this same way.
const backFrom = (top: Element | undefined) => {
  const btn = top?.querySelector<HTMLElement>("[aria-label=Back], [aria-label=Close]");
  if (btn) btn.click(); else back();
};
if (Capacitor.isNativePlatform()) CapApp.addListener("backButton", () => {
  // A question or a menu that's up goes first.
  if (stepBack()) return;
  if (closeKeys()) return;
  if (sheets().length) return backFrom([...document.querySelectorAll(".sheet-host:not([data-leaving])")].pop());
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
    case "estimate": return <Estimate />;
    case "eatCook": return <EatCook {...s} />;
    case "reconcile": return <Reconcile {...s} />;
    case "weigh": return <Weigh />;
    case "goals": return <Goals />;
    case "settings": return <Settings {...s} />;
    case "settingsPart": return <SettingsPartPage {...s} />;
    case "food": return <FoodEdit {...s} />;
    case "add": return <AddFood {...s} />;
    case "amount": return <Amount {...s} />;
    case "workout": return <Workout {...s} />;
    case "template": return <Template {...s} />;
    case "exercise": return <Exercise {...s} />;
    case "exercisePage": return <ExercisePage {...s} />;
    case "training": return <TrainingPage />;
    case "pastGoals": return <PastGoals />;
    case "goalReview": return <GoalReviewPage {...s} />;
    case "endGoal": return <EndGoal />;
    case "movement": return <MovementPage {...s} />;
    case "newExercise": return <NewExercise {...s} />;
    default: return s satisfies never;
  }
}

// A save that fails (storage full, offline database) surfaces here instead of vanishing.
window.addEventListener("unhandledrejection", (e) => toast(`Couldn't save: ${e.reason?.message ?? e.reason ?? "unknown error"}`));

// A tab that's hidden, or under a pushed screen, holds what it shows until it's seen or the phone is idle.
const page = (v: View, show: () => JSX.Element) => () => <HeldLog.Provider value={held(() => view() === v && !sheets().length, dayInView)}>{show()}</HeldLog.Provider>;

export default function App() {
  let base: HTMLDivElement | undefined;
  const statusBar = watchStatusBar();
  createEffect(() => { view(); sheets().length; statusBar(); });
  // The saved flag and the stack are the whole first-run state. A
  // restored log can require onboarding even after a previous visit.
  createEffect(() => {
    if (state.loaded && !state.settings.onboarded && !sheets().length) open({ name: "settings", first: true });
  });
  return <div class="app">
    <Show when={state.loaded} fallback={<div style={{ flex: 1, display: "grid", "place-items": "center" }}><div style={{ "text-align": "center" }}><Spinner /><div class="muted" style={{ "margin-top": "var(--space-lg)", "font-size": "var(--text-row)" }}>{storeStatus().note ?? "Loading your log…"}</div></div></div>}>
      <div class="stack-base" ref={base}>
        <Tabs current={view} warm={["day", "fridge", "workouts", "trends", "recipes", "week", "month"]} views={{
          day: page("day", () => <Day />), week: page("week", () => <Week />), month: page("month", () => <Month />),
          fridge: page("fridge", () => <Kitchen page="fridge" />), recipes: page("recipes", () => <Kitchen page="recipes" />),
          trends: page("trends", () => <Trends />), workouts: page("workouts", () => <Workouts />), settings: page("settings", () => <SettingsPage />),
        }} />
        <Dock />
      </div>
      {/* Pushed screens stack over it; each keeps its own state (its editors, inherited from the screen beneath) while
          others sit on top. */}
      <Stack items={sheets} base={() => base} onSwipeBack={backFrom}
        create={(s, beneath: ReturnType<typeof createEditors> | undefined) => createEditors(s, () => sheets().at(-1) === s, beneath)}>
        {(s, editors) => <EditorContext.Provider value={editors}>{renderSheet(s)}</EditorContext.Provider>}
      </Stack>
      <DecisionDialogs />
      <NumberKeys />
      <Toast />
    </Show>
  </div>;
}
