// This core on stdin and stdout, a line each way, for tests/protocol/talk.mjs. Three lines are the test's own and not the
// protocol's: {"boot":{now}} first, {"clock":ms} to move time, and {"settle":true}, answered {"settled":true} once quiet.
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import "../register.mjs";
process.env.TZ = "Australia/Sydney";
const write = line => process.stdout.write(line + "\n");
let now = 0, ids = 0, last = 0, core;
const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } };
Object.defineProperty(globalThis.crypto, "randomUUID", { value: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}` });
const kept = new Map(); globalThis.window = {};
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: k => kept.delete(k), clear: () => kept.clear(), key: i => [...kept.keys()][i] ?? null, get length() { return kept.size; } } });
// The files that ship with the app, and no network.
const shipped = new URL("../../public/", import.meta.url);
globalThis.fetch = async url => { if (url === "./foods-db.json") return new Response(readFileSync(new URL(url, shipped))); throw new Error("No network in a conversation"); };
for await (const line of createInterface({ input: process.stdin })) {
  const m = JSON.parse(line);
  if (m.boot) {
    now = m.boot.now;
    await (await import("../../src/store/session.ts")).startStore();
    const { startCore } = await import("../../src/core/core.ts"); core = startCore(l => { last = performance.now(); write(l); });
  } else if (m.clock) now = m.clock;
  else if (m.settle) { last = performance.now(); while (performance.now() - last < 25) await new Promise(r => setTimeout(r, 5)); write('{"settled":true}'); }
  else core.send(line);
}
process.exit(0);
