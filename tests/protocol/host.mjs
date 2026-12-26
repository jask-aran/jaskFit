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
// An account server small enough to keep in memory: any email, the code 123456, and one other phone that can ask or be asked.
globalThis.jfAccount = "http://account.test"; let vault = null, asked = null, sealed = null, other = false, seq = 0; const records = new Map(), codes = { email: null };
const account = async (method, path, body) => {
  const at = "GET POST PUT DELETE".includes(method) && `${method} ${path.split("?")[0]}`, signedOut = { status: 401, data: { error: "signed_out", message: "Sign in required" } };
  if (at === "GET /v1/auth/methods") return { email: "code", google: null };
  if (at === "POST /v1/auth/code-request") { codes.email = body.email; return { ok: true }; }
  if (at === "POST /v1/auth/code") return body.code === "123456" ? (codes.in = true, { token: "jf1.t", deviceId: "phone-1", user: { email: body.email } }) : { status: 400, data: { error: "wrong_code", message: "That isn't the code" } };
  if (!codes.in) return signedOut;
  if (at === "GET /v1/me") return { deviceId: "phone-1", vault, pro: null, devices: [{ id: "phone-1", name: "This phone", lastSeen: now }, ...(other ? [{ id: "phone-2", name: "Tablet", lastSeen: now }] : [])] };
  if (at === "PUT /v1/vault") { const stored = !vault || body.replace; if (stored) vault = body.wrapped; other = true; return { stored, vault }; }
  if (at === "GET /v1/keys/requests") return { requests: other === true ? [{ deviceId: "phone-2", name: "Tablet", pub: "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEB9WBSKhMR+w4EVnuhQ3Z6KIfUYGq0Sl/ArbmHvKZ7eGw3ZwNLqgMKb2jgM8Y2q1n1cVbA7Tn4a9Jb8JpX0h2Fg==" }] : [] };
  if (at === "GET /v1/keys/mine") return { sealed }; if (at === "POST /v1/keys/request") { asked = body.pub; return { ok: true }; }
  if (at === "GET /v2/records") return { seq, records: [], more: false, now }; if (at === "POST /v2/records") { seq += body.records.length; return { seq, accepted: body.records.map(r => ({ id: r.id })), stale: [], rejected: [], now }; }
  if (at === "POST /v1/auth/confirm-request") { codes.what = body.what; return { ok: true }; }
  if (at === "DELETE /v1/data" || at === "DELETE /v1/account") { if (body?.code !== "654321" || codes.what !== path.slice(4)) return { status: 400, data: { error: "wrong_code", message: "That isn't the code" } }; codes.what = null; }
  if (at === "DELETE /v1/devices/phone-2") other = false; if (at === "DELETE /v1/data") vault = null; if (at === "POST /v1/auth/signout" || at === "DELETE /v1/account") codes.in = false; if (at === "DELETE /v1/account") vault = null;
  return { ok: true, pro: null };
};
// What takes its time off this thread is waited for before a line is called the last.
let working = 0; for (const k of ["deriveBits", "importKey", "encrypt", "decrypt", "sign", "generateKey", "exportKey"]) { const real = crypto.subtle[k].bind(crypto.subtle); crypto.subtle[k] = async (...a) => { working++; try { return await real(...a); } finally { working--; last = performance.now(); } }; }
globalThis.fetch = async (url, o = {}) => { if (String(url).startsWith(globalThis.jfAccount)) { const r = await account(o.method ?? "GET", String(url).slice(19), typeof o.body === "string" ? JSON.parse(o.body) : undefined); return Response.json(r.data ?? r, { status: r.status ?? 200 }); } if (url === "./foods-db.json") return new Response(readFileSync(new URL(url, shipped))); throw new Error("No network in a conversation"); };
for await (const line of createInterface({ input: process.stdin })) {
  const m = JSON.parse(line);
  if (m.boot) {
    now = m.boot.now;
    await (await import("../../src/store/session.ts")).startStore();
    await (await import("../../src/services/billing.ts")).refreshShop(); (await import("../../src/services/devShop.ts")).devShop.addListener("changed", (await import("../../src/services/billing.ts")).refreshShop); (await import("../../src/app/account.ts")).startAccounts(); const { startCore } = await import("../../src/core/core.ts"); core = startCore(l => { last = performance.now(); write(l); });
  } else if (m.clock) now = m.clock;
  else if (m.settle) { last = performance.now(); while (working || performance.now() - last < 25) await new Promise(r => setTimeout(r, 5)); write('{"settled":true}'); }
  else core.send(line);
}
process.exit(0);
