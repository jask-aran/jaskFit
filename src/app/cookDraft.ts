import { createStore, reconcile } from "solid-js/store";
import { makeDraft, scaleDraft, type CookDraft, type Start } from "../machines/cook";
import type { Entry } from "../domain/types";
import { toast } from "../port";

export function createCookDraft() {
  const [draft, setDraft] = createStore<CookDraft>(makeDraft({ kind: "blank" }));
  const resetDraft = (source: Start = { kind: "blank" }) => setDraft(reconcile(makeDraft(source)));
  /** Puts foods in, or the one that's replacing another where that one was. Gives back whether it replaced one. */
  const putIn = (es: Entry[]) => {
    const { swap } = draft, i = swap ? draft.ingredients.findIndex(x => x.id === swap) : -1;
    setDraft("swap", undefined);
    if (i < 0 || es.length !== 1) { setDraft("ingredients", l => [...l, ...es]); return false; }
    setDraft("ingredients", l => l.map(x => x.id === swap ? { ...es[0], id: x.id } : x));
    return true;
  };
  const takeOut = (id: string) => {
    const i = draft.ingredients.findIndex(x => x.id === id), was = draft.ingredients[i]; if (!was) return;
    setDraft("ingredients", l => l.filter(x => x.id !== id));
    toast(`Removed ${was.name}`, () => setDraft("ingredients", l => l.some(x => x.id === id) ? l : [...l.slice(0, i), was, ...l.slice(i)]));
  };
  const scaleBy = (by: number) => { const { ingredients, serves, cookedG, times } = scaleDraft(draft, by); setDraft({ serves, cookedG, times }); setDraft("ingredients", ingredients); };
  return { draft, setDraft, resetDraft, putIn, takeOut, scaleBy };
}
