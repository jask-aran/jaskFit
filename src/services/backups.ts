// Before this version writes anything, the phone keeps an exact copy of the saved log (the cal.v1 text as it was),
// once per data version. The phone holds the only copy of the log, so an update that changes what's stored must be
// able to go back. The copy lives in IndexedDB, outside the localStorage quota the log itself uses.
const DB = "jaskfit-backups", TABLE = "backups", LOG = "cal.v1";
export const DATA_VERSION = 2;
const DONE = "jf.backup.v" + DATA_VERSION;

export type Backup = { key: string; at: number; version: number; raw: string };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error("Backup storage is unavailable on this device"));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(TABLE, { keyPath: "key" });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}
async function run<T>(mode: IDBTransactionMode, f: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(TABLE, mode), req = f(tx.objectStore(TABLE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("Backup storage was interrupted"));
    });
  } finally { db.close(); }
}

// Call before the store starts: the read is synchronous, so the copy is the log exactly as the last version left it.
export function keepBackup(): Promise<void> {
  let raw: string | null = null;
  try { if (localStorage.getItem(DONE)) return Promise.resolve(); raw = localStorage.getItem(LOG); } catch { return Promise.resolve(); }
  if (raw === null) { try { localStorage.setItem(DONE, String(Date.now())); } catch { /* best effort */ } return Promise.resolve(); }
  const at = Date.now(), backup: Backup = { key: `v${DATA_VERSION}-${at}`, at, version: DATA_VERSION, raw };
  return run("readwrite", s => s.put(backup)).then(() => { localStorage.setItem(DONE, String(at)); }).catch(() => { /* tries again next launch */ });
}
export const listBackups = () => run<Backup[]>("readonly", s => s.getAll() as IDBRequest<Backup[]>).then(b => b.sort((x, y) => y.at - x.at)).catch(() => [] as Backup[]);
// Put the copy back exactly as it was and start again. Everything saved since the copy is replaced, so the caller asks first.
export function restoreBackup(b: Backup) {
  localStorage.setItem(LOG, b.raw);
  location.reload();
}
