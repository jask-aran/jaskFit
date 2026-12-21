import { test } from "node:test";
import assert from "node:assert/strict";
import { createLogSession } from "../src/store/session.ts";
import { day, weigh } from "./fixtures.mjs";

function source(kg) {
  const docs = (value = kg) => ({
    root: new Map([["day-" + day(0), { events: [weigh(0, value)] }]]),
    recipes: new Map(), foods: new Map(),
  });
  return {
    name: "local", stopped: false, docs,
    start(listener) {
      this.listener = listener;
      listener.snapshot(docs());
      return () => { this.stopped = true; };
    },
    async commit([write]) {
      this.listener.snapshot(docs(write.data.events[0].kg));
    },
  };
}
const update = (session, kg) => session.transact(() => ({ changes: { events: [weigh(0, kg)] }, result: kg }));

test("independent sessions cannot read or acknowledge each other's transactions", async () => {
  const a = createLogSession(), b = createLogSession();
  assert.equal(a.storeStatus().access, "unavailable");
  const left = source(60), right = source(95);
  await Promise.all([a.startStore(left), b.startStore(right)]);
  await Promise.all([update(a, 61), update(b, 96)]);
  assert.equal(a.savedLog().events[0].kg, 61);
  assert.equal(b.savedLog().events[0].kg, 96);
  a.stopStore();
  assert.ok(left.stopped);
  assert.equal(right.stopped, false);
  left.listener.snapshot(left.docs(81));
  assert.equal(a.state.loaded, false);
  assert.equal(a.state.events.length, 0);
  await assert.rejects(update(a, 90), /not connected/);
  assert.equal(b.storeStatus().access, "writable");
  b.stopStore();
});

test("a failed write is retryable while a failed source preserves a read-only revision", async () => {
  const session = createLogSession(), backend = source(80);
  await session.startStore(backend);
  const commit = backend.commit;
  backend.commit = async () => { throw new Error("full"); };
  await assert.rejects(update(session, 82), /full/);
  assert.equal(session.storeStatus().problem, "write");
  assert.equal(session.storeStatus().access, "writable");
  assert.equal(session.savedLog().events[0].kg, 80);
  backend.commit = commit;
  await update(session, 81);
  const last = session.state.events;
  backend.listener.error("offline");
  assert.equal(session.storeStatus().problem, "source");
  assert.equal(session.storeStatus().access, "read-only");
  assert.ok(session.state.loaded);
  assert.equal(session.state.events, last);
  await assert.rejects(update(session, 85), /unavailable/);
  backend.listener.snapshot(backend.docs(-1));
  assert.equal(session.state.events, last);
  assert.equal(session.storeStatus().access, "read-only");
  backend.listener.snapshot(backend.docs(82));
  assert.equal(session.storeStatus().access, "writable");
  assert.equal(session.state.events[0].kg, 82);
  await update(session, 83);
  assert.equal(session.state.events[0].kg, 83);
  session.stopStore();
});

test("a stale acknowledgement cannot repair a lost source or enter the next connection", async () => {
  const session = createLogSession(), old = source(60);
  await session.startStore(old);
  const inFlight = Promise.withResolvers(), finish = Promise.withResolvers();
  old.commit = async () => { inFlight.resolve(); await finish.promise; };
  const pending = update(session, 62);
  await inFlight.promise;
  assert.equal(session.storeStatus().phase, "saving");
  const next = update(session, 63);
  old.listener.error("lost connection");
  finish.resolve();
  await assert.rejects(pending, /reload/);
  await assert.rejects(next, /unavailable/);
  assert.equal(session.storeStatus().note, "lost connection");
  assert.equal(session.storeStatus().access, "read-only");
  await session.startStore(source(85));
  old.listener.snapshot(old.docs(61));
  old.listener.error("late error");
  assert.equal(session.state.events[0].kg, 85);
  assert.equal(session.storeStatus().phase, "ready");
  session.stopStore();
});

test("a backend that acknowledges without publishing cannot claim a successful save", async () => {
  const session = createLogSession(), backend = source(80);
  await session.startStore(backend);
  backend.commit = async () => {};
  await assert.rejects(update(session, 82), /reload/);
  assert.equal(session.storeStatus().access, "read-only");
  assert.equal(session.state.events[0].kg, 80);
  backend.listener.snapshot(backend.docs(82));
  assert.equal(session.state.events[0].kg, 82);
  assert.equal(session.storeStatus().phase, "ready");
  session.stopStore();
});

test("command handlers only receive immutable log data, never writable document maps", async () => {
  const session = createLogSession();
  await session.startStore(source(72));
  await session.transact(log => {
    assert.deepEqual(Object.keys(log).sort(), ["events", "exercises", "foods", "presets", "recipes", "settings"]);
    assert.ok(Object.isFrozen(log));
    assert.throws(() => { log.events[0].kg = 0; }, TypeError);
    return { changes: {}, result: undefined };
  });
  assert.equal(session.savedLog().events[0].kg, 72);
  session.stopStore();
});
