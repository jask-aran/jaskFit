import assert from "node:assert/strict";
import { test } from "node:test";
import { createActor, waitFor } from "xstate";
import { scanMachine } from "../src/machines/scan.ts";
import { createIngredientFlow } from "../src/machines/ingredient.ts";
import { offProduct, offLookup } from "../src/services/off.ts";
import { scanResult } from "../src/services/ai.ts";
import { barcodeLatch, shrink, decodeBarcode } from "../src/services/barcode.ts";
import { fromFood, macrosOf } from "../src/domain/entry.ts";
import { food, localStore, macros } from "./fixtures.mjs";

const code = "4006381333931";
const photo = new Blob(["fixture"]);
const known = { ...food(270), barcode: code, id: "mine" };
const remote = { ...food(190), barcode: code, id: "other" };
const label = { kind: "label", food: { name: "Oats", servings: [{ label: "slice", g: 30 }], per100: macros(200) } };

test("Open Food Facts distinguishes kJ, kcal, ml and servings, and never defaults to the whole multipack", () => {
  const read = (nutriments, fields = {}) => offProduct({ status: 1, product: {
    product_name: " Milk ", brands: "Farm, Co", serving_quantity: "250", product_quantity: 1000,
    product_quantity_unit: "ml", nutriments, ...fields,
  } }, code, "new");
  const milk = read({ energy_100g: "418.4", proteins_100g: "4.2" });
  assert.equal(milk.base, "ml");
  assert.equal(milk.brand, "Farm");
  assert.equal(milk.per.p, 4.2);
  assert.deepEqual(milk.units.map(u => u.amt), [250, 1000]);
  assert.equal(fromFood(milk).amt, 250, "a known serving is the starting amount, never the whole pack");
  assert.equal(Math.round(macrosOf(fromFood(milk, 1, milk.units[0])).kcal), 250);
  const servings = read({ "energy-kcal_serving": 135 });
  assert.equal(servings.base, "serving");
  assert.equal(macrosOf(fromFood(servings)).kcal, 135);
  assert.equal(macrosOf(fromFood(servings, 1, servings.units[0])).kcal, 540);
  assert.equal(fromFood(read({ "energy-kcal_100g": 25 }, { serving_quantity: 0 })).amt, 100);
  assert.equal(read({ energy_100g: "400 bananas" }), null);
  assert.equal(read({ energy_100g: -9 }), null);
  assert.equal(read({ "energy-kcal_100g": 0 }).per.kcal, 0);
  assert.equal(offProduct({ status: 0 }, code, "new"), null);
});

test("cancelled barcode requests do not start a fetch and in-flight requests are aborted", async t => {
  const controller = new AbortController();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, { signal }) => {
    calls++;
    assert.match(url, /4006381333931\.json/);
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("cancelled"))));
  });
  const pending = offLookup(code, "new", controller.signal);
  controller.abort();
  await assert.rejects(pending, /cancelled/);
  assert.equal(await offLookup(code, "new", controller.signal), null);
  assert.equal(calls, 1);
});

test("malformed photo estimates never become entries", () => {
  assert.deepEqual(scanResult(label), { ...label, food: { ...label.food, brand: undefined } });
  for (const v of [
    null, { kind: "other" }, { kind: "meal", items: [] },
    { kind: "meal", items: [{ name: "R", g: 0, per100: macros(220) }] },
    { kind: "product", food: { name: "R", per100: macros(Infinity) } },
    { kind: "label", food: { ...label.food, servings: [{ label: "cup", g: -20 }] } },
    { kind: "label", food: { ...label.food, per100: { ...macros(30), c: "100" } } },
  ]) assert.throws(() => scanResult(v));
});

function scan(t, overrides) {
  const added = [];
  const actor = createActor(scanMachine({
    decode: async () => null, local: () => undefined, web: async () => null,
    read: async () => ({ kind: "unknown", note: "unclear" }),
    pick: async f => { added.push(f); }, ...overrides,
  })).start();
  t.after(() => actor.stop());
  return {
    added, send: e => actor.send(e), state: () => actor.getSnapshot(),
    until: state => waitFor(actor, s => s.matches(state), { timeout: 1000 }),
  };
}

test("a local correction wins before or during a lookup, even if no remote match is returned", async t => {
  for (const localAtStart of [true, false]) {
    let saved = localAtStart ? known : undefined, calls = 0;
    const a = scan(t, { local: () => saved, web: async () => { calls++; saved = known; return null; } });
    a.send({ type: "CODE", code });
    await a.until("done");
    assert.deepEqual(a.added, [known]);
    assert.equal(calls, localAtStart ? 0 : 1);
  }
});

test("retaking a photo after a failed label or plate starts with no old barcode", async t => {
  const codes = [];
  const a = scan(t, {
    read: async (_, c) => {
      codes.push(c);
      if (codes.length === 1) throw new Error("offline");
      return { kind: "unknown", note: "unclear" };
    },
  });
  a.send({ type: "CODE", code });
  await a.until("notFound");
  a.send({ type: "PHOTO", photo });
  assert.equal((await a.until("failed")).context.error, "offline");
  a.send({ type: "PHOTO", photo });
  const read = await a.until("read");
  assert.equal(read.context.code, undefined);
  assert.equal(read.context.error, undefined);
  a.send({ type: "PHOTO", photo });
  await a.until("read");
  assert.deepEqual(codes, [code, undefined, undefined]);
  a.send({ type: "RETRY" });
  assert.equal(a.state().value, "waiting");
  assert.deepEqual(Object.values(a.state().context).filter(Boolean), []);
});

test("replacing a scan cancels the old actor and one save owns the result", async t => {
  const stale = Promise.withResolvers(), save = Promise.withResolvers();
  let signal, writes = 0;
  const a = scan(t, {
    local: c => c === code ? known : undefined,
    web: (_, s) => { signal = s; return stale.promise; },
    pick: async f => { assert.equal(f.id, "mine"); writes++; await save.promise; },
  });
  a.send({ type: "CODE", code: "other" });
  a.send({ type: "CODE", code });
  assert.equal(signal.aborted, true);
  await a.until("adding");
  stale.resolve(remote);
  a.send({ type: "CODE", code });
  a.send({ type: "PHOTO", photo });
  save.resolve();
  await a.until("done");
  assert.equal(writes, 1);
});

test("a failed save does not strand the scanner in Adding", async t => {
  let writes = 0;
  const a = scan(t, { local: () => known, pick: async () => { if (++writes === 1) throw new Error("full"); } });
  a.send({ type: "CODE", code });
  assert.equal((await a.until("failed")).context.error, "full");
  a.send({ type: "CODE", code });
  await a.until("done");
  assert.equal(writes, 2);
});

function ingredient(overrides = {}) {
  const added = [];
  const flow = createIngredientFlow({
    active: () => true, byCode: () => undefined, lookup: async () => null, save: async f => f,
    add: f => added.push(f), unitScale: () => 4.184, read: async () => label, ...overrides,
  });
  return { added, ...flow };
}

test("Back cancels lookup or reading and a late response cannot add to a different editor", async () => {
  const web = Promise.withResolvers(), reader = Promise.withResolvers();
  let signal;
  const f = ingredient({ lookup: (_, s) => { signal = s; return web.promise; }, read: () => reader.promise });
  const lookup = f.scan(code);
  assert.ok(f.busy());
  assert.equal(f.back(), false);
  assert.ok(signal.aborted);
  web.resolve(remote);
  await lookup;
  assert.equal(f.mode().kind, "search");
  const reading = f.label(photo, "oats");
  assert.equal(f.back(), true);
  f.openQuick("plate");
  f.editQuick({ kcal: -1 });
  assert.equal(f.canAddQuick(), false);
  f.editQuick({ kcal: 1800 });
  reader.resolve(label);
  await reading;
  assert.equal(f.canAddQuick(), true);
  assert.equal(f.draft(), undefined);
  assert.deepEqual(f.added, []);
});

test("an unknown barcode survives manual label entry and a failed save, with duplicate clicks ignored", async () => {
  let saves = 0;
  const f = ingredient({ save: async item => { if (++saves === 1) throw new Error("disk full"); return item; } });
  await f.scan(code);
  f.edit({ name: "Corrected" });
  await f.label(photo, "ignored");
  assert.equal(f.draft().name, "Corrected");
  assert.equal(f.draft().kcal, 837);
  assert.equal(f.draft().barcode, code);
  assert.equal(f.canSave(), true);
  await Promise.all([f.save(), f.save()]);
  assert.equal(saves, 1);
  assert.equal(f.note(), "disk full");
  await f.save();
  assert.equal(f.mode().kind, "search");
  assert.equal(f.added.length, 1);
  assert.equal(f.added[0].units[0].amt, 30);
  assert.equal(Math.round(f.added[0].per.kcal), 200);
});

test("queued barcode saves respect the latest manual correction and cannot fork a second food", async () => {
  const store = await localStore();
  const [, picked] = await Promise.all([store.putFood(known), store.saveScannedFood(remote)]);
  assert.equal(picked.per.kcal, 270);
  await assert.rejects(store.putFood(remote), /barcode already belongs/);
  assert.equal(store.state.foods.length, 1);
  const f = ingredient({ lookup: async () => remote, save: store.saveScannedFood });
  await f.scan(code);
  assert.equal(f.added[0].id, known.id);
  assert.equal(f.busy(), undefined);
});

test("live camera suppresses duplicate frames but rearms for a different product or after removal", () => {
  const accept = barcodeLatch();
  assert.equal(accept(code, 0), true);
  assert.equal(accept(code, 3000), false);
  assert.equal(accept(null, 3100), false);
  assert.equal(accept(code, 3500), false);
  assert.equal(accept("new", 3600), true);
  assert.equal(accept(null, 3700), false);
  assert.equal(accept("new", 4800), true);
});

test("camera releases bitmaps on failures and rejects an empty JPEG", async t => {
  let closed = 0;
  for (const [key, value] of Object.entries({
    createImageBitmap: async () => ({ width: 1, height: 1, close() { closed++; } }),
    window: {},
    document: { createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob: cb => cb(null) }) },
  })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => saved ? Object.defineProperty(globalThis, key, saved) : Reflect.deleteProperty(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
  await assert.rejects(shrink(photo), /Could not encode/);
  window.BarcodeDetector = class { async detect() { return [{ rawValue: code }]; } };
  assert.equal(await decodeBarcode(photo), code);
  assert.equal(closed, 2);

  // A real EAN-13 fixture for 4006381333931, with quiet zones.
  const bits = "000000000000" + "101" +
    "0001101" + "0100111" + "0101111" + "0111101" + "0001001" + "0110011" +
    "01010" + "1000010" + "1000010" + "1000010" + "1110100" + "1000010" + "1100110" +
    "101" + "000000000000";
  const width = bits.length * 3, height = 80;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let pixel = 0; pixel < width * height; pixel++) {
    if (bits[Math.floor((pixel % width) / 3)] === "1") data.fill(0, pixel * 4, pixel * 4 + 3);
  }
  window.BarcodeDetector = class { constructor() { throw new Error("unsupported"); } };
  document.createElement = () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data }) }) });
  Object.defineProperty(globalThis, "createImageBitmap", { configurable: true, value: async () => ({ width, height, close() { closed++; } }) });
  assert.equal(await decodeBarcode(photo), code);
  assert.equal(closed, 3);
});

test("one photo can hold the barcode and the label, and another go keeps the product", async t => {
  const read = []; let fail = true;
  const a = scan(t, { decode: async () => code, read: async (_, c) => { read.push(c); if (fail) throw new Error("blurry"); return { kind: "figures", label: {}, sure: true }; } });
  a.send({ type: "PHOTO", photo }); await a.until("failed"); assert.deepEqual(read, [code]);
  a.send({ type: "AGAIN" }); assert.equal(a.state().value, "notFound"); assert.equal(a.state().context.code, code); assert.equal(a.state().context.photo, undefined);
  fail = false; a.send({ type: "PHOTO", photo }); await a.until("read"); assert.deepEqual(read, [code, code]);
});
