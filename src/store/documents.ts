import { dateKey } from "../domain/calendar";
import { readEvent, readFood, readGoal, readRecipe, readSettings, type LogData } from "../domain/codec";
import { checkInventory } from "../domain/fridge";
import { list, uniqueIds } from "../domain/parse";
import { resolveRecipes } from "../domain/recipes";
import type { Event, Food, Recipe } from "../domain/types";
import { activeWorkout } from "../domain/workout";
import type { DocMap, Documents, Write } from "./backend";

export type Snapshot = LogData & { docs: Documents; origins: Map<string, string> };
export type Changes = Partial<LogData> & {
  deleteEvents?: string[];
  deleteFoods?: string[];
  deleteRecipes?: string[];
};

function library<T extends { id: string }>(docs: DocMap, read: (row: unknown) => T) {
  return [...docs].map(([id, doc]) => {
    const value = read(doc);
    if (id !== value.id) throw new Error("Library document id mismatch");
    return value;
  });
}

export function decode(docs: Documents): Snapshot {
  const events: Event[] = [];
  // Keep the actual document key. Recomputing it from the current timezone
  // can leave a second copy behind after travel.
  const origins = new Map<string, string>();
  for (const [key, doc] of docs.root) {
    if (key !== "goals" && !key.startsWith("day-")) continue;
    const values = key === "goals" ? list(doc.list, "goal list") : list(doc.events, "day log");
    for (const raw of values) {
      const e = key === "goals" ? readGoal(raw) : readEvent(raw);
      if (origins.has(e.id)) throw new Error("Duplicate event id in saved data");
      origins.set(e.id, key);
      events.push(e);
    }
  }
  events.sort((a, b) => a.at - b.at);
  const settings = readSettings(docs.root.get("settings") ?? {});
  const foods = library(docs.foods, readFood);
  const recipes = resolveRecipes(library(docs.recipes, readRecipe), foods);
  return { docs, origins, events, foods, recipes, settings };
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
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
    if (!same(saved.get(row.id), row)) changes.push({ collection, id: row.id, data: row });
    saved.delete(row.id);
  }
  for (const id of saved.keys()) changes.push({ collection, id, data: null });
  return changes;
}

// Goals and explicit intake decisions are unique by effective day as well as id.
function daySlot(e: Event) {
  if (e.kind === "goal") return "goal:" + e.from;
  if (e.kind === "intakeStatus") return "intake:" + dateKey(e.at);
}
function eventWrites(current: Snapshot, changes: Changes, restoring: boolean) {
  const slots = new Map<string, string>();
  const events = new Map(current.events.map(e => [e.id, e]));
  const origins = new Map(current.origins);
  const dirty = new Set<string>();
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
  for (const e of uniqueIds(changes.events ?? [], "event")) {
    const old = events.get(e.id);
    if (old && old.kind !== e.kind) throw new Error("An event id cannot change kind");
    if (same(old, e)) continue;
    remove(e.id);
    const slot = daySlot(e);
    if (slot) {
      const replaced = slots.get(slot);
      if (replaced) remove(replaced);
      slots.set(slot, e.id);
    }
    const key = e.kind === "goal" ? "goals" : "day-" + dateKey(e.at);
    dirty.add(key);
    origins.set(e.id, key);
    events.set(e.id, e);
  }
  if (!dirty.size) return [];
  const next = [...events.values()];
  activeWorkout(next);
  checkInventory(current.events, next, restoring);

  const changed = new Map<string, Event[]>([...dirty].map(key => [key, []]));
  const destinations = new Set<string>();
  for (const e of next) {
    const key = origins.get(e.id);
    if (key) {
      changed.get(key)?.push(e);
      if (current.origins.get(e.id) !== key) destinations.add(key);
    }
  }
  const writes: Write[] = [];
  for (const [id, rows] of changed) {
    rows.sort((a, b) => a.at - b.at);
    const data = { ...current.docs.root.get(id), [id === "goals" ? "list" : "events"]: rows };
    writes.push({ collection: "root", id, data: rows.length ? data : null });
  }
  // For hosts without atomic batches, write the receiving day first. A
  // destination failure must never remove the only copy of a moving event.
  return writes.sort((a, b) => Number(destinations.has(b.id)) - Number(destinations.has(a.id)));
}

// Pure planning. A broken graph, bad workout transition or negative pot
// balance fails before even the first backend write (including imports).
export function plan(current: Snapshot, changes: Changes, restoring = false) {
  const writes: Write[] = [];
  if (changes.foods || changes.recipes || changes.deleteFoods || changes.deleteRecipes) {
    const foods = merge(current.foods, changes.foods, changes.deleteFoods);
    const recipes = resolveRecipes(merge(current.recipes, changes.recipes, changes.deleteRecipes), foods);
    writes.push(...libraryWrites("foods", current.foods, foods), ...libraryWrites("recipes", current.recipes, recipes));
  }
  if (changes.events || changes.deleteEvents) writes.push(...eventWrites(current, changes, restoring));
  if (changes.settings && !same(current.settings, changes.settings)) {
    writes.push({ collection: "root", id: "settings", data: changes.settings });
  }
  return writes;
}
