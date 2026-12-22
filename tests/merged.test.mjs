import { test } from "node:test";
import assert from "node:assert/strict";
import { merged } from "../src/domain/merged.ts";
import { withExtras } from "../src/domain/catalog.ts";
import { sessions } from "../src/domain/progress.ts";
import { localStore } from "./fixtures.mjs";
import { keepPublished } from "../src/store/published.ts";

const pub = { version: 1, exercises: [{ name: "Pec deck", part: "chest", equip: "machine", replaces: ["Chest Fly Machine"] }] };
const set = (id, exercise, loadKg) => ({ id, kind: "strength", exercise, reps: 8, loadKg });
const workout = (id, at, sets, blocks) => ({ id, kind: "workout", at, name: "Push", status: "completed", activeMs: 6e5, endedAt: at + 6e5, sets, ...(blocks ? { blocks } : {}) });
const own = { id: "typed:chest fly machine", name: "Chest Fly Machine", part: "chest", equip: "machine", createdAt: 1 };

test("a typed name that turned out to be official has one history with it, and the log keeps what was typed", () => {
  const m = merged(pub), old = workout("a", 1e9, [set("1", "chest fly  machine", 40)], [{ key: "Chest Fly Machine", sets: ["1"] }]), now = workout("b", 2e9, [set("2", "Pec deck", 50)]);
  const seen = [old, now].map(m.event); assert.deepEqual(sessions(seen, "Pec deck").map(s => s.at), [1e9, 2e9]); assert.equal(old.sets[0].exercise, "chest fly  machine");
  assert.equal(seen[1], now); assert.equal(m.event(old), seen[0]); assert.equal(m.event(seen[0]), seen[0]); assert.equal(seen[0].blocks[0].key, "Pec deck");
  assert.equal(withExtras(pub, [own].filter(m.own)).variant("Chest Fly Machine").variant.name, "Pec deck"); assert.equal(m.own(own), false);
  assert.equal(m.preset({ id: "p", name: "P", exercises: [{ name: "Chest Fly Machine", sets: [{}] }] }).exercises[0].name, "Pec deck");
});
test("a workout with both keeps two blocks", () => {
  const w = merged(pub).event(workout("a", 1e9, [set("1", "Pec deck", 40), set("2", "Chest Fly Machine", 45)], [{ key: "Pec deck", sets: ["1"] }, { key: "Chest Fly Machine", sets: ["2"] }]));
  assert.equal(new Set(w.blocks.map(b => b.key)).size, 2);
});
test("an old workout can still be edited and deleted after the merge", async () => {
  const store = await localStore(); await store.putEvent(workout("a", 1e9, [set("1", "Chest Fly Machine", 40)]), "absent"); await store.putExercise(own);
  keepPublished(pub);
  const seen = store.state.events[0]; assert.equal(seen.sets[0].exercise, "Pec deck"); assert.deepEqual(store.state.exercises, []);
  await store.putEvent({ ...seen, name: "Chest day" }, seen); assert.equal(store.state.events[0].name, "Chest day");
  await store.deleteEvent(store.state.events[0]); assert.equal(store.state.events.length, 0);
  keepPublished({ version: 2, exercises: [] });
});
