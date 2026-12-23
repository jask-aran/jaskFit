import { createContext, useContext } from "solid-js";
import type { Sheet } from "../machines/app";
import { createCookDraft } from "./cookDraft";
import { createMealEditor } from "./mealEditor";

type Editors = {
  active: () => boolean;
  meal: ReturnType<typeof createMealEditor>;
  kitchen: ReturnType<typeof createCookDraft>;
};

// The sheet hosts are siblings in the DOM. Inherit from the preceding
// stack entry explicitly, so a leaving sheet and an incoming sheet never
// acquire one another's draft or completion callbacks.
export function createEditors(sheet: Sheet, active: () => boolean, parent?: Editors): Editors {
  return {
    active,
    meal: !parent || sheet.name === "meal" ? createMealEditor() : parent.meal,
    kitchen: !parent || sheet.name === "recipe" || sheet.name === "cook" ? createCookDraft() : parent.kitchen,
  };
}
export const EditorContext = createContext<Editors>();
export function useEditors() {
  const editors = useContext(EditorContext);
  if (!editors) throw new Error("A sheet must have an editor context");
  return editors;
}
