import assert from "node:assert/strict";
import { test } from "node:test";
import { localStore, memoryStorage, weigh } from "./fixtures.mjs";
import { existsSync, readFileSync } from "node:fs";
const theirs = new URL("../../jask-accounts/client/crypto.js", import.meta.url);
test("the account's encryption is the shared project's, as it is", { skip: !existsSync(theirs) }, () => {
  assert.equal(readFileSync(new URL("../src/services/accountCrypto.js", import.meta.url), "utf8"), readFileSync(theirs, "utf8"), "copy it again: cp ../jask-accounts/client/crypto.js src/services/accountCrypto.js");
});

test("a late sync response cannot change the log after sign-out or use the next account", async t => {
  const storage = memoryStorage(), store = await localStore(storage);
  const account = await import("../src/services/account.ts");
  const { crypt } = await import("../src/services/sync.ts");
  const { b64 } = await import("../src/services/accountCrypto.js");
  const { readMeta } = await import("../src/services/syncStore.ts");
  const key = crypto.getRandomValues(new Uint8Array(32));
  const vault = "|test|" + await crypt.fileName(key, "which key");
  const record = await crypt.sealRecord(key, "events", "w0", Date.now() + "-0000-ABCDEFGH", weigh(0, 71));
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { hidden: true, addEventListener() {} } });
  t.after(() => {
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else delete globalThis.document;
    store.stopStore();
  });

  for (const switchAccount of [false, true]) {
    const started = Promise.withResolvers(), reply = Promise.withResolvers(), uploads = [];
    storage.setItem("jf.account", JSON.stringify({ email: "a@example.com", token: "A", deviceId: "a", vault, key: b64(key), asking: null }));
    const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
      const path = new URL(url).pathname;
      if (path === "/v1/auth/signout") return Response.json({ ok: true });
      if (path === "/v1/auth/code") return Response.json({ token: "B", deviceId: "b", user: { email: "b@example.com" } });
      if (path === "/v1/me") return Response.json({ devices: [], vault: "|other|key" });
      if (path === "/v2/records" && options.method === "GET") {
        started.resolve(options);
        // Simulate a response that was already on its way when fetch was cancelled.
        return reply.promise;
      }
      uploads.push({ path, token: options.headers.authorization });
      return Response.json({ accepted: [], rejected: [], now: Date.now() });
    });
    account.startAccount();
    const round = account.sync();
    const request = await started.promise;
    assert.equal(request.headers.authorization, "Bearer A");
    await account.signOut();
    if (switchAccount) await account.useCode("b@example.com", "123456");
    assert.equal(request.signal.aborted, true);
    reply.resolve(Response.json({ seq: 1, more: false, now: Date.now(), records: [{ ...record, seq: 1 }] }));
    await round;
    assert.equal(account.accountIs(), switchAccount ? "locked" : "out");
    assert.deepEqual(store.state.events, []);
    assert.deepEqual(uploads, []);
    assert.equal((await readMeta()).cursor, 0);
    assert.equal(account.synced(), null);
    if (switchAccount) await account.signOut();
    fetch.mock.restore();
  }
});

/** An account server that takes anything, and says what was sent to it and as whom. */
function server(t, answers = {}) {
  const sent = [], vaults = {};
  t.mock.method(globalThis, "fetch", async (url, o = {}) => {
    const at = `${o.method ?? "GET"} ${new URL(url).pathname}`, who = o.headers?.authorization?.slice(7), body = typeof o.body === "string" ? JSON.parse(o.body) : undefined;
    if (answers[at]) return answers[at](body, who);
    if (at === "POST /v1/auth/code") return Response.json({ token: body.email[0].toUpperCase(), deviceId: body.email[0], user: { email: body.email } });
    if (at === "GET /v1/me") return Response.json({ devices: [], vault: vaults[who] ?? null });
    if (at === "PUT /v1/vault") return Response.json({ stored: true, vault: vaults[who] = body.wrapped });
    if (at === "GET /v1/keys/requests") return Response.json({ requests: [] });
    if (at === "GET /v2/records") return Response.json({ seq: 0, records: [], more: false, now: Date.now() });
    if (at === "POST /v2/records") { sent.push(...body.records.map(() => who)); return Response.json({ accepted: body.records.map(r => ({ id: r.id })), rejected: [], now: Date.now() }); }
    return Response.json({ ok: true });
  });
  return sent;
}
async function phone(t, kept) {
  const storage = memoryStorage(), store = await localStore(storage), account = await import("../src/services/account.ts"), before = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { hidden: true, addEventListener() {} } });
  t.after(async () => { await account.signOut(); if (before) Object.defineProperty(globalThis, "document", before); else delete globalThis.document; store.stopStore(); });
  if (kept) storage.setItem("jf.account", JSON.stringify(kept));
  account.startAccount(); await store.importData({ version: 1, events: [weigh(0, 71.25)] });
  return { storage, store, account, settle: async () => { for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 5)); } };
}
const join = async (p, email) => { await p.account.useCode(email, "123456"); if (p.account.recoveryCode()) p.account.savedCode(); await p.account.sync(); await p.settle(); };

test("one account's log isn't sent to the next one signed in on the phone until someone says so", async t => {
  const sent = server(t), p = await phone(t);
  await join(p, "a@example.com"); assert.ok(sent.length); assert.ok(sent.every(x => x === "A")); assert.equal(p.account.othersLog(), null);
  await p.account.signOut(); sent.length = 0;
  await join(p, "b@example.com"); await p.account.sync(); assert.deepEqual(sent, [], "nothing of A's goes to B"); assert.equal(p.account.othersLog(), "a@example.com"); assert.equal(p.account.synced(), null);
  assert.equal(p.store.state.events[0].kg, 71.25, "and it's still here");
  // Turned down, A comes back to it without being asked.
  await p.account.signOut(); assert.equal(p.account.othersLog(), null);
  t.mock.restoreAll(); const again = server(t); await join(p, "a@example.com"); assert.equal(p.account.othersLog(), null); assert.ok(again.length && again.every(x => x === "A"));
  // Said yes to, it's B's from then on.
  await p.account.signOut(); again.length = 0; await join(p, "b@example.com"); assert.deepEqual(again, []); await p.account.takeLog(); await p.settle();
  assert.ok(again.length && again.every(x => x === "B")); assert.equal(p.account.othersLog(), null); assert.ok(p.account.synced());
});

test("a phone signed in before logs had an owner keeps syncing, and its log is that account's", async t => {
  const { b64 } = await import("../src/services/accountCrypto.js"), { crypt } = await import("../src/services/sync.ts"), key = crypto.getRandomValues(new Uint8Array(32)), vault = "|x|" + await crypt.fileName(key, "which key");
  // No reception at all: whose it is has to be known without the server.
  const down = () => { throw new TypeError("Failed to fetch"); }; server(t, { "GET /v1/me": down, "POST /v1/auth/signout": down });
  const p = await phone(t, { email: "a@example.com", token: "A", deviceId: "a", vault, key: b64(key), asking: null });
  assert.equal(p.account.othersLog(), null); await p.account.signOut();
  t.mock.restoreAll(); const sent = server(t); await join(p, "b@example.com"); assert.deepEqual(sent, []); assert.equal(p.account.othersLog(), "a@example.com");
});

test("it says synced only when everything went", async t => {
  let refuse = true; const down = { on: false };
  server(t, { "POST /v2/records": body => { if (down.on) throw new TypeError("Failed to fetch"); return Response.json({ accepted: refuse ? [] : body.records.map(r => ({ id: r.id })), rejected: refuse ? body.records.map(r => ({ id: r.id, reason: "full" })) : [], now: Date.now() }); } });
  t.mock.method(console, "warn", () => {});
  const p = await phone(t); await join(p, "a@example.com");
  assert.equal(p.account.synced(), null); assert.equal(p.account.unsynced(), 2);
  refuse = false; await p.account.sync(); assert.equal(p.account.unsynced(), 0); const at = p.account.synced(); assert.ok(at);
  // No reception: the last time that worked stands, and it says why nothing's moving.
  down.on = true; await p.store.importData({ version: 1, events: [weigh(1, 72)] }); await p.account.sync(); assert.equal(p.account.synced(), at); assert.match(p.account.stuck(), /can't be reached/);
  down.on = false; await p.account.sync(); assert.equal(p.account.stuck(), null); assert.ok(p.account.synced() >= at);
});

test("a recovery code nobody has saved yet is still there after a restart", async t => {
  server(t); const p = await phone(t); await p.account.useCode("a@example.com", "123456"); const code = p.account.recoveryCode(); assert.ok(code);
  p.account.startAccount(); assert.equal(p.account.recoveryCode(), code); p.account.savedCode(); p.account.startAccount(); assert.equal(p.account.recoveryCode(), null); await p.settle();
});

test("signing out with no reception is told to the server when there is some", async t => {
  const tokens = []; let down = false;
  server(t, { "POST /v1/auth/signout": (_, who) => { if (down) throw new TypeError("Failed to fetch"); tokens.push(who); return Response.json({ ok: true }); } });
  const p = await phone(t); await join(p, "a@example.com"); down = true; await p.account.signOut(); assert.equal(p.account.accountIs(), "out"); assert.deepEqual(tokens, []);
  down = false; p.account.startAccount(); await p.settle(); assert.deepEqual(tokens, ["A"]); p.account.startAccount(); await p.settle(); assert.deepEqual(tokens, ["A"], "once");
});

test("a phone whose digits nobody can see any more can ask again", async t => {
  let asking = true, posted = 0; const vault = "|x|other";
  server(t, { "GET /v1/me": () => Response.json({ devices: [], vault }), "GET /v1/keys/mine": () => Response.json({ sealed: null, asking }), "POST /v1/keys/request": () => { posted++; return Response.json({ ok: true }); } });
  const p = await phone(t); await p.account.useCode("a@example.com", "123456"); assert.equal(p.account.accountIs(), "locked");
  await p.account.askToBeLetIn(); await p.account.refresh(); assert.match(p.account.digits(), /^\d{4} \d{4} \d{4}$/);
  asking = false; await p.account.refresh(); assert.equal(p.account.digits(), null); asking = true; await p.account.askToBeLetIn(); assert.ok(p.account.digits()); assert.equal(posted, 2);
});
