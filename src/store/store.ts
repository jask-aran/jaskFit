import { batch, createSignal } from "solid-js";
import { atHour, dateKey, isDateKey } from "../domain/calendar";
import { readBackup, readEntry, readEvent, readFood, readGoal, readRecipe, readSettings, type LogData } from "../domain/codec";
import { cookRemaining, reconciliationEvents, type Disposition } from "../domain/fridge";
import { bandTime, findMeal, repeatBand, type MealAt } from "../domain/meals";
import { identifier, sameJson } from "../domain/parse";
import { reviseProfile } from "../domain/profile";
import { uid } from "../domain/id";
import { DEFAULT_SETTINGS, type Cook, type Entry, type Event, type Food, type Meal, type GoalPeriod, type Recipe, type Settings, type WeighIn } from "../domain/types";
import { goalSource, type GoalSource } from "../machines/goal";
import { beginWorkout, manualWorkout, readWorkoutAction, transitionWorkout, type ManualWorkout, type WorkoutAction } from "../machines/workout";
import { messageOf } from "../services/host";
import { claudeBackend, localBackend, type Backend } from "./backend";
import { decode, plan, type Changes, type Snapshot } from "./documents";

// Publish immutable collections in one batch. Readers retain the actual
// revision they opened, even when a later snapshot edits the same record.
const [events, setEvents] = createSignal<Event[]>([]);
const [foods, setFoods] = createSignal<Food[]>([]);
const [recipes, setRecipes] = createSignal<Recipe[]>([]);
const [settings, setSettings] = createSignal<Settings>({ ...DEFAULT_SETTINGS });
const [loaded, setLoaded] = createSignal(false);
export const state: Readonly<LogData & { loaded: boolean }> = {
  get events() { return events(); },
  get foods() { return foods(); },
  get recipes() { return recipes(); },
  get settings() { return settings(); },
  get loaded() { return loaded(); },
};

type StoreStatus =
  | { phase: "loading"; backend: "starting" | Backend["name"]; note?: string }
  | { phase: "ready" | "saving"; backend: Backend["name"]; note?: string }
  | { phase: "error"; backend: "starting" | Backend["name"]; note: string };
export const [storeStatus, setStoreStatus] = createSignal<StoreStatus>({ phase: "loading", backend: "starting" });

type Session = { backend: Backend; stop: () => void; current?: Snapshot; tail: Promise<void> };
let session: Session | undefined;
let generation = 0;

function publish(next: Snapshot) {
  batch(() => {
    setEvents(next.events);
    setFoods(next.foods);
    setRecipes(next.recipes);
    setSettings(next.settings);
    setLoaded(true);
  });
}
function ready(backend: Backend) {
  setStoreStatus({ phase: "ready", backend: backend.name, note: backend.name === "local" ? "Saved on this device only" : undefined });
}

export async function startStore(provided?: Backend) {
  const version = ++generation;
  session?.stop();
  session = undefined;
  batch(() => {
    setLoaded(false);
    setEvents([]);
    setFoods([]);
    setRecipes([]);
    setSettings({ ...DEFAULT_SETTINGS });
  });
  setStoreStatus({ phase: "loading", backend: "starting" });
  const slow = setTimeout(() => {
    if (version === generation) setStoreStatus(s => ({ ...s, note: "Still connecting to your saved data…" }));
  }, 10000);
  const fail = (note: string) => {
    clearTimeout(slow);
    if (version !== generation) return;
    if (session) session.current = undefined;
    setStoreStatus({ phase: "error", backend: storeStatus().backend, note });
  };
  try {
    const backend = provided ?? await claudeBackend() ?? localBackend();
    if (version !== generation) { clearTimeout(slow); return; }
    const active: Session = { backend, stop: () => {}, tail: Promise.resolve() };
    session = active;
    setStoreStatus({ phase: "loading", backend: backend.name });
    const unsubscribe = backend.start({
      snapshot(docs) {
        if (session !== active) return;
        clearTimeout(slow);
        try {
          const current = decode(docs, active.current);
          active.current = current;
          publish(current);
          ready(backend);
        } catch (error) { fail(messageOf(error)); }
      },
      error: fail,
    });
    active.stop = () => { clearTimeout(slow); unsubscribe(); };
  } catch (e) { fail(messageOf(e)); }
}

// Serialise the entire read/plan/write cycle. Two quick actions (including
// undo, workout edits or one setting per keystroke) see each other's commits.
// A rejected write never becomes input to the next operation.
function transact<T>(prepare: (data: Snapshot) => { changes: Changes; result: T }, restoring = false) {
  const active = session;
  if (!active) return Promise.reject<T>(new Error("Storage not connected"));
  const operation = active.tail.then(async () => {
    if (session !== active || !active.current) throw new Error("Saved data is unavailable");
    const { changes, result } = prepare(active.current);
    const writes = plan(active.current, changes, { restoring, backend: active.backend.name });
    if (!writes.length) return result;
    setStoreStatus({ phase: "saving", backend: active.backend.name });
    try {
      await active.backend.commit(writes);
      if (session !== active || !active.current) throw new Error("Could not reload the saved log");
      ready(active.backend);
      return result;
    } catch (error) {
      if (session === active) setStoreStatus({ phase: "error", backend: active.backend.name, note: messageOf(error) });
      throw error;
    }
  });
  active.tail = operation.then(() => {}, () => {});
  return operation;
}

// Editors keep the actual version they opened. Check it against the latest
// snapshot inside the queue, after any previous write or subscription update.
// "absent" protects insert-only actions such as Undo after a deletion.
type Expected<T> = T | "absent";
function checkRevision<T extends { id: string }>(rows: T[], id: string, expected: Expected<T> | undefined, label: string) {
  if (expected === undefined) return;
  const saved = rows.find(r => r.id === id);
  if (expected === "absent" ? !!saved : !sameJson(saved, expected)) {
    throw new Error("This " + label + " has changed. Reopen it before saving.");
  }
}
const write = (changes: Changes) => transact(() => ({ changes, result: undefined }));
export async function putEvents(events: Event[]) { await write({ events: events.map(readEvent) }); }
export async function putEvent(event: Event, original?: Expected<Event>) {
  const next = readEvent(event);
  const expected = original && original !== "absent" ? readEvent(original) : original;
  await transact(current => {
    checkRevision(current.events, next.id, expected, next.kind);
    return { changes: { events: [next] }, result: undefined };
  });
}

// Meals save as you change them. Each change reads the meal from the latest snapshot inside the write queue, so two
// quick adds, or an add while another device saves, both land. A meal with no items left is deleted.
export function addToMeal(at: MealAt, items: Entry[], id = uid()) {
  return transact(current => {
    const before = findMeal(current.events, at);
    const after: Meal = before ? { ...before, items: [...before.items, ...items] }
      : { id: at.id ?? id, kind: "meal", at: bandTime(at.day, at.band), items };
    return { changes: { events: [readEvent(after)] }, result: after };
  });
}
// Replace items by id (null removes one). Ids not in the meal are ignored. An editor passes the items as it opened
// them: if another tab or device changed one since, the save is refused rather than overwriting it.
export function changeMealItems(mealId: string, change: Map<string, Entry | null>, opened?: Entry[]) {
  return transact(current => {
    const before = current.events.find((e): e is Meal => e.kind === "meal" && e.id === mealId);
    if (!before) { if (opened?.length) throw new Error("This meal has changed. Reopen it before saving."); return { changes: {}, result: undefined }; }
    for (const o of opened ?? []) if (!sameJson(before.items.find(i => i.id === o.id), readEntry(o))) throw new Error("This meal has changed. Reopen it before saving.");
    const items = before.items.flatMap(i => { const c = change.get(i.id); return c === null ? [] : [c ?? i]; });
    const changes: Changes = items.length ? { events: [readEvent({ ...before, items })] } : { deleteEvents: [before.id] };
    return { changes, result: items.length ? { ...before, items } : undefined };
  });
}
export const removeFromMeal = (mealId: string, ids: string[], opened?: Entry[]) => changeMealItems(mealId, new Map(ids.map(id => [id, null])), opened);
export function moveMeal(mealId: string, at: number) {
  return transact(current => {
    const before = current.events.find((e): e is Meal => e.kind === "meal" && e.id === mealId);
    return { changes: before ? { events: [readEvent({ ...before, at })] } : {}, result: undefined };
  });
}

export function repeatMealBand(day: string, name: string) {
  return transact(current => {
    const result = repeatBand(current.events, day, name);
    return { changes: result ? { events: [result] } : {}, result };
  });
}

// Compare the unedited snapshot with the latest reading at commit time.
// A draft from a second tab must not silently replace a newer measurement.
export async function saveWeighIn(value: WeighIn, original?: WeighIn) {
  const next = readEvent(value);
  if (next.kind !== "weigh") throw new Error("Expected a weigh-in");
  const day = dateKey(next.at);
  await transact(current => {
    const saved = current.events.filter(e => e.kind === "weigh" && dateKey(e.at) === day).at(-1);
    if (!sameJson(saved, original)) {
      throw new Error("This weigh-in has changed. Reopen it before saving.");
    }
    if (saved && next.id !== saved.id) throw new Error("Weigh-in id changed");
    return { changes: { events: [next] }, result: undefined };
  });
}
export async function deleteEvents(events: Event[]) {
  const expected = events.map(readEvent);
  await transact(current => {
    for (const event of expected) checkRevision(current.events, event.id, event, event.kind);
    return { changes: { deleteEvents: expected.map(e => e.id) }, result: undefined };
  });
}
export const deleteEvent = (event: Event) => deleteEvents([event]);
export async function putFood(food: Food, original?: Expected<Food>) {
  const next = readFood(food);
  const expected = original && original !== "absent" ? readFood(original) : original;
  await transact(current => {
    checkRevision(current.foods, next.id, expected, "food");
    const old = current.foods.find(f => f.id === next.id);
    if (next.barcode && old?.barcode !== next.barcode && current.foods.some(f => f.barcode === next.barcode)) {
      throw new Error("This barcode already belongs to a saved food");
    }
    return { changes: { foods: [next] }, result: undefined };
  });
}
// Recheck at the head of the write queue, in case sync or another scan
// saved a correction between a lookup and the decision to add it.
export async function saveScannedFood(food: Food) {
  const next = readFood(food);
  return transact(current => {
    const saved = current.foods.find(f => f.id === next.id || (!!next.barcode && f.barcode === next.barcode));
    return saved ? { changes: {}, result: saved } : { changes: { foods: [next] }, result: next };
  });
}
export async function deleteFood(id: string, original?: Food) {
  const key = identifier(id), expected = original && readFood(original);
  await transact(current => {
    checkRevision(current.foods, key, expected, "food");
    return { changes: { deleteFoods: [key] }, result: undefined };
  });
}
export async function putRecipe(recipe: Recipe, original?: Expected<Recipe>) {
  const next = readRecipe(recipe);
  const expected = original && original !== "absent" ? readRecipe(original) : original;
  await transact(current => {
    checkRevision(current.recipes, next.id, expected, "recipe");
    return { changes: { recipes: [next] }, result: undefined };
  });
}
export async function deleteRecipe(id: string, original?: Recipe) {
  const key = identifier(id), expected = original && readRecipe(original);
  await transact(current => {
    checkRevision(current.recipes, key, expected, "recipe");
    return { changes: { deleteRecipes: [key] }, result: undefined };
  });
}
export async function saveCook(events: Event[], recipe?: Recipe, original?: { cook?: Cook; recipe?: Recipe }) {
  const next = events.map(readEvent), template = recipe && readRecipe(recipe);
  const pot = next[0];
  if (pot?.kind !== "cook" || next.slice(1).some(e => e.kind !== "meal")) throw new Error("Expected a cook and its meals");
  const cook = original?.cook && readEvent(original.cook);
  const previous = original?.recipe && readRecipe(original.recipe);
  await transact(current => {
    if (original) {
      for (const e of next) checkRevision(current.events, e.id, e.kind === "cook" ? cook ?? "absent" : "absent", e.kind);
      // The host may have acknowledged this exact template on a prior
      // attempt before the pot write failed. Reuse it on retry.
      if (template && !sameJson(current.recipes.find(r => r.id === template.id), template)) {
        checkRevision(current.recipes, template.id, previous ?? "absent", "recipe");
      }
    }
    return { changes: { events: next, recipes: template ? [template] : undefined, batchDay: dateKey(pot.at) }, result: undefined };
  });
}

export async function reconcileCook(cook: Cook, left: number, actual: number, choice: Disposition, now = Date.now()) {
  const original = readEvent(cook);
  if (original.kind !== "cook") throw new Error("Expected a cook");
  const result = reconciliationEvents(original, left, actual, choice, now);
  const events = result.map(readEvent);
  return transact(current => {
    checkRevision(current.events, original.id, original, "cook");
    if (cookRemaining(original, current.events) !== left) {
      throw new Error("The amount left has changed. Weigh it again before saving.");
    }
    return { changes: { events, batchDay: dateKey(now) }, result };
  });
}

export async function saveGoal(input: { goal: GoalPeriod; reading?: WeighIn; original: GoalSource }) {
  const goal = readGoal(input.goal);
  const reading = input.reading && readEvent(input.reading);
  if (reading && (reading.kind !== "weigh" || dateKey(reading.at) !== goal.from)) {
    throw new Error("Invalid goal measurement");
  }
  const { original } = input;
  await transact(current => {
    const latest = goalSource(current.events, goal.from);
    if (!sameJson(latest.goal, original.goal) && !sameJson(latest.goal, goal)) {
      throw new Error("This goal has changed. Reopen it before saving.");
    }
    // A single-document host can save the measurement before the goal.
    // Recognise that identical reading on retry, preserving its photos.
    if (!sameJson(latest.weight, original.weight) && !(reading && sameJson(latest.weight, reading))) {
      throw new Error("This weigh-in has changed. Reopen the goal before saving.");
    }
    return { changes: { events: reading ? [reading, goal] : [goal] }, result: undefined };
  });
}

export function saveSettings(patch: Partial<Omit<Settings, "profileHistory">>, at = Date.now()) {
  const day = dateKey(at);
  return transact(current => {
    const next = readSettings(patch, current.settings);
    const hasPast = current.events.some(e => dateKey(e.at) < day);
    const settings = reviseProfile(current.settings, next, day, hasPast);
    return { changes: { settings }, result: undefined };
  });
}
// Save the first actual measurement and onboarding state together locally.
// A retry after a partial hosted write must not create a second observation.
export function completeOnboarding(kg?: number, at = Date.now()) {
  return transact(current => {
    const observed = current.events.some(e => e.kind === "weigh" && dateKey(e.at) <= dateKey(at));
    const events = kg === undefined || observed ? undefined
      : [readEvent({ kind: "weigh", id: uid(), at, kg, photos: [] })];
    return { changes: { settings: { ...current.settings, onboarded: true }, events }, result: undefined };
  });
}
export function setIntakeStatus(day: string, status: "complete" | "partial" | "auto") {
  return transact(current => {
    if (!isDateKey(day)) throw new Error("Invalid intake date");
    const existing = current.events.find(e => e.kind === "intakeStatus" && dateKey(e.at) === day);
    const id = existing?.id ?? "intake-" + day;
    const changes = status === "auto" ? { deleteEvents: existing ? [existing.id] : [] }
      : { events: [readEvent({ kind: "intakeStatus", id, at: atHour(day, 12), status })] };
    return { changes, result: undefined };
  });
}
export function startWorkout(name: string, at = Date.now()) {
  return transact(() => {
    const result = beginWorkout(name, at);
    return { changes: { events: [result] }, result };
  });
}
export async function recordWorkout(input: ManualWorkout) {
  const result = manualWorkout(input);
  await putEvent(result, "absent");
  return result;
}
export async function updateWorkout(id: string, action: WorkoutAction) {
  const key = identifier(id), command = readWorkoutAction(action);
  return transact(current => {
    const session = current.events.find(e => e.id === key);
    if (!session || session.kind !== "workout") throw new Error("Workout not found");
    const result = transitionWorkout(session, command);
    return { changes: { events: [result] }, result };
  });
}
export function cancelWorkout(id: string) {
  return transact(current => {
    const key = identifier(id);
    const session = current.events.find(e => e.id === key);
    if (!session || session.kind !== "workout") throw new Error("Workout not found");
    if (session.status === "completed") throw new Error("Workout is already completed");
    return { changes: { deleteEvents: [session.id] }, result: undefined };
  });
}

export function savedLog(): Readonly<LogData> {
  if (!session?.current) throw new Error("Saved data is unavailable");
  const { settings, events, foods, recipes } = session.current;
  return { settings, events, foods, recipes };
}
export function exportData() {
  const { settings, events, foods, recipes } = savedLog();
  return JSON.stringify({ version: 1, settings, events, foods, recipes }, null, 1);
}
export function importData(value: unknown) {
  return transact(current => {
    const changes = readBackup(value, current.settings);
    const result = { events: changes.events?.length ?? 0, foods: changes.foods?.length ?? 0, recipes: changes.recipes?.length ?? 0 };
    return { changes, result };
  }, true);
}
