import assert from "node:assert/strict";
import { test } from "node:test";
import { TRIAL_DAYS, accessOf } from "../src/domain/access.ts";
import { memoryStorage } from "./fixtures.mjs";

const DAY = 864e5, NOW = Date.parse("2026-12-24T12:00:00+11:00");
test("Trends is open for its free days, then with the subscription, and always where it can't be sold", () => {
  const is = (o) => accessOf({ sells: true, owned: false, since: NOW, now: NOW, ...o }).is;
  assert.equal(is({}), "trial"); assert.equal(is({ now: NOW + TRIAL_DAYS * DAY - 1 }), "trial"); assert.equal(is({ now: NOW + TRIAL_DAYS * DAY }), "ended");
  assert.equal(is({ now: NOW + 900 * DAY, owned: true }), "subscribed"); assert.equal(is({ now: NOW + 900 * DAY, sells: false }), "free");
});

test("what Google says decides it, and what it last said stands while it can't be reached", async () => {
  const storage = memoryStorage(); globalThis.window ??= {}; Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  const google = { sells: true, known: true, owned: false, pending: false, plans: [{ id: "monthly", price: "$4.99", period: "P1M" }] }, asked = [];
  globalThis.jfShop = { state: async () => ({ ...google }), subscribe: async o => { asked.push(o); return { done: google.owned }; }, manage: async () => asked.push("manage"), addListener: async () => ({ remove() {} }) };
  const real = Date.now; let now = NOW; Date.now = () => now;
  try {
    const billing = await import("../src/services/billing.ts"), { subscription } = await import("../src/core/subscription.ts"), { trends } = await import("../src/core/trends.ts"), s = subscription(), acts = s.acts;
    assert.equal(s.show().is, "free", "before a shop has answered"); await billing.refreshShop(); assert.equal(s.show().is, "trial"); assert.equal(s.show().until, NOW + TRIAL_DAYS * DAY);
    now = NOW + 40 * DAY; await billing.refreshShop(); assert.equal(s.show().is, "ended", "the free days don't start again");
    const t = trends(); assert.equal(t.show().locked, true); assert.deepEqual(Object.keys(t.show()).sort(), ["badge", "from", "locked", "part", "range", "subscription"], "nothing of Trends itself is said"); assert.equal(t.show().subscription.plans[0].price, "$4.99");
    await acts.subscribe.run({ plan: "monthly" }); assert.deepEqual(asked, [{ plan: "monthly" }]); assert.equal(s.show().is, "ended", "closing Google's sheet buys nothing");
    google.owned = true; await acts.subscribe.run({ plan: "monthly" }); assert.equal(s.show().is, "subscribed"); assert.equal(t.show().locked, false); assert.ok("days" in t.show());
    google.known = false; google.owned = false; google.plans = []; await billing.refreshShop(); assert.equal(s.show().is, "subscribed", "offline, someone who has paid is still in"); assert.equal(JSON.parse(storage.getItem("jf.trends")).owned, true);
    google.known = true; await acts.restore.run(); assert.equal(s.show().is, "ended", "it ran out"); assert.equal(s.show().plans.length, 1, "the price is still known");
    google.pending = true; await billing.refreshShop(); assert.equal(s.show().pending, true); assert.equal(s.show().is, "ended");
    globalThis.jfShop.state = async () => { throw new Error("no answer"); }; await assert.rejects(billing.refreshShop()); assert.equal(s.show().is, "ended");
    globalThis.jfShop.state = async () => ({ ...google, sells: false }); await billing.refreshShop(); assert.equal(s.show().is, "free");
  } finally { Date.now = real; delete globalThis.jfShop; }
});
