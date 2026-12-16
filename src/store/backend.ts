import { identifier, list, record, sameJson } from "../domain/parse";
import { member, messageOf, method } from "../services/host";

// Documents retain the existing cal.v1 layout on both backends.
const collections = ["root", "foods", "recipes"] as const;
type Collection = typeof collections[number];
export type DocMap = Map<string, Record<string, unknown>>;
export type Documents = Record<Collection, DocMap>;
export type Write = { collection: Collection; id: string; data: Record<string, unknown> | null };
type Listener = { snapshot: (docs: Documents) => void; error: (message: string) => void };
// Snapshot identity is meaningful. Replace changed documents and maps,
// including when a remote subscription delivers an update.
export interface Backend {
  name: "claude-db" | "local";
  start(on: Listener): () => void;
  commit(changes: Write[]): Promise<void>;
}

const empty = (): Documents => ({ root: new Map(), foods: new Map(), recipes: new Map() });
function apply(docs: Documents, changes: Write[]): Documents {
  const result = { ...docs };
  for (const { collection, id, data } of changes) {
    if (result[collection] === docs[collection]) result[collection] = new Map(docs[collection]);
    if (data === null) result[collection].delete(id);
    // A store method may return its new record to the caller. Keep that
    // caller's reference out of the next persistent document snapshot.
    else result[collection].set(id, structuredClone(data));
  }
  return result;
}

const KEY = "cal.v1";
function localDocuments(raw: string | null) {
  const docs = empty();
  if (raw === null) return docs;
  const data = record(JSON.parse(raw), "local storage");
  if (!collections.some(k => k in data)) throw new Error("Unrecognised local log");
  for (const k of collections) {
    if (data[k] === undefined) continue;
    for (const [id, doc] of Object.entries(record(data[k], k))) docs[k].set(identifier(id), record(doc, id));
  }
  return docs;
}

export function localBackend(): Backend {
  let docs = empty();
  let raw: string | null = null;
  let listener: Listener | undefined;
  function reload() {
    const current = localStorage.getItem(KEY);
    const next = localDocuments(current);
    listener?.snapshot(next);
    docs = next;
    raw = current;
  }
  return {
    name: "local",
    start(on) {
      listener = on;
      reload();
      const sync = (event: StorageEvent) => {
        if (event.key !== null && event.key !== KEY) return;
        try { reload(); } catch (e) { on.error(messageOf(e)); }
      };
      window.addEventListener?.("storage", sync);
      return () => { window.removeEventListener?.("storage", sync); listener = undefined; };
    },
    async commit(changes) {
      // Capture the exact revision used for planning before waiting for
      // another tab. A storage event can arrive while the lock is queued.
      const basedOn = raw, owner = listener;
      function save() {
        if (!owner || listener !== owner) throw new Error("Storage not connected");
        const latest = localStorage.getItem(KEY);
        if (latest !== basedOn || raw !== basedOn) {
          if (latest !== raw) reload();
          throw new Error("Data changed in another tab. Check the current log and retry.");
        }
        const next = apply(docs, changes);
        const encoded = JSON.stringify(Object.fromEntries(collections.map(k => [k, Object.fromEntries(next[k])])));
        // Quota errors leave both snapshots untouched. Related edits,
        // including moving a meal across midnight, land in one write.
        localStorage.setItem(KEY, encoded);
        raw = encoded;
        docs = next;
        owner.snapshot(docs);
      }
      // The Web Locks API serialises the compare-and-write across tabs.
      // Older WebViews still get the last-moment revision check.
      const locks = window.navigator?.locks;
      if (locks) await locks.request(KEY, save);
      else save();
    },
  };
}

function remoteDocuments(snap: unknown, previous: DocMap): DocMap {
  const docs = new Map<string, Record<string, unknown>>();
  let changed = false;
  for (const d of list(member(snap, "docs"), "snapshot documents")) {
    const id = identifier(member(d, "id"));
    if (docs.has(id)) throw new Error("Duplicate document id");
    const value = record(method(d, "data")(), "document data");
    const old = previous.get(id);
    if (old && sameJson(old, value)) docs.set(id, old);
    else {
      changed = true;
      docs.set(id, structuredClone(value));
    }
  }
  return !changed && previous.size === docs.size ? previous : docs;
}

type Subscription = {
  on: Listener;
  docs: Documents;
  ready: Set<Collection>;
  phase: "receiving" | "writing";
};

export async function claudeBackend(): Promise<Backend | null> {
  const host = window.claude;
  if (!host?.use) return null;
  const connect = async () => {
    const [db, user] = await Promise.all([host.use("db"), host.use("user")]);
    if (!db && !user) return null;
    const path = "data/users/" + identifier(await method(user, "id")());
    const lib = method(db, "doc")(path + "/lib");
    return {
      root: method(db, "collection")(path),
      foods: method(lib, "collection")("foods"),
      recipes: method(lib, "collection")("recipes"),
    };
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Saved data connection timed out. Reopen to retry.")), 10000);
  });
  const cols = await Promise.race([connect(), timeout]).finally(() => clearTimeout(timer));
  if (!cols) return null;

  let active: Subscription | undefined;
  function emit(s: Subscription) {
    if (s === active && s.phase === "receiving" && s.ready.size === collections.length) s.on.snapshot(s.docs);
  }
  return {
    name: "claude-db",
    start(on) {
      const s: Subscription = { on, docs: empty(), ready: new Set(), phase: "receiving" };
      active = s;
      const stops: (() => void)[] = [];
      const stop = () => {
        if (active === s) active = undefined;
        for (const unsubscribe of stops.splice(0)) unsubscribe();
      };
      try {
        for (const k of collections) {
          const fail = (error: unknown) => {
            if (s !== active) return;
            // Only a snapshot from this collection can make it current again.
            s.ready.delete(k);
            on.error(messageOf(error));
          };
          const unsubscribe = method(cols[k], "onSnapshot")((snap: unknown) => {
            if (s !== active) return;
            try {
              s.docs = { ...s.docs, [k]: remoteDocuments(snap, s.docs[k]) };
              s.ready.add(k);
              emit(s);
            } catch (error) { fail(error); }
          }, fail);
          if (typeof unsubscribe === "function") stops.push(() => unsubscribe());
        }
      } catch (e) { stop(); throw e; }
      return stop;
    },
    async commit(changes) {
      const s = active;
      if (!s) throw new Error("Storage not connected");
      if (s.phase === "writing") throw new Error("A save is already in progress");
      const planned = s.docs;
      s.phase = "writing";
      let saved = 0;
      try {
        for (const { collection, id, data } of changes) {
          if (s !== active || s.ready.size !== collections.length) throw new Error("Storage not connected");
          const before = planned[collection].get(id);
          if (s.docs[collection].get(id) !== before) throw new Error("Saved data changed. Check the current log and retry.");
          const ref = method(cols[collection], "doc")(id);
          const wire: Write["data"] = data === null ? null : JSON.parse(JSON.stringify(data));
          try {
            if (wire === null) await method(ref, "delete")();
            else await method(ref, "set")(wire);
          } catch (error) {
            // Some hosts echo pending writes before they acknowledge them.
            // Roll back just that echo and keep concurrent updates elsewhere.
            const echoed = s.docs[collection].get(id) ?? null;
            if (sameJson(echoed, wire)) s.docs = apply(s.docs, [{ collection, id, data: before ?? null }]);
            throw error;
          }
          saved++;
          const received = s.docs[collection].get(id);
          if (received === before) s.docs = apply(s.docs, [{ collection, id, data: wire }]);
          else if (!sameJson(received ?? null, wire)) throw new Error("Saved data changed during the write. Check the current log.");
        }
      } catch (error) {
        if (!saved || saved === changes.length) throw error;
        throw new Error("Only " + saved + " of " + changes.length + " documents saved. " + messageOf(error));
      } finally {
        s.phase = "receiving";
        emit(s);
      }
    },
  };
}
