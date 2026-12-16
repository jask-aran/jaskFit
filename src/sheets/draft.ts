import { createStore, reconcile } from "solid-js/store";
import { makeDraft, type Start } from "../machines/cook";

export { makeDraft } from "../machines/cook";
export const [draft, setDraft] = createStore(makeDraft({ kind: "blank" }));
export const resetDraft = (source: Start = { kind: "blank" }) => setDraft(reconcile(makeDraft(source)));
