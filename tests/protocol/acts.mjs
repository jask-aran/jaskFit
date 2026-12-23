import { createComponent, createRoot } from "solid-js";

// Every screen's actions and what each takes, read off the contracts themselves.
const NEEDS = { amount: { entry: { id: "x", name: "x", src: { kind: "quick" }, base: "g", per: { kcal: 1, p: 0, c: 0, f: 0 }, amt: 1 }, target: "log" }, add: { target: "meal" }, eatCook: { cookId: "x" }, reconcile: { cookId: "x" }, workout: { workoutId: "x" }, exercisePage: { exercise: "Bench press, barbell" }, movement: { exercise: "Bench press" }, goalReview: { goalId: "x" }, food: { then: "meal" } };
const PARTS = ["you", "body", "weighing", "notifications", "display", "exercises", "foods", "data"];
export async function acts() {
  const { TABS, PUSHED } = await import("../../src/core/screens.ts"), { bar } = await import("../../src/core/bar.ts"), { createEditors, EditorContext } = await import("../../src/app/editors.ts");
  const read = make => createRoot(dispose => { let c; createComponent(EditorContext.Provider, { value: createEditors({ name: "meal" }, () => true), get children() { c = make(); return null; } }); const out = Object.fromEntries(Object.entries(c.acts).map(([k, a]) => [k, { takes: a.args?.schema ?? null, ...(a.gives ? { gives: true } : {}) }])); dispose(); return out; });
  const all = { bar: read(bar) };
  for (const [name, make] of Object.entries(TABS)) all[name === "settings" ? "settings (tab)" : name] = read(make);
  for (const [name, make] of Object.entries(PUSHED)) all[name] = name === "settingsPart" ? Object.assign({}, ...PARTS.map(part => read(() => make({ name, part })))) : read(() => make({ name, ...NEEDS[name] }));
  return all;
}
