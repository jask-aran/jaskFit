import { createComponent, createEffect, createRoot, mapArray, onCleanup, untrack } from "solid-js";
import type { AppEvent, Sheet, View } from "../machines/app";
import { connectUi, messageOf, reportSaveError, type Feel } from "../port";
import { createEditors, EditorContext } from "../app/editors";
import { date, send as navigate, sheets, today, unit, view } from "../app/nav";
import { bar } from "./bar";
import { dataUrlOf, takes, type Contract } from "./contract";
import { PUSHED, TABS } from "./screens";

/* The app for a UI that isn't this one. Everything that crosses is a line of JSON: what's on each screen goes out
   whenever it changes, and what was done comes in by name. The UI draws the one and sends the other; it never holds a
   function, a signal or a class of ours, so either side can be replaced while the lines stay the same.

   The lines are the thing to keep right. protocol/schema.json says what they may be, and protocol/*.jsonl are whole
   conversations any core must be able to hold (README.md there). */
export const PROTOCOL = 1;
export type Out =
  | { type: "hello"; protocol: number }
  | { type: "at"; view: View; date: string; today: string; unit: string; screens: { id: number; name: string }[] }
  | { type: "screen"; id: number; data: unknown }
  | { type: "say"; id: number; text: string; action: string | null; ms: number }
  | { type: "ask"; id: number; question: string; yes: string }
  | { type: "feel"; kind: Feel }
  | { type: "result"; ref: number | null; value: unknown }
  | { type: "refused"; ref: number | null; why: string };
/** ref: the UI's own number for a line, given back with its result or refusal. */
export type In = { ref?: number } & (
  | { type: "go"; event: AppEvent }
  | { type: "act"; screen: number; name: string; args?: unknown }
  | { type: "action"; id: number }
  | { type: "answer"; id: number; yes: boolean });
/** The bar's screen: always there, and always this one. */
export const BAR = 0;

/** What an action answered, as it crosses: a file in it as a data URL. */
const wire = async (value: unknown) => typeof value === "object" && value !== null ? Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, v instanceof Blob ? await dataUrlOf(v) : v]))) : value;

export function startCore(out: (line: string) => void) {
  const tell = (m: Out) => out(JSON.stringify(m));
  let ids = 0;
  const open = new Map<number, Contract>(), actions = new Map<number, () => unknown>(), asked = new Map<number, (yes: boolean) => void>(), timers = new Set<ReturnType<typeof setTimeout>>();
  tell({ type: "hello", protocol: PROTOCOL });
  connectUi({
    say: ({ text, action, ms }) => { const id = ++ids; if (action) { actions.set(id, action.run); const t = setTimeout(() => { actions.delete(id); timers.delete(t); }, ms + 1000); timers.add(t); } tell({ type: "say", id, text, action: action?.label ?? null, ms }); },
    ask: (question, yes) => new Promise(done => { const id = ++ids; asked.set(id, done); tell({ type: "ask", id, question, yes }); }),
    feel: kind => tell({ type: "feel", kind }),
  });
  // A screen runs for as long as it's on the stack, and says what's on it when that has really changed.
  const run = (id: number, make: () => Contract) => {
    // Untracked, as a component is: what a model reads while it's being made mustn't make it again.
    const c = untrack(make); open.set(id, c); onCleanup(() => open.delete(id));
    let last = ""; createEffect(() => { const data = JSON.stringify(c.show()); if (data !== last) { last = data; out(`{"type":"screen","id":${id},"data":${data}}`); } });
  };
  const stop = createRoot(dispose => {
    type Shown = { id: number; name: string; editors?: ReturnType<typeof createEditors> };
    const base = mapArray(() => [view()], (v): Shown => { const id = ++ids; run(id, TABS[v]); return { id, name: v }; });
    const stack: Shown[] = [];
    const pushed = mapArray(sheets, (s, i): Shown => {
      const id = ++ids, editors = createEditors(s, () => sheets().at(-1) === s, stack[i() - 1]?.editors), me = { id, name: s.name, editors };
      stack[i()] = me;
      createComponent(EditorContext.Provider, { value: editors, get children() { run(id, () => (PUSHED[s.name] as (s: Sheet) => Contract)(s)); return null; } });
      return me;
    });
    // Where the app is comes before what's on it.
    createEffect(() => { const screens = [...base(), ...pushed()].map(({ id, name }) => ({ id, name })); stack.length = pushed().length; tell({ type: "at", view: view(), date: date(), today: today(), unit: unit(), screens }); });
    run(BAR, bar);
    return () => { dispose(); timers.forEach(clearTimeout); };
  });
  return {
    /** One line from the UI. Anything it can't make sense of is refused, never guessed at. */
    send(line: string) {
      let ref: number | null = null;
      const refuse = (why: string) => tell({ type: "refused", ref, why });
      let m: In; try { m = JSON.parse(line) as In; } catch { return refuse("Not JSON"); }
      ref = typeof m?.ref === "number" ? m.ref : null;
      switch (m?.type) {
        case "go": try { return navigate(m.event); } catch (e) { return refuse(messageOf(e)); }
        case "action": { const f = actions.get(m.id); if (!f) return refuse(`Nothing to do for message ${m.id}`); actions.delete(m.id); return void f(); }
        case "answer": { const f = asked.get(m.id); if (!f) return refuse(`No question ${m.id}`); asked.delete(m.id); return f(m.yes === true); }
        case "act": {
          const c = open.get(m.screen); if (!c) return refuse(`No screen ${m.screen}`);
          if (!Object.hasOwn(c.acts, m.name)) return refuse(`No ${m.name} on this screen`);
          const a = c.acts[m.name], args = m.args ?? (a.args ? {} : undefined);
          if (!takes(a, args)) return refuse(`${m.name} was given the wrong arguments`);
          const failed = (e: unknown) => { reportSaveError(e); if (a.gives) refuse(messageOf(e)); };
          try { return void Promise.resolve(a.run(args as never)).then(value => { if (a.gives) return wire(value).then(v => tell({ type: "result", ref, value: v })); }, failed); } catch (e) { return failed(e); }
        }
        default: return refuse("No such line");
      }
    },
    stop,
  };
}
