import * as food from "./food";
import * as kitchen from "./kitchen";
import * as goals from "./goals";
import * as training from "./training";
import { settings, settingsPart, settingsTab } from "./settings";
import { trends } from "./trends";
import type { Sheet, View } from "../machines/app";
import type { Contract } from "./contract";

/* Every screen there is, tab or pushed. A new one doesn't compile until it has a contract. */
export const TABS = { day: food.day, week: food.week, month: food.month, fridge: kitchen.fridge, recipes: kitchen.recipes, trends, workouts: training.workouts, settings: settingsTab } satisfies Record<View, () => Contract>;
export const PUSHED = {
  scan: food.scan, add: food.add, amount: food.amount, meal: food.meal, estimate: food.estimate, cook: food.cook, eatCook: kitchen.eatCook, reconcile: kitchen.reconcile, recipe: food.recipe, weigh: food.weigh, food: food.food,
  goals: goals.goals, pastGoals: goals.pastGoals, goalReview: goals.goalReview, endGoal: goals.endGoal, settings, settingsPart,
  workout: training.workout, template: training.template, exercise: training.exercise, training: training.training, exercisePage: training.exercisePage, movement: training.movement, newExercise: training.newExercise,
} satisfies { [N in Sheet["name"]]: (s: Extract<Sheet, { name: N }>) => Contract };
