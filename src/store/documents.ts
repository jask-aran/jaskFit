import { dateKey } from "../domain/calendar";
import { readCustomExercise, readEvent, readFood, readGoal, readPreset, readRecipe, readSettings, type LogData } from "../domain/codec";
import { checkBarcodes, checkEventBatch, daySlot } from "../domain/identity";
import { checkInventory } from "../domain/fridge";
import { list, sameJson, uniqueIds } from "../domain/parse";
import { checkRecipeChanges, resolveRecipes } from "../domain/recipes";
import type { Event, Food, Recipe } from "../domain/types";
import { activeWorkout } from "../domain/workout";
import type { Backend, DocMap, Documents, Write } from "./backend";

export type Snapshot = LogData & {
  docs: Documents;
  origins: Map<string, string>;
  blockedRecipes: readonly string[];
  rows: Map<string, Event[]>;
};
export type Changes = Partial<LogData> & {
  // Keep linked new events in one hosted document even across midnight.
  batchDay?: string;
  deleteEvents?: string[];
  deleteFoods?: string[];
  deleteRecipes?: string[];
  deletePresets?: string[];
  deleteExercises?: string[];
};

function library<T extends { id: string }>(docs: DocMap, read: (row: unknown) => T) {
  return [...docs].map(([id, doc]) => {
    const value = read(doc);
    if (id !== value.id) throw new Error("Library document id mismatch");
    return value;
  });
}

// Only freeze canonical copies made by the readers. Never freeze a caller's
// draft. This lets the store safely share unchanged rows across revisions.
function immutable<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) immutable(child);
    Object.freeze(value);
  }
  return value;
}

function logRows(docs: Documents, previous?: Snapshot) {
  if (previous && previous.docs.root === docs.root) {
    return { rows: previous.rows, events: previous.events, origins: previous.origins };
  }
  const rows = new Map<string, Event[]>();
  let changed = false;
  for (const [key, doc] of docs.root) {
    if (key !== "goals" && !key.startsWith("day-")) continue;
    const cached = previous?.docs.root.get(key) === doc ? previous.rows.get(key) : undefined;
    if (cached) { rows.set(key, cached); continue; }
    changed = true;
    const entries = key === "goals" ? list(doc.list, "goal list").map(readGoal) : list(doc.events, "day log").map(readEvent);
    rows.set(key, immutable(entries));
  }
  if (!changed && previous && rows.size === previous.rows.size) {
    return { rows: previous.rows, events: previous.events, origins: previous.origins };
  }

  // Keep actual document keys across timezone changes.
  const events: Event[] = [];
  const origins = new Map<string, string>();
  for (const [key, entries] of rows) for (const e of entries) {
    if (origins.has(e.id)) throw new Error("Duplicate event id in saved data");
    origins.set(e.id, key);
    events.push(e);
  }
  activeWorkout(events);
  events.sort((a, b) => a.at - b.at);
  Object.freeze(events);
  return { rows, events, origins };
}

export function decode(docs: Documents, previous?: Snapshot): Snapshot {
  const log = logRows(docs, previous);
  const raw = docs.root.get("settings");
  const settings = previous && previous.docs.root.get("settings") === raw
    ? previous.settings : immutable(readSettings(raw ?? {}));
  const foods = previous && previous.docs.foods === docs.foods
    ? previous.foods : immutable(library(docs.foods, readFood));
  const { recipes, blockedRecipes } = previous && previous.docs.recipes === docs.recipes && foods === previous.foods
    ? previous : immutable(resolveRecipes(library(docs.recipes, readRecipe), foods));
  // Saved workouts are one small document beside settings: a list nobody edits from two devices at once.
  const rawPresets = docs.root.get("presets");
  const presets = previous && previous.docs.root.get("presets") === rawPresets
    ? previous.presets : immutable(uniqueIds(list(rawPresets?.list ?? [], "presets").map(readPreset), "preset"));
  // Exercises you added: one more small document beside presets. Older apps don't read it and leave it alone.
  const rawEx = docs.root.get("exercises");
  const exercises = previous && previous.docs.root.get("exercises") === rawEx
    ? previous.exercises : immutable(uniqueIds(list(rawEx?.list ?? [], "exercises").map(readCustomExercise), "exercise"));
  return { docs, ...log, settings, foods, recipes, blockedRecipes, presets, exercises };
}

function merge<T extends { id: string }>(base: T[], added: T[] = [], removed: string[] = []) {
  const map = new Map(base.map(row => [row.id, row]));
  for (const id of removed) map.delete(id);
  for (const row of added) map.set(row.id, row);
  return [...map.values()];
}
function libraryWrites(collection: "foods" | "recipes", before: (Food | Recipe)[], after: (Food | Recipe)[]) {
  const saved = new Map(before.map(row => [row.id, row]));
  const changes: Write[] = [];
  for (const row of after) {
    if (!sameJson(saved.get(row.id), row)) changes.push({ collection, id: row.id, data: row });
    saved.delete(row.id);
  }
  for (const id of saved.keys()) changes.push({ collection, id, data: null });
  return changes;
}

type PlanOptions = { restoring?: boolean; backend?: Backend["name"] };
function eventWrites(current: Snapshot, changes: Changes, options: PlanOptions) {
  const slots = new Map<string, string>();
  const events = new Map(current.events.map(e => [e.id, e]));
  const origins = new Map(current.origins);
  const dirty = new Set<string>();
  // A linked save can append a portion to a meal which has moved since
  // it was created. Its original host document anchors the whole batch.
  let batchKey: string | undefined;
  if (options.backend === "claude-db" && changes.batchDay) {
    const existing = new Set(changes.events?.map(e => current.origins.get(e.id)).filter(Boolean));
    if (existing.size > 1 || existing.has("goals")) throw new Error("Cannot save linked events across documents");
    batchKey = existing.values().next().value ?? "day-" + changes.batchDay;
  }
  for (const e of events.values()) {
    const slot = daySlot(e);
    if (slot) slots.set(slot, e.id);
  }
  function remove(id: string) {
    const old = events.get(id);
    if (!old) return;
    const key = origins.get(id);
    if (key) dirty.add(key);
    const slot = daySlot(old);
    if (slot) slots.delete(slot);
    events.delete(id);
    origins.delete(id);
  }
  for (const id of changes.deleteEvents ?? []) remove(id);
  const incoming = checkEventBatch(uniqueIds(changes.events ?? [], "event"));
  if (options.restoring) {
    for (const e of incoming) {
      const slot = daySlot(e);
      const owner = slot && slots.get(slot);
      if (owner && owner !== e.id) throw new Error("A saved decision already exists for " + slot);
    }
  }
  for (const e of incoming) {
    const old = events.get(e.id);
    if (old && old.kind !== e.kind) throw new Error("An event id cannot change kind");
    if (old?.kind === "workout" && e.kind === "workout" && old.status === "completed" && e.status !== "completed") {
      throw new Error("Cannot reopen a completed workout");
    }
    if (sameJson(old, e)) continue;
    remove(e.id);
    const slot = daySlot(e);
    if (slot) {
      const replaced = slots.get(slot);
      if (replaced) remove(replaced);
      slots.set(slot, e.id);
    }
    // The host cannot atomically move a record across documents. Keep
    // its original storage key on edit. Every diary date comes from e.at.
    // New records and atomic local moves still use a local-day bucket.
    const original = options.backend === "claude-db" ? current.origins.get(e.id) : undefined;
    const key = original ?? (e.kind === "goal" ? "goals" : batchKey ?? "day-" + dateKey(e.at));
    dirty.add(key);
    origins.set(e.id, key);
    events.set(e.id, e);
  }
  if (!dirty.size) return [];
  const next = [...events.values()];
  activeWorkout(next);
  checkInventory(current.events, next, options.restoring);

  const changed = new Map<string, Event[]>([...dirty].map(key => [key, []]));
  for (const e of next) {
    const key = origins.get(e.id);
    if (key) changed.get(key)?.push(e);
  }
  const writes: Write[] = [];
  for (const [id, rows] of changed) {
    rows.sort((a, b) => a.at - b.at);
    const data = { ...current.docs.root.get(id), [id === "goals" ? "list" : "events"]: rows };
    writes.push({ collection: "root", id, data: rows.length ? data : null });
  }
  return writes;
}

// Pure planning. A broken graph, bad workout transition or negative pot
// balance fails before even the first backend write (including imports).
export function plan(current: Snapshot, changes: Changes, options: PlanOptions = {}) {
  const writes: Write[] = [];
  if (changes.foods || changes.recipes || changes.deleteFoods || changes.deleteRecipes) {
    const foods = merge(current.foods, changes.foods, changes.deleteFoods);
    if (changes.foods) checkBarcodes(foods, current.foods);
    const graph = resolveRecipes(merge(current.recipes, changes.recipes, changes.deleteRecipes), foods);
    checkRecipeChanges(current, graph);
    writes.push(...libraryWrites("foods", current.foods, foods), ...libraryWrites("recipes", current.recipes, graph.recipes));
  }
  if (changes.events || changes.deleteEvents) writes.push(...eventWrites(current, changes, options));
  if (changes.presets || changes.deletePresets) {
    const next = merge(current.presets, changes.presets, changes.deletePresets);
    if (!sameJson(next, current.presets)) writes.push({ collection: "root", id: "presets", data: next.length ? { list: next } : null });
  }
  if (changes.exercises || changes.deleteExercises) {
    const next = merge(current.exercises ?? [], changes.exercises, changes.deleteExercises);
    if (!sameJson(next, current.exercises ?? [])) writes.push({ collection: "root", id: "exercises", data: next.length ? { list: next } : null });
  }
  if (changes.settings && !sameJson(current.settings, changes.settings)) {
    writes.push({ collection: "root", id: "settings", data: changes.settings });
  }
  return writes;
}
