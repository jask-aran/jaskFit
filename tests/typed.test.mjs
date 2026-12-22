import { test } from "node:test";
import assert from "node:assert/strict";
import { isTyped, typedExercises } from "../src/domain/typed.ts";
import { readCustomExercise } from "../src/domain/codec.ts";
import { withExtras } from "../src/domain/catalog.ts";
import { LIBRARY } from "../src/domain/exercises.ts";

const set = (exercise, x = {}) => ({ id: "s", kind: "strength", exercise, reps: 8, loadKg: 20, ...x });
const workout = (...sets) => ({ id: "w", kind: "workout", at: 1000, name: "Old", status: "completed", activeMs: 1, sets });

test("names typed before your own exercises existed become exercises in today's form", () => {
  const got = typedExercises([workout(set(LIBRARY[0].name), set("Viking press machine"), set("viking  press Machine "), set("Ski erg", { kind: "cardio", durationSec: 60 }), set("Mystery lift"))], [{ id: "p", name: "P", exercises: [{ name: "Belt squat", sets: [{}] }] }], []);
  assert.deepEqual(got.map(e => [e.name, e.part, e.equip, e.cardio]), [["Viking press machine", "other", "machine", undefined], ["Ski erg", "cardio", "other", true], ["Mystery lift", "other", "other", undefined], ["Belt squat", "legs", "other", undefined]]);
  for (const e of got) { assert.deepEqual(readCustomExercise(e), e, "each is a valid exercise as saved"); assert(isTyped(e.id)); }
  assert.equal(withExtras(undefined, got).variant("Belt squat").movement.region, "legs", "its history now counts for its body part");
});
test("a name you already have, or that review has since covered, is left alone", () => {
  const own = [{ id: "a", name: "Belt squat", part: "legs", equip: "machine", createdAt: 1 }], published = { version: 1, exercises: [{ name: "Viking press, machine", part: "shoulders", equip: "machine", replaces: ["Viking press"] }] };
  assert.deepEqual(typedExercises([workout(set("belt squat"), set("Viking press"))], [], own, published), []);
  assert.deepEqual(typedExercises(typedExercises([], [], []), [], []), []);
});
