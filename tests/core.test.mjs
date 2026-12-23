import assert from "node:assert/strict";
import { test } from "node:test";
import { localStore } from "./fixtures.mjs";

// What a native UI would have: lines of JSON each way, and nothing else.
test("a UI that only speaks JSON eats from a pot, throws some out and takes it back", async () => {
  const { putEvent } = await localStore();
  const { startCore } = await import("../src/app/core.ts");
  await putEvent({ id: "pot1", kind: "cook", at: Date.now(), name: "Rice pot", cookedG: 400, serves: 4,
    ingredients: [{ id: "i1", name: "Rice", src: { kind: "quick" }, base: "g", per: { kcal: 1.3, p: 0.03, c: 0.28, f: 0 }, amt: 400 }] }, "absent");
  const lines = [], core = startCore(line => { assert.equal(typeof line, "string"); lines.push(JSON.parse(line)); });
  const say = m => core.send(JSON.stringify(m)), last = type => lines.findLast(l => l.type === type);
  const on = name => { const id = last("at").screens.findLast(s => s.name === name)?.id; return { id, data: () => lines.findLast(l => l.type === "screen" && l.id === id)?.data }; };
  const until = async (test, what) => { for (let i = 0; i < 100; i++) { if (test()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail("Waited for " + what); };

  say({ type: "go", event: { type: "VIEW", view: "fridge" } });
  const fridge = on("fridge"); assert.deepEqual([fridge.data().portions, fridge.data().pots[0].left, fridge.data().pots[0].of], [4, 4, 4]);
  say({ type: "act", screen: fridge.id, name: "eat", args: { pot: "pot1" } });
  await until(() => fridge.data().pots[0].left === 3, "a portion eaten");
  say({ type: "action", id: last("say").id }); await until(() => fridge.data().pots[0].left === 4, "Undo");

  say({ type: "go", event: { type: "OPEN", sheet: { name: "eatCook", cookId: "pot1" } } });
  const pot = on("eatCook"); assert.equal(pot.data().taking.count, 1);
  say({ type: "act", screen: pot.id, name: "more" }); assert.equal(pot.data().taking.g, 150);
  say({ type: "act", screen: pot.id, name: "throwOut" }); await until(() => last("ask"), "the question");
  assert.match(last("ask").question, /Throw out 1\.5 portions of Rice pot/);
  say({ type: "answer", id: last("ask").id, yes: true });
  await until(() => last("at").screens.length === 1, "the pot closed"); assert.equal(fridge.data().pots[0].left, 2.5);
  assert.throws(() => say({ type: "act", screen: pot.id, name: "eat" }), /No eat on screen/);

  say({ type: "go", event: { type: "OPEN", sheet: { name: "goals" } } }); assert.equal(on("goals").data(), null, "a screen with no contract says so");
  say({ type: "go", event: { type: "CLOSE" } }); say({ type: "go", event: { type: "VIEW", view: "day" } });
  assert.equal(on("day").data().meals.length, on("day").data().meals.filter(m => m.foods.length === 0).length);
  core.stop();
});
