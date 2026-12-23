import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { promisify } from "node:util";
import { fits, sameness, talk } from "./talk.mjs";

// The lines are what's kept right: any core that can hold these conversations is the app. CORE="command" runs another one.
const DIR = new URL("../../protocol/", import.meta.url), schema = JSON.parse(readFileSync(new URL("schema.json", DIR), "utf8"));
const conversations = readdirSync(DIR).filter(f => f.endsWith(".jsonl")).map(f => ({ name: f.slice(0, -6), lines: readFileSync(new URL(f, DIR), "utf8").trim().split("\n").map(l => JSON.parse(l)) }));
const named = (s, tab) => tab && s === "settings" ? "settings (tab)" : s;

for (const { name, lines } of conversations) test(`a core holds the conversation "${name}"`, { concurrency: true }, async () => {
  const { say, end } = talk(), { same, theirs } = sameness();
  try {
    for (let i = 0; i < lines.length;) {
      const said = lines[i++].in, want = []; while (lines[i]?.out) want.push(lines[i++].out);
      const got = await say(theirs(said)), after = `after ${JSON.stringify(said).slice(0, 160)}`;
      assert.deepEqual(got.map(l => l.type + (l.id ?? "")), want.map(l => l.type + (l.id ?? "")), after);
      for (const [n, w] of want.entries()) { const no = same(w, got[n], w.type); assert.ok(!no, `${after}: ${no}`); }
    }
  } finally { end(); }
});

test("every line in the conversations is one the schema allows", () => {
  for (const { name, lines } of conversations) {
    const names = new Map([[0, "bar"]]);
    for (const l of lines) if (l.out) {
      if (l.out.type === "at") l.out.screens.forEach((s, i) => names.set(s.id, named(s.name, !i)));
      assert.equal(fits(schema.out, l.out), undefined, name);
      if (l.out.type === "screen") assert.equal(fits(schema.screens[names.get(l.out.id)].shows, l.out.data, names.get(l.out.id)), undefined, name);
    }
  }
});

// What no conversation can do yet, and why.
const NEEDS_A_PHONE = ["bar.photo", "bar.update", "bar.dismissUpdate", "settings (tab).update", "settingsPart.restoreEarlier", "scan.photo", "scan.again", "scan.plateAmount", "scan.logPlate", "weigh.addPhoto", "weigh.removePhoto"];
test("the conversations see every screen and do everything there is to do", () => {
  const seen = new Set(["bar"]), done = new Set();
  for (const { lines } of conversations) { const names = new Map([[0, "bar"]]); for (const l of lines) { if (l.out?.type === "at") l.out.screens.forEach((s, i) => { names.set(s.id, named(s.name, !i)); seen.add(named(s.name, !i)); }); if (l.in?.type === "act") done.add(`${names.get(l.in.screen)}.${l.in.name}`); } }
  assert.deepEqual(Object.keys(schema.screens).filter(s => !seen.has(s)), []);
  const all = Object.entries(schema.screens).flatMap(([s, x]) => Object.keys(x.acts).map(a => `${s}.${a}`));
  assert.deepEqual(all.filter(a => !done.has(a)), all.filter(a => NEEDS_A_PHONE.includes(a)));
});

test("the schema is the contracts as they are now", async () => {
  await promisify(execFile)(process.execPath, ["--conditions=browser", "--import", "./tests/register.mjs", "scripts/protocol-schema.mjs", "--check"], { cwd: new URL("../../", import.meta.url).pathname });
});
