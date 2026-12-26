import { setup, assign } from "xstate";
import { addDays, dateKey, isDateKey } from "../domain/calendar";
import type { Entry, Food, Preset } from "../domain/types";
import type { CookDraft } from "./cook";
import type { Starter } from "../domain/starters";
import type { Label } from "../domain/label";

export const VIEWS = ["day", "week", "month", "fridge", "recipes", "trends", "workouts", "settings"] as const;
export type View = typeof VIEWS[number];
export type Target = "meal" | "cook" | "log" | "library";
export type SettingsPart = "you" | "body" | "weighing" | "notifications" | "display" | "exercises" | "foods" | "data" | "subscription" | "account" | "testing";
export type Sheet =
  | { name: "scan"; target?: Target; label?: { barcode?: string; name0?: string; /** Only how much is in a whole one of this food. */ sizes?: string } }
  | { name: "add"; target: "meal" | "cook"; scan?: boolean; /** The ingredient it replaces. */ swap?: string }
  | { name: "amount"; entry: Entry; target: "meal" | "cook" | "log"; editing?: boolean }
  | { name: "meal"; mealId: string }
  | { name: "meal"; at?: number; items?: Entry[] }
  | { name: "estimate" }
  | { name: "cook"; cookId: string; start?: CookDraft }
  | { name: "cook"; recipeId?: string; forMeal?: boolean; /** One still going. */ stove?: string }
  | { name: "eatCook"; cookId: string; target?: Target }
  | { name: "reconcile"; cookId: string }
  | { name: "recipe"; recipeId?: string; start?: Starter }
  | { name: "weigh" } | { name: "goals" } | { name: "settings"; first?: boolean } | { name: "settingsPart"; part: SettingsPart }
  | { name: "food"; foodId?: string; found?: Food; barcode?: string; then?: Target; name0?: string; read?: { label: Label; sure: boolean; photo?: Blob; pack?: { amt: number; unit: "g" | "ml" } }; scan?: string }
  | { name: "workout"; workoutId: string } | { name: "exercise"; workoutId?: string; planned?: string } | { name: "training" } | { name: "exercisePage"; exercise: string }
  | { name: "pastGoals" } | { name: "goalReview"; goalId: string } | { name: "endGoal" }
  | { name: "movement"; exercise: string } | { name: "template"; templateId?: string; start?: Pick<Preset, "name" | "exercises"> } | { name: "newExercise"; workoutId?: string; exercise?: string; of?: string };

type Context = { today: string; date: string; sheets: Sheet[] };
export type AppEvent =
  | { type: "VIEW"; view: View }
  | { type: "DATE"; date: string }
  | { type: "TODAY"; date: string }
  | { type: "SHIFT"; n: number }
  | { type: "OPEN"; sheet: Sheet }
  | { type: "REPLACE"; sheet: Sheet }
  | { type: "BACK" | "CLOSE" | "BACK_TO_EDITOR" };

function backToEditor(stack: Sheet[]) {
  for (let i = stack.length - 1; i >= 0; i--) {
    const { name } = stack[i];
    if (name === "meal" || name === "cook" || name === "recipe") return stack.slice(0, i + 1);
  }
  return [];
}

// The view and sheet stack are independent. Selection follows midnight
// only if the previous selection was today. Actor creation owns the clock.
export const appMachine = setup({
  types: { context: {} as Context, events: {} as AppEvent },
}).createMachine({
  id: "app",
  context: () => {
    const today = dateKey(Date.now());
    return { date: today, today, sheets: [] };
  },
  type: "parallel",
  states: {
    view: {
      initial: "day",
      on: { VIEW: VIEWS.map(v => ({ guard: ({ event }: { event: AppEvent }) => event.type === "VIEW" && event.view === v, target: "." + v })) },
      states: { day: {}, week: {}, month: {}, fridge: {}, recipes: {}, trends: {}, workouts: {}, settings: {} },
    },
    sheet: {
      on: {
        OPEN: { actions: assign({ sheets: ({ context, event }) => [...context.sheets, { ...event.sheet }] }) },
        REPLACE: { actions: assign({ sheets: ({ context, event }) => [...context.sheets.slice(0, -1), { ...event.sheet }] }) },
        BACK: { actions: assign({ sheets: ({ context }) => context.sheets.slice(0, -1) }) },
        BACK_TO_EDITOR: { actions: assign({ sheets: ({ context }) => backToEditor(context.sheets) }) },
        CLOSE: { actions: assign({ sheets: [] }) },
      },
    },
  },
  on: {
    DATE: { guard: ({ event }) => isDateKey(event.date), actions: assign({ date: ({ event }) => event.date }) },
    SHIFT: {
      guard: ({ context, event }) => Number.isInteger(event.n) && isDateKey(addDays(context.date, event.n)),
      actions: assign({ date: ({ context, event }) => addDays(context.date, event.n) }),
    },
    TODAY: {
      guard: ({ event }) => isDateKey(event.date),
      actions: assign(({ context, event }) => ({
        today: event.date, date: context.date === context.today ? event.date : context.date,
      })),
    },
  },
});
