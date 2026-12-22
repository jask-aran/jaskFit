import { test } from "node:test";
import assert from "node:assert/strict";
import { createUpdater, rolledBack, readManifest, updateReceipt, UPDATE_URL, OFFER_MS } from "../src/machines/update.ts";

const current = "2026.12.16-112134";
function manifest(version = "2026.12.16-130000") {
  return { version, url: "bundles/" + version + ".zip", checksum: "a8".repeat(32), notes: "Release" };
}
const release = manifest();
const bundle = (m = release) => ({ version: m.version, checksum: m.checksum, id: "cached-" + m.version, status: "pending" });
function fixture(overrides = {}) {
  let time = 0;
  const removed = [], offers = [], downloads = [], applied = [], errors = [];
  const updater = createUpdater({
    current, now: () => time, manifest: async () => release, list: async () => [],
    download: async m => { downloads.push(m); return bundle(m); },
    remove: async id => { removed.push(id); }, rejected: () => false,
    offer: (notes, restart) => offers.push({ notes, restart }),
    apply: async r => { applied.push(r); }, failed: note => errors.push(note), ...overrides,
  });
  return { ...updater, removed, offers, applied, downloads, errors, later: () => { time += OFFER_MS; } };
}

test("only a newer, valid, checksummed jaskFit bundle can reach the updater", () => {
  assert.equal(readManifest(release, "dev"), undefined);
  for (const v of [current, "2026.10.10-120000", "2026.13.99-101010", "2027.02.29-111213", "2027.01.01-242000", "x"]) {
    assert.equal(readManifest(manifest(v), current), undefined);
  }
  for (const url of ["https://other.test/x.zip", "../" + release.url, release.url + "?x=y", release.url + "#zip", "bundles/other.zip"]) {
    assert.throws(() => readManifest({ ...release, url }, current), /Unexpected update path/);
  }
  for (const checksum of [undefined, "", "g".repeat(64), "0".repeat(63)]) {
    assert.throws(() => readManifest({ ...release, checksum }, current), /Invalid update checksum/);
  }
  const m = readManifest(release, current);
  assert.equal(m.url, UPDATE_URL + "/" + release.url);
  assert.deepEqual(readManifest(m, current), m);
});

test("launch and resume share one download, and only a deliberate Restart can apply it once", async () => {
  const f = fixture();
  await Promise.all([f.check(), f.check(), f.check()]);
  await f.check();
  assert.equal(f.downloads.length, 1);
  assert.equal(f.offers.length, 1);
  assert.equal(f.applied.length, 0);
  assert.equal(f.state().phase, "ready");
  await Promise.all([f.offers[0].restart(), f.offers[0].restart()]);
  await f.check();
  assert.equal(f.applied.length, 1);
  assert.equal(f.applied[0].id, bundle().id);
  assert.equal(f.state().phase, "applying");
});

test("pending and successful downloads are reused only with a matching checksum", async () => {
  for (const status of ["pending", "success", "downloading", "deleting"]) {
    const f = fixture({ list: async () => [{ ...bundle(), status }] });
    await f.check();
    assert.equal(f.downloads.length, 0);
    assert.equal(f.offers.length, status === "pending" || status === "success" ? 1 : 0);
  }
  const f = fixture({ list: async () => [{ ...bundle(), checksum: "wrong" }] });
  await f.check();
  assert.equal(f.downloads.length, 1);
  const bad = fixture({ download: async () => ({ ...bundle(), checksum: "wrong" }) });
  await bad.check();
  assert.equal(bad.offers.length, 0);
  assert.match(bad.state().note, /does not match/);
});

test("a download cut short is cleared and tried again, but a version that rolled back isn't, except by hand", async () => {
  const list = async () => [{ ...bundle(), status: "error" }], f = fixture({ list });
  await f.check();
  assert.deepEqual([f.removed, f.downloads.length, f.offers.length], [[bundle().id], 1, 1]);
  const stuck = fixture({ list, remove: async () => { throw new Error("busy"); } }); await stuck.check(); assert.equal(stuck.offers.length, 1);
  const bad = fixture({ list, rejected: v => v === release.version });
  await bad.check(); assert.deepEqual([bad.downloads.length, bad.offers.length, bad.state().phase], [0, 0, "idle"]);
  await bad.check(true); assert.equal(bad.offers.length, 1);
  await bad.apply(); assert.equal(bad.applied.length, 1);
});
test("a rollback is told from an update that worked", () => {
  const raw = JSON.stringify({ from: current, to: release.version });
  assert.equal(rolledBack(raw, current), release.version); assert.equal(rolledBack(raw, release.version), undefined);
  for (const v of [null, "x", JSON.stringify({ from: current })]) assert.equal(rolledBack(v, current), undefined);
});
test("a superseded action cannot restart into an outdated bundle", async () => {
  let next = release;
  const f = fixture({ manifest: () => next });
  await f.check();
  f.later();
  next = manifest("2027.01.01-000000");
  await f.check();
  await f.offers[0].restart();
  assert.equal(f.applied.length, 0);
  await f.offers[1].restart();
  assert.equal(f.applied[0].manifest.version, next.version);
});

test("a failed check or restart remains retryable and disposal cancels a late response", async () => {
  let online = false, fail = true;
  const f = fixture({
    manifest: async () => { if (!online) throw new Error("offline"); return release; },
    apply: async () => { if (fail) throw new Error("restart failed"); },
  });
  await f.check();
  assert.equal(f.state().note, "offline");
  online = true;
  await f.check();
  await f.offers[0].restart();
  assert.deepEqual(f.errors, ["restart failed"]);
  fail = false;
  await f.check();
  await f.offers[1].restart();
  assert.equal(f.state().phase, "applying");

  const pending = Promise.withResolvers();
  let signal;
  const stopped = fixture({ manifest: s => { signal = s; return pending.promise; } });
  const check = stopped.check();
  stopped.stop();
  assert.equal(signal.aborted, true);
  pending.resolve(release);
  await check;
  assert.equal(stopped.state().phase, "stopped");
  assert.deepEqual(stopped.downloads, []);
});

test("only a successful switch produces an update receipt, including legacy receipts", () => {
  const receipt = JSON.stringify({ from: current, to: release.version, notes: release.notes });
  assert.deepEqual(updateReceipt(receipt, release.version), { notes: release.notes });
  assert.deepEqual(updateReceipt(JSON.stringify({ from: current }), release.version), { notes: "" });
  for (const raw of [null, "bad", "[]", "{}", receipt]) assert.equal(updateReceipt(raw, current), undefined);
  assert.equal(updateReceipt(receipt, "2027.01.01-000000"), undefined);
});

test("an app release is offered only when newer, from the app's own channel, with a checksum", async () => {
  const { readApkManifest, UPDATE_URL } = await import("../src/machines/update.ts");
  const sha = "a".repeat(64);
  const m = { version: "2026.12.17-031500", code: 29957955, url: "apks/2026.12.17-031500.apk", sha256: sha, notes: " Haptics " };
  assert.deepEqual(readApkManifest(m, 1), { version: m.version, code: m.code, url: UPDATE_URL + "/apks/2026.12.17-031500.apk", sha256: sha, notes: "Haptics" });
  assert.equal(readApkManifest(m, m.code), undefined);
  assert.equal(readApkManifest(m, m.code + 1), undefined);
  assert.throws(() => readApkManifest({ ...m, url: "https://elsewhere.example/x.apk" }, 1), /path/);
  assert.throws(() => readApkManifest({ ...m, url: "apks/other.apk" }, 1), /path/);
  assert.throws(() => readApkManifest({ ...m, sha256: "nope" }, 1), /checksum/);
  assert.throws(() => readApkManifest({ ...m, code: "29957955" }, 1), /Invalid/);
});
