// One machine for navigation: a view region (day/week/month, fridge, recipes, trends) and a sheet stack on top.
// Every state is reachable from a fixture (see tests/), which is what the screenshot loop walks.
import { setup, assign } from "xstate";
import { dateKey } from "../domain/calc";

export type Target = "meal" | "cook" | "log" | "library"; // add to the open meal, to the open cook, or log straight away as its own meal
export type Sheet =
  | { name: "scan"; target?: Target } | { name: "add"; target: "meal" | "cook" }
  | { name: "meal"; mealId?: string; keep?: boolean; at?: number }
  | { name: "cook"; cookId?: string; recipeId?: string; forMeal?: boolean } | { name: "eatCook"; cookId: string; target?: Target } | { name: "reconcile"; cookId: string }
  | { name: "recipe"; recipeId?: string } | { name: "weigh" } | { name: "goals" } | { name: "settings"; first?: boolean } | { name: "food"; foodId?: string; barcode?: string; then?: Target; name0?: string };

export type AppEvent =
  | { type: "VIEW"; view: "day" | "week" | "month" | "fridge" | "recipes" | "trends" | "settings" } | { type: "DATE"; date: string } | { type: "SHIFT"; n: number }
  | { type: "OPEN"; sheet: Sheet } | { type: "REPLACE"; sheet: Sheet } | { type: "BACK" } | { type: "CLOSE" };

export const appMachine = setup({
  types: { context: {} as { date: string; sheets: Sheet[] }, events: {} as AppEvent },
}).createMachine({
  id: "app",
  context: { date: dateKey(Date.now()), sheets: [] },
  type: "parallel",
  states: {
    view: {
      initial: "day",
      on: { VIEW: (["day", "week", "month", "fridge", "recipes", "trends", "settings"] as const).map((v) => ({ guard: ({ event }: { event: AppEvent }) => event.type === "VIEW" && event.view === v, target: `.${v}` })) },
      states: { day: {}, week: {}, month: {}, fridge: {}, recipes: {}, trends: {}, settings: {} },
    },
    sheet: {
      on: {
        OPEN: { actions: assign({ sheets: ({ context, event }) => [...context.sheets, event.sheet] }) },
        REPLACE: { actions: assign({ sheets: ({ context, event }) => [...context.sheets.slice(0, -1), event.sheet] }) },
        BACK: { actions: assign({ sheets: ({ context }) => context.sheets.slice(0, -1) }) },
        CLOSE: { actions: assign({ sheets: [] }) },
      },
    },
  },
  on: {
    DATE: { actions: assign({ date: ({ event }) => event.date }) },
    SHIFT: { actions: assign({ date: ({ context, event }) => { const d = new Date(context.date + "T12:00"); d.setDate(d.getDate() + event.n); return dateKey(d); } }) },
  },
});
