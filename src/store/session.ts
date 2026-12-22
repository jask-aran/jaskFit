import { createMemo, createSignal, untrack } from "solid-js";
import type { LogData } from "../domain/codec";
import { DEFAULT_SETTINGS } from "../domain/types";
import { messageOf } from "../services/host";
import { claudeBackend, localBackend, type Backend } from "./backend";
import { names } from "./published";
import { decode, plan, type Changes, type Snapshot } from "./documents";

type Connection = {
  backend?: Backend;
  unsubscribe?: () => void;
  slow?: ReturnType<typeof setTimeout>;
  tail: Promise<void>;
};
type Name = Backend["name"];
type Model =
  | { phase: "loading"; backend: "starting" | Name; snapshot?: never; note?: string }
  | { phase: "ready" | "saving"; backend: Name; snapshot: Snapshot; note?: string }
  | { phase: "error"; problem: "write"; backend: Name; snapshot: Snapshot; note: string }
  | { phase: "error"; problem: "source"; backend: "starting" | Name; snapshot?: Snapshot; note: string };

function writable(model: Model) {
  return model.phase === "error" && model.problem === "source" ? undefined : model.snapshot;
}
function logView(snapshot: Snapshot): Readonly<LogData> {
  const { settings, events, foods, recipes, presets, exercises } = snapshot;
  return Object.freeze({ settings, events, foods, recipes, presets, exercises });
}
function ready(backend: Name, snapshot: Snapshot): Model {
  return { phase: "ready", backend, snapshot, note: backend === "local" ? "Saved on this device only" : undefined };
}

// A single state transition publishes both the snapshot and its access
// policy. Failed writes can be retried. A lost or corrupt source remains
// read-only until it supplies a complete, valid snapshot again.
export function createLogSession() {
  const [model, setModel] = createSignal<Model>({ phase: "loading", backend: "starting" });
  const storeStatus = createMemo(() => {
    const current = model();
    const { snapshot, ...status } = current;
    const access = !snapshot ? "unavailable" : writable(current) ? "writable" : "read-only";
    const blockedRecipes = snapshot?.blockedRecipes ?? Object.freeze([]);
    const warning = blockedRecipes.length ? "Recipe cycle affecting " + blockedRecipes.length +
      (blockedRecipes.length === 1 ? " recipe." : " recipes.") + " Saved nutrition is shown until the links are repaired." : undefined;
    const note = status.phase === "ready" && warning ? warning : status.note;
    return Object.freeze({ ...status, access, blockedRecipes, note });
  });
  const empty: LogData = { events: [], recipes: [], foods: [], presets: [], exercises: [], settings: { ...DEFAULT_SETTINGS } };
  for (const value of Object.values(empty)) Object.freeze(value);
  // Preserve the identity of unchanged collections so one status change
  // never triggers another diary, search or trend calculation.
  const data = createMemo<LogData>(() => model().snapshot ?? empty);
  const events = createMemo(() => { const all = data().events, seen = all.map(names().event); return seen.some((e, i) => e !== all[i]) ? seen : all; });
  const foods = createMemo(() => data().foods);
  const recipes = createMemo(() => data().recipes);
  const presets = createMemo(() => data().presets.map(names().preset));
  const exercises = createMemo(() => (data().exercises ?? []).filter(names().own));
  const settings = createMemo(() => data().settings);
  const loaded = createMemo(() => !!model().snapshot);
  const state = Object.freeze({
    get events() { return events(); },
    get foods() { return foods(); },
    get recipes() { return recipes(); },
    get presets() { return presets(); },
    get exercises() { return exercises(); },
    get settings() { return settings(); },
    get loaded() { return loaded(); },
  });
  let connection: Connection | undefined;

  function stopStore() {
    const old = connection;
    connection = undefined;
    clearTimeout(old?.slow);
    setModel({ phase: "loading", backend: "starting" });
    old?.unsubscribe?.();
  }

  async function startStore(provided?: Backend) {
    stopStore();
    const owner: Connection = { tail: Promise.resolve() };
    connection = owner;
    owner.slow = setTimeout(() => {
      if (connection === owner) setModel(s => ({ ...s, note: "Still connecting to your saved data…" }));
    }, 10000);
    function fail(note: string) {
      clearTimeout(owner.slow);
      if (connection !== owner) return;
      setModel(s => ({ phase: "error", problem: "source", backend: s.backend, snapshot: s.snapshot, note }));
    }
    try {
      const backend = provided ?? await claudeBackend() ?? localBackend();
      if (connection !== owner) return;
      owner.backend = backend;
      setModel({ phase: "loading", backend: backend.name });
      const stop = backend.start({
        snapshot(docs) {
          if (connection !== owner) return;
          clearTimeout(owner.slow);
          try {
            const before = untrack(model);
            const next = decode(docs, before.snapshot);
            setModel(before.phase === "saving" ? { ...before, snapshot: next } : ready(backend.name, next));
          } catch (error) { fail(messageOf(error)); }
        },
        error: fail,
      });
      // A synchronous first snapshot can itself trigger a reconnect.
      if (connection !== owner) stop();
      else owner.unsubscribe = stop;
    } catch (error) { fail(messageOf(error)); }
  }

  // Read, plan and write under one per-connection queue. Failed operations
  // never poison the queue or become input to a later operation.
  function transact<T>(prepare: (data: Readonly<LogData>) => { changes: Changes; result: T }, restoring = false) {
    const owner = connection, backend = owner?.backend;
    if (!owner || !backend) return Promise.reject<T>(new Error("Storage not connected"));
    const operation = owner.tail.then(async () => {
      const before = writable(model());
      if (connection !== owner || !before) throw new Error("Saved data is unavailable");
      const { changes, result } = prepare(logView(before));
      const writes = plan(before, changes, { restoring, backend: backend.name });
      if (!writes.length) return result;
      setModel({ phase: "saving", backend: backend.name, snapshot: before });
      try {
        await backend.commit(writes);
        if (connection !== owner) throw new Error("Could not reload the saved log");
        const next = writable(model());
        if (!next || next === before) {
          if (next) setModel({ phase: "error", problem: "source", backend: backend.name,
            snapshot: before, note: "Could not reload the saved log" });
          throw new Error("Could not reload the saved log");
        }
        setModel(ready(backend.name, next));
        return result;
      } catch (error) {
        const next = writable(model());
        if (connection === owner && next) setModel({ phase: "error", problem: "write",
          backend: backend.name, snapshot: next, note: messageOf(error) });
        throw error;
      }
    });
    owner.tail = operation.then(() => {}, () => {});
    return operation;
  }

  function savedLog(): Readonly<LogData> {
    const current = writable(model());
    if (!current) throw new Error("Saved data is unavailable");
    return logView(current);
  }
  return { state, storeStatus, startStore, stopStore, transact, savedLog };
}

export const { state, storeStatus, startStore, stopStore, transact, savedLog } = createLogSession();
