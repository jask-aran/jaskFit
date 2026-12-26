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
