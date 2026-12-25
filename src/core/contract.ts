import type { Activity } from "../domain/types";
import type { Entry, Macros } from "../domain/types";
import { state } from "../app/log";
import { figureOf, twoPart } from "../app/names";
import { takenText } from "../domain/amount";
import { macrosOf } from "../domain/entry";

/* What a screen says and what can be done on it, in plain data. show() is everything on it; acts are its named actions,
   each with a check on what it's given, which is also its JSON Schema (schema.ts writes them all out for a native UI). */

export type Check<T = unknown> = { schema: Record<string, unknown>; is: (v: unknown) => boolean; optional?: true; readonly type?: T };
type Of<C> = C extends Check<infer T> ? T : never;
type Shape = Record<string, Check>;
// One that may be left out may be left out of the type too.
type Loose<S> = { [K in keyof S]: undefined extends Of<S[K]> ? K : never }[keyof S];
type Obj<S extends Shape> = { [K in Exclude<keyof S, Loose<S>>]: Of<S[K]> } & { [K in Loose<S>]?: Of<S[K]> };
export const check = <T>(schema: Record<string, unknown>, is: (v: unknown) => boolean): Check<T> => ({ schema, is });

export const str = check<string>({ type: "string" }, v => typeof v === "string");
export const num = check<number>({ type: "number" }, v => typeof v === "number" && Number.isFinite(v));
export const int = check<number>({ type: "integer" }, v => Number.isSafeInteger(v));
export const bool = check<boolean>({ type: "boolean" }, v => typeof v === "boolean");
export const one = <const T extends string>(...of: readonly T[]) => check<T>({ enum: of }, v => of.includes(v as T));
export const list = <T>(of: Check<T>) => check<T[]>({ type: "array", items: of.schema }, v => Array.isArray(v) && v.every(of.is));
/** Left out leaves it as it is; null clears it. */
export const maybe = <T>(of: Check<T>): Check<T | null | undefined> => ({ schema: { anyOf: [of.schema, { type: "null" }] }, is: v => v === undefined || v === null || of.is(v), optional: true });
export const obj = <S extends Shape>(of: S) => check<Obj<S>>({ type: "object", additionalProperties: false, properties: Object.fromEntries(Object.entries(of).map(([k, c]) => [k, c.schema])), required: Object.keys(of).filter(k => !of[k].optional) },
  v => typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).every(k => Object.hasOwn(of, k)) && Object.entries(of).every(([k, c]) => c.is((v as Record<string, unknown>)[k])));

export type Act<A = never> = { args?: Check; gives?: true; run: (args: A) => unknown };
export function act(run: () => unknown): Act<void>;
export function act<S extends Shape>(args: S, run: (args: Obj<S>) => unknown): Act<Obj<S>>;
export function act(a: Shape | (() => unknown), run?: (args: never) => unknown): Act { return typeof a === "function" ? { run: a } : { args: obj(a), run: run! }; }
/** An act that answers: what it returns is sent back as a result (an export, a photo's bytes). */
export const gives = <A>(a: Act<A>): Act<A> => ({ ...a, gives: true });

export type Contract = { show: () => unknown; acts: Record<string, Act> };
/** Whether an action takes what it was given. */
export const takes = (a: Act, args: unknown) => a.args ? a.args.is(args) : args === undefined;

// ---- Pieces several screens share.
export const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
const potIn = (e: Entry) => { const { src } = e; return src.kind === "cook" ? { id: src.id, there: state.events.some(x => x.kind === "cook" && x.id === src.id) } : null; };
/** A food as a row: what it is, how much, and what it comes to. fromPot: the pot it came out of, and whether that's still kept. */
export const foodRow = (e: Entry) => ({ id: e.id, name: e.name, amount: takenText(e, lib()), fromPot: potIn(e), ...macros(macrosOf(e)) });
/** An exercise: its full name, the movement and which variant of it, and the drawing that shows how it's done. */
export const named = (n: string) => ({ exercise: n, ...twoPart(n), figure: figureOf(n) });
export const macros = (m: Macros) => ({ kcal: m.kcal, p: m.p, c: m.c, f: m.f });
/** A line with gaps in it: a day there's nothing for is null. */
export const gaps = (line: readonly (number | undefined)[]) => line.map(v => v !== undefined && Number.isFinite(v) ? v : null);
export const orUndefined = <T>(v: T | null | undefined) => v ?? undefined;
/** A picture: a data URL over JSON. A UI in the same process hands over the file itself. */
export const picture = check<string | Blob>({ type: "string", pattern: "^data:" }, v => v instanceof Blob || typeof v === "string" && v.startsWith("data:"));
/** Any file, the same way. */
export const file = check<string | Blob>({ type: "string", pattern: "^data:" }, v => v instanceof Blob || typeof v === "string" && v.startsWith("data:"));
export function blobOf(dataUrl: string | Blob) {
  if (typeof dataUrl !== "string") return dataUrl;
  const [, type, body] = /^data:([\w.+-]+\/[\w.+-]+);base64,(.*)$/s.exec(dataUrl) ?? []; if (!type) throw new Error("A photo has to be a base64 data URL");
  return new Blob([Uint8Array.from(atob(body), c => c.charCodeAt(0))], { type });
}
export async function dataUrlOf(blob: Blob) { let s = ""; for (const b of new Uint8Array(await blob.arrayBuffer())) s += String.fromCharCode(b); return `data:${blob.type || "application/octet-stream"};base64,${btoa(s)}`; }
export const ACTIVITY = check<Activity>({ enum: [1.2, 1.375, 1.55, 1.725, 1.9] }, v => [1.2, 1.375, 1.55, 1.725, 1.9].includes(v as number));
