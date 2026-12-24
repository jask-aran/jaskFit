import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isZip, unzip, zip } from "../src/domain/zip.ts";

const photo = crypto.getRandomValues(new Uint8Array(60000)), files = [{ name: "log.json", data: new Blob(['{"é":1}']) }, { name: "photos/local-photo%3Aa.jpg", data: new Blob([photo]) }, { name: "photos/empty.png", data: new Blob([]) }];
test("a backup is a zip any tool opens, and comes back byte for byte", async () => {
  const made = await zip(files), dir = mkdtempSync(tmpdir() + "/jaskfit-zip-");
  try { writeFileSync(dir + "/a.zip", Buffer.from(await made.arrayBuffer())); assert.match(execFileSync("python3", ["-I", "-m", "zipfile", "-t", dir + "/a.zip"]).toString(), /Done testing/); assert.match(execFileSync("python3", ["-I", "-m", "zipfile", "-l", dir + "/a.zip"]).toString(), /photos\/local-photo%3Aa\.jpg/); } finally { rmSync(dir, { recursive: true }); }
  assert.ok(await isZip(made)); const back = await unzip(made); assert.deepEqual(back.map(f => f.name), files.map(f => f.name)); assert.deepEqual(await back[1].read(), photo); assert.equal(new TextDecoder().decode(await back[0].read()), '{"é":1}'); assert.equal((await back[2].read()).length, 0);
});
test("a damaged or cut-off backup says so", async () => {
  const made = new Uint8Array(await (await zip(files)).arrayBuffer()), bent = made.slice(); bent[5000] ^= 1;
  await assert.rejects(unzip(new Blob([made.slice(0, made.length - 40)])), /damaged/); const f = await unzip(new Blob([bent])); await assert.rejects(f[1].read(), /damaged/); await f[0].read(); assert.equal(await isZip(new Blob(["{}"])), false);
});
