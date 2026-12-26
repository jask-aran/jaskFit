import { createComputed, createSignal } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { reportSaveError } from "../port";
import { takes, type Act } from "../core/contract";

type Args<A> = A extends Act<infer T> ? T : never;
/** A screen as this UI has it: what it says as plain data, kept up to date, and its actions by name. The same contract
    a UI over JSON is given (core/core.ts), so what this one draws can be drawn by any other.
    lines: the parts drawn as one thing, a chart's days and points, which are read with line() and change all at once.
    Everything else is in data, where only what has changed is drawn again. */
export function screen<D, A extends Record<string, Act>, L extends keyof NonNullable<D> & string = never>(contract: { show: () => D; acts: A }, ...lines: L[]) {
  type Parts = Record<string, unknown>;
  const [now, set] = createStore<{ data: D }>({ data: undefined as D });
  const whole = Object.fromEntries(lines.map(k => { const [value, keep] = createSignal<unknown>(null); return [k, { value, keep, last: "" }]; }));
  let held = false;
  createComputed(() => {
    if (held) return;
    const said = contract.show() as Parts | null, rest = said && lines.length ? { ...said } : said;
    if (said) for (const k of lines) { const w = whole[k], json = JSON.stringify(said[k]); delete rest![k]; if (json !== w.last) { w.last = json; w.keep(() => JSON.parse(json)); } }
    set("data", reconcile(JSON.parse(JSON.stringify(rest)) as never));
  });
  /** Does an action and waits for it: what it came back with, or nothing if it failed, which has been said. */
  const ask = async <N extends keyof A & string>(name: N, ...[args]: Args<A[N]> extends void ? [] : [args: Args<A[N]>]): Promise<unknown> => {
    const a: Act = contract.acts[name];
    if (!takes(a, args)) throw new Error(`${name} was given the wrong arguments`);
    try { return await a.run(args as never); } catch (e) { reportSaveError(e); }
  };
  const act: <N extends keyof A & string>(name: N, ...args: Args<A[N]> extends void ? [] : [args: Args<A[N]>]) => void = (name, ...args) => { void ask(name, ...args); };
  return { get data() { return now.data as [L] extends [never] ? D : Omit<NonNullable<D>, L> | Extract<D, null>; }, line: <K extends L>(k: K) => whole[k].value() as NonNullable<D>[K], act, ask,
    /** Keeps showing what it shows now: for a page on its way out, whose thing is about to change or go. */
    hold: () => { held = true; } };
}
