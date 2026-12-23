import { createComputed } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { reportSaveError } from "../port";
import { takes, type Act } from "../core/contract";

type Args<A> = A extends Act<infer T> ? T : never;
/** A screen as this UI has it: what it says as plain data, kept up to date, and its actions by name. The same contract
    a UI over JSON is given (core/core.ts), so what this one draws can be drawn by any other. */
export function screen<D, A extends Record<string, Act>>(contract: { show: () => D; acts: A }) {
  const [now, set] = createStore<{ data: D }>({ data: undefined as D });
  createComputed(() => { const data = JSON.parse(JSON.stringify(contract.show())) as D; set("data", reconcile(data as never)); });
  const act = <N extends keyof A & string>(name: N, ...[args]: Args<A[N]> extends void ? [] : [args: Args<A[N]>]) => {
    const a: Act = contract.acts[name];
    if (!takes(a, args)) throw new Error(`${name} was given the wrong arguments`);
    try { Promise.resolve(a.run(args as never)).catch(reportSaveError); } catch (e) { reportSaveError(e); }
  };
  return { get data() { return now.data; }, act };
}
