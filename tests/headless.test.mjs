import assert from "node:assert/strict";
import { test } from "node:test";
import { localStore } from "./fixtures.mjs";

// The app run by something that isn't its UI: no page, only the port. What another UI would build on.
test("the kitchen works with no UI but a port", async () => {
  await localStore();
  const { createComponent, createRoot } = await import("solid-js");
  const { createEditors, EditorContext } = await import("../src/app/editors.ts");
  const { connectUi } = await import("../src/port.ts");
  const said = [], asked = [];
  connectUi({ say: m => said.push(m), ask: async q => { asked.push(q); return true; }, feel() {} });
  const { state } = await import("../src/app/log.ts");
  const { open, sheets } = await import("../src/app/nav.ts");
  const { kitchenModel } = await import("../src/app/models/kitchen.ts");
  const { eatCookModel } = await import("../src/app/models/pot.ts");
  const { eatPortion } = await import("../src/app/oneTap.ts");
  const { putEvent } = await import("../src/store/store.ts");
  const food = { id: "i1", name: "Rice", src: { kind: "quick" }, base: "g", per: { kcal: 1.3, p: 0.03, c: 0.28, f: 0 }, amt: 400 };
  const pot = { id: "pot1", kind: "cook", at: Date.now(), name: "Rice pot", ingredients: [food], cookedG: 400, serves: 4 };
  await putEvent(pot, "absent");
  await createRoot(async dispose => {
    const kitchen = kitchenModel({ page: "fridge" });
    assert.equal(kitchen.pots()[0].left, 400);
    await eatPortion(pot, Date.now());
    assert.ok(kitchen.pots()[0].left < 400, "eating leaves less in the pot");
    assert.match(said.at(-1).text, /Rice pot added to/);
    await said.at(-1).action.run();
    assert.equal(kitchen.pots()[0].left, 400, "Undo puts it back");
    const sheet = { name: "eatCook", cookId: "pot1" }; let page;
    // Reading it is what makes a provider's children.
    const shown = createComponent(EditorContext.Provider, { value: createEditors(sheet, () => true), get children() { page = eatCookModel(sheet); return null; } });
    if (typeof shown === "function") shown();
    assert.equal(page.left(), 400);
    open({ name: "eatCook", cookId: "pot1" });
    assert.equal(sheets().at(-1).name, "eatCook");
    dispose();
  });
  assert.equal(state.events.filter(e => e.kind === "meal").length, 0);
});
