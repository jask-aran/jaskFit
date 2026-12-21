import assert from "node:assert/strict";
import { test } from "node:test";
import { createRoot, createSignal } from "solid-js";
import { createWeighIn } from "../src/machines/weigh.ts";
import { createPhotoUrl, resolvePhoto, savePhoto } from "../src/services/photos.ts";
import { at, day, localStore, weigh } from "./fixtures.mjs";

const photo = () => new Blob(["fixture"], { type: "image/jpeg" });
function editor(options = {}) {
  return createWeighIn({ at: at(0), today: () => day(0), savePhoto: async () => "photo", save: async () => {}, ...options });
}

test("opening a day never counts a predicted weight as an observation or allows a future date", async () => {
  const store = await localStore();
  await store.putEvent(weigh(-1, 78));
  const e = editor({ save: store.saveWeighIn });
  assert.equal(e.kg(), undefined);
  for (const value of [undefined, 0, NaN, Infinity, -5]) {
    e.measure(value);
    assert.equal(e.canSave(), false);
    assert.equal(await e.save(), undefined);
  }
  const future = editor({ at: at(1), save: store.saveWeighIn });
  future.measure(83);
  assert.equal(future.canSave(), false);
  await future.save();
  assert.equal(store.state.events.length, 1);
  // Repeating yesterday's reading on purpose is allowed.
  e.measure(78);
  const saved = await e.save();
  assert.equal(saved.kg, 78);
  assert.equal(store.state.events.length, 2);
  assert.equal(await e.save(), undefined);
});

test("an editor crossing midnight stays on its day, keeps photo order and uploads only on Save", async () => {
  const store = await localStore();
  const first = photo(), second = photo();
  let today = day(0), writes = 0;
  const e = editor({ today: () => today, save: store.saveWeighIn, savePhoto: async () => "photo-" + ++writes });
  e.attach(first);
  e.attach(second);
  e.remove(first);
  e.attach(first);
  e.measure(80.25);
  assert.equal(writes, 0);
  today = day(1);
  const [saved, ignored] = await Promise.all([e.save(), e.save()]);
  assert.equal(ignored, undefined);
  assert.deepEqual(saved.photos, ["photo-1", "photo-2"]);
  assert.equal(saved.at, at(0));
  assert.equal(e.phase(), "saved");
  await store.startStore();
  assert.equal(store.state.events.length, 1);
  assert.deepEqual(store.state.events[0].photos, saved.photos);
});

test("an upload or log failure leaves a retryable draft without duplicate uploads", async () => {
  let writes = 0, uploads = 0;
  const e = editor({
    savePhoto: async () => { if (++uploads === 2) throw new Error("upload"); return "p-" + uploads; },
    save: async () => { if (++writes === 1) throw new Error("quota"); },
  });
  e.attach(photo()); e.attach(photo());
  e.measure(82);
  await assert.rejects(e.save(), /upload/);
  assert.equal(writes, 0);
  assert.equal(e.phase(), "editing");
  await assert.rejects(e.save(), /quota/);
  assert.equal(e.canSave(), true);
  const entry = await e.save();
  assert.deepEqual(entry.photos, ["p-1", "p-3"]);
  assert.equal(uploads, 3);
  assert.equal(writes, 2);
});

test("a stale weigh-in editor cannot overwrite a correction or a newer photo", async () => {
  const store = await localStore();
  const original = { ...weigh(0), photos: ["old"] };
  await store.putEvent(original);
  const e = editor({ existing: store.state.events[0], save: store.saveWeighIn });
  e.measure(81);
  await store.putEvent({ ...original, photos: ["new"] });
  await assert.rejects(e.save(), /weigh-in has changed/);
  assert.equal(store.state.events[0].kg, 80);
  assert.deepEqual(store.state.events[0].photos, ["new"]);
  const fresh = editor({ existing: store.state.events[0], save: store.saveWeighIn });
  fresh.measure(81);
  await fresh.save();
  assert.equal(store.state.events.length, 1);
  assert.equal(store.state.events[0].kg, 81);
  assert.deepEqual(store.state.events[0].photos, ["new"]);
});

test("hosted photos use the asset id and malformed ids cannot turn into URLs", async t => {
  const old = globalThis.window;
  t.after(() => { globalThis.window = old; });
  globalThis.window = { claude: { use: async name => {
    assert.equal(name, "assets");
    return { upload: async b => ({ id: "asset " + b.size }) };
  } } };
  await assert.rejects(savePhoto(new Blob([])), /Choose a photo/);
  assert.equal(await resolvePhoto(await savePhoto(photo())), "/_blob/asset%207");
  assert.equal(await resolvePhoto("blob:old"), "blob:old");
  await assert.rejects(resolvePhoto("../../other"), /Invalid id/);
  globalThis.window = {};
  if (!globalThis.indexedDB) await assert.rejects(savePhoto(photo()), /storage is unavailable/);
});

test("changing the day and disposing the preview release only owned blob URLs", async t => {
  const revoked = [];
  t.mock.method(URL, "revokeObjectURL", value => revoked.push(value));
  const [source, setSource] = createSignal(photo());
  const { url, dispose } = createRoot(dispose => ({ url: createPhotoUrl(source), dispose }));
  await Promise.resolve();
  const first = url();
  assert.match(first, /^blob:/);
  setSource(photo());
  setSource("blob:old");
  await Promise.resolve();
  assert.equal(url(), "blob:old");
  assert.deepEqual(revoked, [first]);
  setSource(photo());
  await Promise.resolve();
  const last = url();
  dispose();
  assert.deepEqual(revoked, [first, last]);
});

test("a bed reading saves beside the morning reading instead of replacing it", async () => {
  const store = await localStore();
  const morning = editor({ save: store.saveWeighIn, context: "wake" });
  morning.measure(80.1); await morning.save();
  const bed = editor({ at: at(0) + 13 * 3600e3, save: store.saveWeighIn, context: "bed" });
  bed.measure(81.2); await bed.save();
  const day0 = store.state.events.filter(e => e.kind === "weigh");
  assert.equal(day0.length, 2);
  assert.deepEqual(day0.map(e => e.context).sort(), ["bed", "wake"]);
});
