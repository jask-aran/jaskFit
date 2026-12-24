/* The one door from the app's logic to whatever UI is showing it. The logic says what happened, asks before something
   whole goes, and says what a touch should feel like; the UI connected at startup decides how that looks. Nothing under
   domain, machines, store, services or app may import a UI module (tests/architecture.test.mjs). */
export type Feel = "select" | "press" | "confirm" | "destructive" | "hold" | "open" | "dismiss" | "saved" | "finish";
export type Say = { text: string; action?: { label: string; run: () => unknown }; ms: number };
export type Ui = {
  say: (message: Say) => void;
  ask: (question: string, yes: string) => Promise<boolean>;
  feel: (kind: Feel) => void;
};
let ui: Ui | undefined;
// Said before a UI is there (an update's receipt at launch): held until one is.
let held: Say[] = [];
export function connectUi(next: Ui) { ui = next; const was = held; held = []; was.forEach(next.say); }

export const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);
export function toast(text: string, undo?: () => unknown, action = "Undo", ms = 4000) {
  const message: Say = { text, ms, action: undo && { label: action, run: async () => { try { await undo(); } catch (error) { reportSaveError(error); } } } };
  if (ui) ui.say(message); else held.push(message);
}
export const reportSaveError = (error: unknown) => { haptic("destructive"); toast("Couldn't save: " + messageOf(error)); };
let feltAt = -Infinity;
/* What each feel means, so the same thing always feels the same:
   select a value changed; press a button did something; open something appeared; hold picked up or held;
   confirm logged; saved something whole saved; finish a workout done;
   dismiss put away, or taken back with Undo; destructive refused, failed or gone for good. */
export const haptic = (kind: Feel) => { feltAt = performance.now(); ui?.feel(kind); };
/** Whether the logic or a gesture has already been felt since then, so a touch isn't felt twice. */
export const feltSince = (at: number) => feltAt >= at;

let asking = false;
/** Asks before something whole goes: a meal, a workout, a recipe, food in the bin. One question at a time, and with
    nobody there to answer the answer is no. */
export async function sure(question: string, yes: string) {
  if (asking || !ui) return false;
  asking = true;
  try { return await ui.ask(question, yes); } finally { asking = false; }
}

/** Something that can be done to a thing, as a menu offers it. */
export type Action = { label: string; run: () => void; danger?: boolean; detail?: string };
