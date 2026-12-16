import { createStore, reconcile } from "solid-js/store";
import { createSignal } from "solid-js";
import type { Event, Food, Recipe, Settings, GoalPeriod, Entry } from "../domain/types";
import { DEFAULT_SETTINGS } from "../domain/types";
import { dateKey } from "../domain/calc";
import { migrateEvent, migrateFood, migrateRecipe, cookPer100, recipeYield } from "../domain/entry";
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
// Saving a food also refreshes the recipes that use it (if its base is unchanged: 100 g can't become 100 servings): a recipe is a template, so it follows the food. Meals and
// cooks keep the numbers they were logged with (what was eaten doesn't change when a label is corrected).
export async function putFood(f: Food) {
  setState("foods", (l) => [...l.filter((x) => x.id !== f.id), f]); await backend.set("foods", f.id, f);
  const uses = (e: Entry) => e.src.kind === "food" && e.src.id === f.id && e.base === f.base && (e.name !== f.name || JSON.stringify(e.per) !== JSON.stringify(f.per));
  for (const r of state.recipes.filter((r) => r.ingredients.some(uses)))
    await putRecipe({ ...r, ingredients: r.ingredients.map((e) => uses(e) ? { ...e, name: f.name, base: f.base, per: { ...f.per } } : e) });
}
export async function deleteFood(id: string) { setState("foods", (l) => l.filter((x) => x.id !== id)); await backend.del("foods", id); }
// Saving a recipe refreshes the recipes that use it as an ingredient, all the way up (the dish entry keeps its grams;
// its macros per 100 g follow the recipe). `seen` stops a loop if a recipe ever ends up inside itself.
export async function putRecipe(r: Recipe, seen = new Set<string>()) {
  setState("recipes", (l) => [...l.filter((x) => x.id !== r.id), r]); await backend.set("recipes", r.id, r);
  seen.add(r.id);
  const per = cookPer100({ ingredients: r.ingredients, cookedG: recipeYield(r) });
  const uses = (e: Entry) => e.src.kind === "recipe" && e.src.id === r.id;
  for (const parent of state.recipes.filter((x) => !seen.has(x.id) && x.ingredients.some(uses)))
    await putRecipe({ ...parent, ingredients: parent.ingredients.map((e) => uses(e) ? { ...e, name: r.name, per } : e) }, seen);
}
export async function deleteRecipe(id: string) { setState("recipes", (l) => l.filter((x) => x.id !== id)); await backend.del("recipes", id); }
