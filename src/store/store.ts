import { createStore, reconcile } from "solid-js/store";
import { createSignal } from "solid-js";
import type { Event, Food, Recipe, Settings, GoalPeriod } from "../domain/types";
import { DEFAULT_SETTINGS } from "../domain/types";
import { dateKey, atHour, isDateKey } from "../domain/calc";
import { migrateEvent, migrateFood, migrateRecipe } from "../domain/entry";
import { activeWorkout, readWorkout } from "../domain/workout";
import { beginWorkout, transitionWorkout, type WorkoutAction } from "../machines/workout";
import { resolveRecipes } from "../domain/recipes";
import { claudeBackend, localBackend, type Backend, type DocMap } from "./backend";

type State = { events: Event[]; foods: Food[]; recipes: Recipe[]; settings: Settings; loaded: boolean };
const [state, setState] = createStore<State>({ events: [], foods: [], recipes: [], settings: DEFAULT_SETTINGS, loaded: false });
export { state };
export const [storeStatus, setStoreStatus] = createSignal<{ backend: string; note?: string }>({ backend: "starting" });

let backend: Backend;
let rootDocs: DocMap = new Map();

const fromRoot = (docs: DocMap) => {
  rootDocs = docs;
  const events: Event[] = [];
  for (const [id, d] of docs) if (id.startsWith("day-")) for (const e of ((d.events as Event[]) ?? [])) events.push(migrateEvent(e) as Event);
  const goals = ((docs.get("goals")?.list as GoalPeriod[]) ?? []);
  events.push(...goals);
  events.sort((a, b) => a.at - b.at);
  setState("events", reconcile(events, { key: "id" }));
  const s = docs.get("settings") as Partial<Settings> | undefined;
  setState("settings", { ...DEFAULT_SETTINGS, ...(s ?? {}) });
  setState("loaded", true);
};

export async function startStore() {
  const timer = setTimeout(() => setStoreStatus((s) => ({ ...s, note: "Still connecting to your saved data…" })), 10000);
  backend = (await claudeBackend()) ?? localBackend();
  setStoreStatus({ backend: backend.name, note: backend.name === "local" ? "Saved on this device only" : undefined });
  backend.start({
    root: (d) => { clearTimeout(timer); fromRoot(d); },
    foods: (d) => setState("foods", reconcile([...d.values()].map(migrateFood), { key: "id" })),
    recipes: (d) => setState("recipes", reconcile([...d.values()].map(migrateRecipe) as Recipe[], { key: "id" })),
    error: (m) => setStoreStatus((s) => ({ ...s, note: m })),
  });
}

// Events are bucketed by local day. Writing replaces that day's doc from current local state.
const dayEvents = (key: string) => ((rootDocs.get(`day-${key}`)?.events as Event[]) ?? []);
const writeDay = (key: string, events: Event[]) => {
  const id = `day-${key}`; const data = { events };
  rootDocs.set(id, data); fromRoot(new Map(rootDocs));
  return events.length ? backend.set("root", id, data) : backend.del("root", id);
};

export async function putEvent(e: Event) {
  if (e.kind === "goal") return putGoal(e);
  if (e.kind === "workout") {
    e = readWorkout(e);
    const active = activeWorkout(state.events);
    if (e.status !== "completed" && active && active.id !== e.id) throw new Error("Only one workout can be in progress");
  }
  const old = state.events.find((x) => x.id === e.id);
  const k = dateKey(e.at);
  if (old && old.kind !== "goal" && dateKey(old.at) !== k) await writeDay(dateKey(old.at), dayEvents(dateKey(old.at)).filter((x) => x.id !== e.id));
  const list = dayEvents(k).filter((x) => x.id !== e.id); list.push(e); list.sort((a, b) => a.at - b.at);
  await writeDay(k, list);
}
export async function deleteEvent(e: Event) {
  const k = dateKey(e.at);
  await writeDay(k, dayEvents(k).filter((x) => x.id !== e.id));
}
export async function startWorkout(name: string, at = Date.now()) {
  const session = beginWorkout(name, at);
  await putEvent(session);
  return session;
}
export async function updateWorkout(id: string, action: WorkoutAction) {
  const session = state.events.find(e => e.id === id);
  if (!session || session.kind !== "workout") throw new Error("Workout not found");
  const next = transitionWorkout(session, action);
  await putEvent(next);
  return next;
}

export async function setIntakeStatus(day: string, status: "complete" | "partial" | "auto") {
  if (!isDateKey(day)) throw new Error("Invalid intake date");
  const existing = state.events.find(e => e.kind === "intakeStatus" && dateKey(e.at) === day);
  if (status === "auto") { if (existing) await deleteEvent(existing); return; }
  await putEvent({ kind: "intakeStatus", id: existing?.id ?? "intake-" + day, at: atHour(day, 12), status });
}

async function putGoal(g: GoalPeriod) {
  // One goal per start day: a new goal set on the same day replaces that day's.
  const list = ((rootDocs.get("goals")?.list as GoalPeriod[]) ?? []).filter((x) => x.id !== g.id && x.from !== g.from).concat(g);
  rootDocs.set("goals", { list }); fromRoot(new Map(rootDocs));
  await backend.set("root", "goals", { list });
}
export async function saveSettings(patch: Partial<Settings>) {
  const s = { ...state.settings, ...patch }; setState("settings", s);
  rootDocs.set("settings", s);
  await backend.set("root", "settings", s);
}
// Validate the entire graph before the first write. Only changed templates
// need saving. Meals and cooks are historical snapshots and are never touched.
async function saveRecipes(changed: Recipe[]) {
  for (const r of changed) await backend.set("recipes", r.id, r);
}
export async function putFood(f: Food) {
  const foods = [...state.foods.filter(x => x.id !== f.id), f];
  const current = new Set(state.recipes);
  const changed = resolveRecipes(state.recipes, foods).filter(r => !current.has(r));
  await backend.set("foods", f.id, f);
  await saveRecipes(changed);
}
export async function deleteFood(id: string) { await backend.del("foods", id); }
export async function putRecipe(r: Recipe) {
  const recipes = [...state.recipes.filter(x => x.id !== r.id), r];
  const current = new Set(state.recipes);
  const changed = resolveRecipes(recipes, state.foods).filter(x => !current.has(x));
  await saveRecipes(changed);
}
export async function deleteRecipe(id: string) { await backend.del("recipes", id); }
