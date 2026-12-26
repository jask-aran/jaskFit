/* What sync knows about each record, and what it has yet to do. It can be rebuilt from the server, so losing it costs a
   full read and nothing else. */
export type Known = { s: string; h: string | null };
export type SyncMeta = { cursor: number; tag: string; records: Record<string, Known>; held: string[]; photos: Record<string, 1> };
const uniqueTag = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz"[b % 46]).join("");
export const blank = (): SyncMeta => ({ cursor: 0, tag: uniqueTag(), records: {}, held: [], photos: {} });
let memory: SyncMeta | undefined;
const db = () => new Promise<IDBDatabase>((resolve, reject) => { const q = indexedDB.open("jaskfit-sync", 1); q.onupgradeneeded = () => q.result.createObjectStore("kv"); q.onsuccess = () => resolve(q.result); q.onerror = () => reject(q.error); });
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db(); try { return await new Promise((resolve, reject) => { const tx = d.transaction("kv", mode), q = f(tx.objectStore("kv")); tx.oncomplete = () => resolve(q.result); tx.onabort = () => reject(tx.error); }); } finally { d.close(); }
}
export async function readMeta(): Promise<SyncMeta> { if (!globalThis.indexedDB) return structuredClone(memory ??= blank()); const v = await run<SyncMeta | undefined>("readonly", s => s.get("meta")); return v?.records ? v : blank(); }
export async function writeMeta(m: SyncMeta, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!globalThis.indexedDB) { memory = structuredClone(m); return; }
  // Opening IndexedDB can finish after sign-out has already cleared the previous session.
  await run("readwrite", s => { signal.throwIfAborted(); return s.put(m, "meta"); });
}
export async function dropMeta() { memory = undefined; if (globalThis.indexedDB) await run("readwrite", s => s.delete("meta") as IDBRequest<undefined>); }
