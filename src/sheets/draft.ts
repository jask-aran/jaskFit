import { createStore, reconcile } from "solid-js/store";
import { makeDraft, type Start } from "../machines/cook";

export function createCookDraft() {
  const [draft, setDraft] = createStore(makeDraft({ kind: "blank" }));
  const resetDraft = (source: Start = { kind: "blank" }) => setDraft(reconcile(makeDraft(source)));
  return { draft, setDraft, resetDraft };
}
