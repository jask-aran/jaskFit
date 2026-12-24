import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

/** Talks to a core over lines. CORE is the command that runs one; without it, ours. */
export function talk() {
  const [cmd, ...args] = process.env.CORE ? process.env.CORE.split(" ") : [process.execPath, "--conditions=browser", new URL("host.mjs", import.meta.url).pathname];
  const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "inherit"] }), lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  /** Sends a line and gives back everything it brought about. */
  async function say(m) {
    child.stdin.write(JSON.stringify(m) + "\n"); child.stdin.write('{"settle":true}\n');
    const out = [];
    for (;;) { const { value, done } = await lines.next(); if (done) throw new Error("The core stopped after " + JSON.stringify(m)); const l = JSON.parse(value); if (l.settled) return out; out.push(l); }
  }
  return { say, end: () => child.stdin.end() };
}

const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const CODE = /^(\w{4}-){4}\w{4}$|^\d{4} \d{4} \d{4}$/;
/** Two lines are the same if they say the same thing: a core makes its own ids, and floating point may differ in the last place. */
export function sameness() {
  const there = new Map(), back = new Map();
  const same = (want, got, at) => {
    if (typeof want === "string" && typeof got === "string") {
      // A recovery code, and the digits two phones compare, are made new each time: having one is what counts.
      if (CODE.test(want) && CODE.test(got)) return;
      const a = want.match(ID) ?? [], b = got.match(ID) ?? [];
      if (want.replace(ID, "#") !== got.replace(ID, "#")) return `${at}: wanted ${JSON.stringify(want)}, got ${JSON.stringify(got)}`;
      for (const [i, x] of a.entries()) { if ((there.get(x) ?? b[i]) !== b[i] || (back.get(b[i]) ?? x) !== x) return `${at}: a different id from the one it had`; there.set(x, b[i]); back.set(b[i], x); }
      return;
    }
    if (typeof want === "number" && typeof got === "number") return Math.abs(want - got) <= 1e-6 * Math.max(1, Math.abs(want)) ? undefined : `${at}: wanted ${want}, got ${got}`;
    if (want === null || got === null || typeof want !== "object" || typeof got !== "object") return want === got ? undefined : `${at}: wanted ${JSON.stringify(want)?.slice(0, 120)}, got ${JSON.stringify(got)?.slice(0, 120)}`;
    if (Array.isArray(want) !== Array.isArray(got)) return `${at}: a list on one side only`;
    if (Array.isArray(want) && want.length !== got.length) return `${at}: wanted ${want.length}, got ${got.length}`;
    for (const k of new Set([...Object.keys(want), ...Object.keys(got)])) { const no = same(want[k], got[k], `${at}.${k}`); if (no) return no; }
  };
  const theirs = v => JSON.parse(JSON.stringify(v).replace(ID, x => there.get(x) ?? x));
  return { same, theirs };
}

/** The part of JSON Schema that protocol/schema.json uses. */
export function fits(s, v, at = "it") {
  if (s.anyOf) return s.anyOf.some(x => !fits(x, v, at)) ? undefined : `${at} is ${JSON.stringify(v)?.slice(0, 100)}, which none of its kinds allow`;
  if (s.enum) return s.enum.includes(v) ? undefined : `${at} is ${JSON.stringify(v)}, not one of ${s.enum.slice(0, 8).join(", ")}`;
  if (!s.type) return;
  const is = v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
  if (is !== (s.type === "integer" ? "number" : s.type)) return `${at} is ${is}, not ${s.type}`;
  if (is === "array") { if (s.prefixItems && v.length !== s.prefixItems.length) return `${at} has ${v.length} parts`; for (const [i, x] of v.entries()) { const no = fits(s.prefixItems?.[i] ?? s.items ?? {}, x, `${at}[${i}]`); if (no) return no; } }
  if (is === "object") {
    for (const k of s.required ?? []) if (!Object.hasOwn(v, k)) return `${at} has no ${k}`;
    for (const [k, x] of Object.entries(v)) { const of = s.properties?.[k] ?? s.additionalProperties; if (!of) return `${at} has a ${k} nobody said it would`; const no = fits(of, x, `${at}.${k}`); if (no) return no; }
  }
}
