// Storage backends behind one small interface, so the app can move to other infra by swapping this file.
// Layout (per viewer, private):
//   <root>/settings              Settings
//   <root>/goals                 { list: GoalPeriod[] }        append-only
//   <root>/day-YYYY-MM-DD        { events: Event[] }           one doc per day (event log, bucketed)
//   <root>/lib → foods/<id>, recipes/<id>
export type DocMap = Map<string, Record<string, unknown>>;
export interface Backend {
  name: string;
  start(on: { root: (docs: DocMap) => void; foods: (docs: DocMap) => void; recipes: (docs: DocMap) => void; error: (msg: string) => void }): void;
  set(kind: "root" | "foods" | "recipes", id: string, data: Record<string, unknown>): Promise<void>;
  del(kind: "root" | "foods" | "recipes", id: string): Promise<void>;
}

declare global { interface Window { claude?: { use(name: string): Promise<any> } } }

export async function claudeBackend(): Promise<Backend | null> {
  if (!window.claude?.use) return null;
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), 8000));
  const [db, user] = await Promise.race([Promise.all([window.claude.use("db"), window.claude.use("user")]), timeout.then(() => [null, null])]) as any[];
  if (!db || !user) return null;
  const id = await user.id();
  if (!id) return null;
  const root = db.collection(`data/users/${id}`);
  const lib = db.doc(`data/users/${id}/lib`);
  const cols = { root, foods: lib.collection("foods"), recipes: lib.collection("recipes") } as const;
  // One write at a time per document: chain writes per path.
  const chains = new Map<string, Promise<void>>();
  const queue = (path: string, fn: () => Promise<void>) => { const p = (chains.get(path) ?? Promise.resolve()).catch(() => {}).then(fn); chains.set(path, p); return p; };
  const toMap = (snap: any): DocMap => new Map(snap.docs.map((d: any) => [d.id, structuredClone(d.data())]));
  return {
    name: "claude-db",
    start(on) {
      for (const k of ["root", "foods", "recipes"] as const) cols[k].onSnapshot((s: any) => on[k](toMap(s)), (e: any) => on.error(e?.message ?? "Storage error"));
    },
    set: (k, docId, data) => queue(`${k}/${docId}`, () => cols[k].doc(docId).set(JSON.parse(JSON.stringify(data)))),
    del: (k, docId) => queue(`${k}/${docId}`, () => cols[k].doc(docId).delete()),
  };
}

// Fallback for previews and local dev: same layout in localStorage.
export function localBackend(): Backend {
  const KEY = "cal.v1";
  const read = (): Record<string, Record<string, Record<string, unknown>>> => { try { return JSON.parse(localStorage.getItem(KEY) || "") } catch { return { root: {}, foods: {}, recipes: {} }; } };
  let mem = read(); for (const k of ["root", "foods", "recipes"]) mem[k] ??= {};
  let listeners: Parameters<Backend["start"]>[0] | undefined;
  const emit = () => { if (!listeners) return; for (const k of ["root", "foods", "recipes"] as const) listeners[k](new Map(Object.entries(mem[k]))); };
  // A failed save (storage full) throws, so the caller's toast or the global handler says so instead of pretending.
  const save = () => localStorage.setItem(KEY, JSON.stringify(mem));
  return {
    name: "local",
    start(on) { listeners = on; emit(); },
    async set(k, id, data) { mem[k][id] = JSON.parse(JSON.stringify(data)); save(); emit(); },
    async del(k, id) { delete mem[k][id]; save(); emit(); },
  };
}
