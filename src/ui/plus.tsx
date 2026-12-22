import { CookingPot, BookOpen, Apple, Dumbbell, Plus, Scale, ScanBarcode, Target as TargetIcon, UtensilsCrossed } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { state } from "../store/store";
import { activeGoal, diary, weightTrend } from "../store/derived";
import { addDays, byRecent, dateKey, findMeal, fridge, parseKey } from "../domain/calc";
import { macrosOf } from "../domain/entry";
import { portionG, potEntry } from "../domain/amount";
import { dueIn, sourceKey, usualAt } from "../domain/quick";
import { sameName } from "../domain/exercises";
import { workouts } from "../domain/workout";
import type { Entry, Preset, Workout } from "../domain/types";
import { date, E, logTime, open, today, unit, view } from "../ctx";
import { addNow, eatPortion } from "../sheets/oneTap";
import { mealAtTime } from "../sheets/mealDraft";
import { begin, current } from "../workout/start";
import { Ring, type MenuItem } from "./food";

// The plus: what you'd most likely add from the page you're on, at this time of day. A row led by a macro ring adds
// it there and then, with Undo; any other row opens a page.
export function plusItems(): MenuItem[] {
  const v = view(), onDay = v === "day", at = onDay ? logTime() : Date.now(), to = mealAtTime(at), isToday = to.day === today();
  const lib = { foods: state.foods, recipes: state.recipes, events: state.events };
  const kcal = (e: Entry) => `${E(macrosOf(e).kcal)} ${unit()}`;
  const row = (label: string, icon: MenuItem["icon"], run: () => void, detail?: string): MenuItem => ({ label, icon, run, detail });

  const food = () => { const d = diary().day(to.day), left = d.target && d.target.kcal - d.total.kcal;
    return row(`Add to ${to.band}`, <Apple />, () => { open({ name: "meal", at }); open({ name: "add", target: "meal" }); },
      !isToday ? parseKey(to.day).toLocaleDateString("en-AU", { weekday: "short" }) : left && left > 0 ? `${E(left)} left` : undefined); };
  // Straight to the barcode camera, for the same meal as Add to.
  const scan = () => row("Scan food", <ScanBarcode />, () => { open({ name: "meal", at }); open({ name: "add", target: "meal", scan: true }); });
  // Had here at least twice lately and not in this meal yet.
  const usual = () => usualAt(lib, to, new Set((findMeal(state.events, to)?.items ?? []).map(sourceKey)), 2).slice(0, 1)
    .map(e => row(e.name, <Ring m={macrosOf(e)} plus />, () => { haptic("confirm"); void addNow(e, at); }, kcal(e)));
  // The oldest pot that still has a portion in it, and was cooked by then.
  const pot = () => { const p = fridge(state.events).filter(x => { const g = portionG(x.cook, state.recipes); return g && x.left >= g - 1e-6 && x.cook.at <= at; }).at(-1); if (!p) return [];
    const e = potEntry(p.cook, lib); return [row(`Eat ${p.cook.name}`, <Ring m={macrosOf(e)} plus />, () => { haptic("confirm"); void eatPortion(p.cook, at); }, p.ageDays >= 4 ? `${p.ageDays} days old` : kcal(e))]; };
  const weigh = () => row("Weigh in", <Scale />, () => open({ name: "weigh" }), weightTrend().length ? `${weightTrend().at(-1)!.trend.toFixed(1)} kg` : undefined);
  const weighed = () => state.events.some(e => e.kind === "weigh" && dateKey(e.at) === (onDay ? date() : today()));

  const doneToday = (p: Preset) => workouts(state.events).some(w => sameName(w.name, p.name) && dateKey(w.at) === today());
  // Next first: one you've done today is due again next week.
  const next = () => state.presets.map(p => { const d = dueIn(p, today()); return { p, d: d === 0 && doneToday(p) ? 7 : d }; }).sort((a, b) => a.d - b.d || a.p.name.localeCompare(b.p.name));
  const start = ({ p, d }: { p: Preset; d: number }) => row(`Start ${p.name}`, <Dumbbell />, () => { haptic("confirm"); begin(p); },
    !p.days?.length || d === 7 ? undefined : d === 0 ? "Today" : d === 1 ? "Tomorrow" : parseKey(addDays(today(), d)).toLocaleDateString("en-AU", { weekday: "short" }));
  const dueToday = () => current() ? [] : next().filter(x => x.d === 0).slice(0, 1).map(start);

  // With nothing saved, the workouts you've done lately, the longest ago first: the one whose turn it is.
  const repeats = () => { const seen = new Map<string, Workout>();
    for (const w of workouts(state.events).filter(w => w.status === "completed" && w.sets.length).sort((a, b) => b.at - a.at)) if (seen.size < 3 && !seen.has(w.name.toLowerCase())) seen.set(w.name.toLowerCase(), w);
    return [...seen.values()].reverse().slice(0, 2).map(w => row(`Start ${w.name}`, <Dumbbell />, () => { haptic("confirm"); begin(w); }, new Date(w.at).toLocaleDateString("en-AU", dateKey(w.at) > addDays(today(), -7) ? { weekday: "short" } : { day: "numeric", month: "short" }))); };

  const cook = () => row("Cook something", <CookingPot />, () => open({ name: "cook" }));
  // The recipe you last used that isn't already in the fridge.
  const cookAgain = () => { const inFridge = new Set(fridge(state.events).map(x => x.cook.recipeId)), cooked = new Set(state.events.map(e => e.kind === "cook" ? e.recipeId : undefined));
    return state.recipes.filter(r => cooked.has(r.id) && !inFridge.has(r.id)).sort(byRecent(state.events)).slice(0, 1).map(r => row(`Cook ${r.name}`, <CookingPot />, () => open({ name: "cook", recipeId: r.id }))); };

  switch (v) {
    case "workouts": { const w = current();
      return w ? [row("Add exercise", <Plus />, () => open({ name: "exercise", workoutId: w.id }), w.name), food(), scan()]
        : [...(state.presets.length ? next().slice(0, 3).map(start) : repeats()), row("Empty workout", <Plus />, () => begin()), row("New exercise", <Dumbbell />, () => open({ name: "newExercise" })), food(), scan()]; }
    case "trends": return [weigh(), ...(activeGoal(today()) ? [] : [row("Set a goal", <TargetIcon />, () => open({ name: "goals" }))]), ...dueToday(), food(), scan()];
    case "fridge": return [cook(), ...cookAgain(), ...pot(), food(), scan()];
    case "recipes": return [row("New recipe", <BookOpen />, () => open({ name: "recipe" })), ...cookAgain(), cook(), food(), scan()];
    case "foods": return [row("Scan into kitchen", <ScanBarcode />, () => open({ name: "scan", target: "library" })), row("Custom ingredient", <UtensilsCrossed />, () => open({ name: "food" })), food(), scan()];
    default: return [food(), scan(), ...usual(), ...pot(), ...(weighed() ? [] : [weigh()]), ...(isToday ? dueToday() : [])];
  }
}
