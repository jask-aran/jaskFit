import type { LogData } from "../domain/codec";
import { readBackup } from "../domain/codec";
import type { Changes } from "../store/documents";
import { savedLog, storeStatus, transact } from "../store/session";
import { accountCrypto, type WireRecord } from "./accountCrypto.js";
import { keepPhoto, resolvePhoto } from "./photos";
import { blank, readMeta, writeMeta, type SyncMeta } from "./syncStore";

/* Your log on every phone you're signed in on. Each food, meal, weigh-in, recipe and so on is one record, sealed here with
   the account key: the server keeps and orders them and can't read one. The newest writing of a record wins.
   What's changed here is found by comparing the log with what was last sent, so nothing that writes to the log has to know
   about sync, and what was logged with no reception goes when there is some. */
export const crypt = accountCrypto("jaskfit");
export type Ask = <T>(method: string, path: string, body?: unknown) => Promise<T>;
export type Files = { put: (name: string, bytes: Uint8Array<ArrayBuffer>) => Promise<boolean>; get: (name: string) => Promise<Uint8Array | null> };
const KINDS = ["foods", "recipes", "presets", "exercises", "events"] as const, SEP = "\u0000";
const DELETES = { foods: "deleteFoods", recipes: "deleteRecipes", presets: "deletePresets", exercises: "deleteExercises", events: "deleteEvents" } as const;

/** The log as records. A workout still going is one phone's business until it's done. */
function flat(log: Readonly<LogData>) {
  const out = new Map<string, unknown>([[`settings${SEP}settings`, log.settings]]);
  for (const kind of KINDS) for (const row of (log[kind] ?? []) as readonly { id: string }[]) if (!(kind === "events" && "status" in row && "sets" in row && row.status !== "completed")) out.set(kind + SEP + row.id, row);
  return out;
}
/** Two 32-bit mixes of its JSON: enough to see that something changed. */
function hashOf(value: unknown) { const s = JSON.stringify(value); let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return ((a ^ a >>> 15) >>> 0).toString(36) + "." + ((b ^ b >>> 13) >>> 0).toString(36); }
type Remote = { k: string; stamp: string; value: unknown };

/** Writes what came from the other phones. All at once if it fits together; if something doesn't, everything that does. */
async function apply(list: Remote[], signal: AbortSignal): Promise<Remote[]> {
  if (!list.length) return [];
  const write = (some: Remote[]) => transact(current => {
    signal.throwIfAborted();
    const add: Record<string, unknown[]> = {}, gone: Changes = {}; let settings: unknown;
    for (const r of some) { const [kind, id] = r.k.split(SEP); if (kind === "settings") { if (r.value) settings = r.value; } else if (r.value === null) (gone[DELETES[kind as typeof KINDS[number]]] ??= []).push(id); else (add[kind] ??= []).push(r.value); }
    return { changes: { ...readBackup({ version: 1, events: [], ...add, ...(settings ? { settings } : {}) }, current.settings), ...gone }, result: undefined };
  });
  try { await write(list); return []; } catch (error) { signal.throwIfAborted(); if (list.length === 1) { console.warn("Not taken from sync yet:", list[0].k.replace(SEP, " "), error); return list; } }
  const half = list.length >> 1; return [...await apply(list.slice(0, half), signal), ...await apply(list.slice(half), signal)];
}

/** One round: what's new there comes here, then what's new here goes there. Says what it couldn't settle: changes that didn't go or
    couldn't be taken in, and photos that are neither here nor there. */
export async function syncOnce(key: Uint8Array, ask: Ask, files: Files, signal: AbortSignal): Promise<{ changes: number; photos: number }> {
  signal.throwIfAborted();
  if (storeStatus().access !== "writable") throw new Error("The log isn't ready");
  let m = await readMeta(); const clock = crypt.stampClock(m.tag);
  // ---- There to here
  const news = new Map<string, Remote>();
  const take = async (w: WireRecord) => { const r = await crypt.openRecord(key, w); if (!r || !(r.coll === "settings" || (KINDS as readonly string[]).includes(r.coll))) return; const k = r.coll + SEP + r.key, had = news.get(k)?.stamp ?? ""; if (r.stamp > had) news.set(k, { k, stamp: r.stamp, value: r.value }); };
  if (m.held.length) m = { ...m, cursor: 0, held: [] };
  for (;;) {
    const page = await ask<{ seq: number; records: WireRecord[]; more: boolean; now: number }>("GET", `/v2/records?since=${m.cursor}`); clock.observe(page.now);
    for (const w of page.records) await take(w);
    m.cursor = page.records.at(-1)?.seq ?? page.seq; if (!page.more) break;
  }
  const before = flat(savedLog()), take2: Remote[] = [];
  for (const r of news.values()) {
    const known = m.records[r.k], mine = before.has(r.k) ? hashOf(before.get(r.k)) : null;
    if (known && known.s >= r.stamp) continue;
    // Changed here too since it was last sent: this is the newer writing, and goes out below with a newer stamp.
    if (known && known.h !== mine) { m.records[r.k] = { s: r.stamp, h: "changed here" }; continue; }
    if (r.value === null ? mine !== null : mine !== hashOf(r.value)) take2.push(r);
    else m.records[r.k] = { s: r.stamp, h: mine };
  }
  // Foods before the recipes that use them, and what's made before what's taken from it.
  const order = (r: Remote) => (r.value === null ? 10 : 0) + ["settings", ...KINDS].indexOf(r.k.split(SEP)[0]); take2.sort((a, b) => order(a) - order(b));
  const held = await apply(take2, signal), stuck = new Set(held.map(r => r.k)); m.held = [...stuck];
  // As it reads once it's saved here, so what came isn't taken for a change and sent straight back.
  let now = flat(savedLog()); for (const r of take2) if (!stuck.has(r.k)) m.records[r.k] = { s: r.stamp, h: now.has(r.k) ? hashOf(now.get(r.k)) : null };
  await writeMeta(m, signal);
  // ---- Here to there
  const out: { k: string; value: unknown; h: string | null }[] = [];
  for (const [k, value] of now) { const h = hashOf(value); if (m.records[k]?.h !== h && !stuck.has(k)) out.push({ k, value, h }); }
  const gone = Object.entries(m.records).filter(([k, r]) => r.h !== null && !now.has(k)).map(([k]) => k), kept = Object.values(m.records).filter(r => r.h !== null).length;
  // Most of a log vanishing at once is a fault here, not someone deleting it all: it's read back instead of deleted everywhere.
  if (gone.length > 20 && gone.length > kept / 2) { await writeMeta({ ...blank(), photos: m.photos }, signal); throw new Error("Most of the log was missing here, so it's being read back"); }
  for (const k of gone) out.push({ k, value: null, h: null });
  let changes = stuck.size, photos = 0;
  for (let i = 0; i < out.length; i += 200) {
    const some = out.slice(i, i + 200), sent = await Promise.all(some.map(async o => { const [kind, id] = o.k.split(SEP); return crypt.sealRecord(key, kind, id, clock.next(m.records[o.k]?.s), o.value); }));
    const by = new Map(sent.map((w, j) => [w.id, { ...some[j], s: w.stamp }])), r = await ask<{ accepted: { id: string }[]; rejected: { id: string; reason: string }[]; now: number }>("POST", "/v2/records", { records: sent }); clock.observe(r.now);
    for (const { id } of r.accepted) { const o = by.get(id)!; m.records[o.k] = { s: o.s, h: o.h }; }
    // Refused, or written by another phone in the meantime: neither has gone.
    changes += some.length - r.accepted.length;
    if (r.rejected.length) console.warn("Not taken by the server:", r.rejected.map(x => x.reason));
    await writeMeta(m, signal);
  }
  // ---- Photos: here's go up, and any this phone hasn't got come down.
  for (const e of savedLog().events) if (e.kind === "weigh") for (const id of e.photos) {
    if (m.photos[id]) continue;
    const here = await resolvePhoto(id).catch(() => undefined), name = await crypt.fileName(key, id);
    if (here instanceof Blob) { if (!await files.put(name, await crypt.sealFile(key, id, await jpegOf(here)))) { changes++; continue; } }
    else if (typeof here === "string") continue;
    else { const got = await files.get(name), open = got && await crypt.openFile(key, id, got); if (!open) { photos++; continue; } signal.throwIfAborted(); await keepPhoto(id, new Blob([open], { type: typeOf(open) })); }
    m.photos[id] = 1; await writeMeta(m, signal);
  }
  return { changes, photos };
}
const jpegOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const typeOf = (b: Uint8Array) => b[0] === 0x89 ? "image/png" : b[8] === 0x57 && b[9] === 0x45 ? "image/webp" : b[4] === 0x66 && b[5] === 0x74 ? "image/heic" : "image/jpeg";
