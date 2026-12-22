import { createSignal } from "solid-js";
import type { Food, Macros } from "../domain/types";
import { labelValid, scaleMacros, toFood, type Label } from "../domain/label";
import { uid } from "../domain/id";
import type { ScanRead } from "../services/ai";
import { messageOf } from "../services/host";

/** Shown when the figures read from a photo don't agree with each other, or one is missing. */
export const CHECK = "Check these against the label.";

type Quick = { name: string } & Partial<Macros>;
type Draft = { name: string; barcode?: string; photo?: Blob; scan?: string } & Label;
const blank = (name: string, barcode?: string): Draft => ({ name, barcode, perUnit: "g", perAmt: 100, servingUnit: "g" });
type Mode =
  | { kind: "search"; note?: string }
  | { kind: "lookup"; code: string }
  | { kind: "quick"; data: Quick }
  | { kind: "manual"; data: Draft; note?: string }
  | { kind: "reading" | "saving"; data: Draft };

type Services = {
  active: () => boolean;
  byCode: (code: string) => Food | undefined;
  lookup: (code: string, signal: AbortSignal) => Promise<Food | null>;
  read: (photo: Blob, barcode?: string) => Promise<ScanRead>;
  save: (food: Food) => Promise<Food>;
  // Typed in or corrected here, against a barcode nobody knew.
  share?: (food: Food) => void;
  // The food as saved from a photo of a label.
  scanned?: (scan: string | undefined, food: Food) => void;
  add: (food: Food) => void;
  unitScale: () => number;
};

const valid = (m: Quick) => m.kcal !== undefined &&
  [m.kcal, m.p ?? 0, m.c ?? 0, m.f ?? 0].every(n => Number.isFinite(n) && n >= 0);

// The camera and the manual editor share one state. An asynchronous result
// belongs to the exact transition that started it, even on a rapid Back/reopen.
export function createIngredientFlow(services: Services) {
  const [mode, set] = createSignal<Mode>({ kind: "search" });
  let current: AbortController | undefined;
  function cancel() {
    current?.abort();
    current = undefined;
  }
  function start(next: Mode) {
    cancel();
    const job = new AbortController();
    current = job;
    set(next);
    return { signal: job.signal, active: () => !job.signal.aborted && services.active() };
  }
  function search() { cancel(); set({ kind: "search" }); }
  const draft = () => { const m = mode(); return "data" in m && m.kind !== "quick" ? m.data : undefined; };
  const quick = () => { const m = mode(); return m.kind === "quick" ? m.data : undefined; };
  function edit(change: Partial<Draft>) {
    const m = mode();
    if (m.kind === "manual") set({ ...m, data: { ...m.data, ...change } });
  }
  function editQuick(change: Partial<Quick>) {
    const m = mode();
    if (m.kind === "quick") set({ kind: "quick", data: { ...m.data, ...change } });
  }
  function openQuick(name: string) {
    if (mode().kind === "search") set({ kind: "quick", data: { name } });
  }
  function back() {
    const m = mode();
    if (m.kind === "saving") return true;
    search();
    return m.kind !== "search" && m.kind !== "lookup";
  }
  async function scan(code: string) {
    if (!services.active() || mode().kind !== "search" || !code) return;
    const mine = services.byCode(code);
    if (mine) return services.add(mine);
    const job = start({ kind: "lookup", code });
    let food: Food | null;
    try { food = await services.lookup(code, job.signal); }
    catch { food = null; }
    if (!job.active()) return;
    food = services.byCode(code) ?? food;
    if (!food) {
      set({ kind: "manual", data: blank("", code),
        note: "Not found. Take a photo of its nutrition label, or type the numbers." });
      return;
    }
    try {
      const saved = await services.save(food);
      if (!job.active()) return;
      search();
      services.add(saved);
    } catch (error) {
      if (job.active()) set({ kind: "search", note: messageOf(error) });
    }
  }
  async function label(photo: Blob, name: string) {
    const m = mode();
    if (!services.active() || (m.kind !== "search" && m.kind !== "manual")) return;
    const data: Draft = m.kind === "manual" ? m.data : blank(name);
    const job = start({ kind: "reading", data });
    try {
      const result = await services.read(photo, data.barcode);
      if (!job.active()) return;
      if (result.kind === "figures") {
        const { label, sure, photo: shown, scan } = result;
        set({ kind: "manual", data: { ...data, photo: shown, scan, serving: undefined, ...label, kcal: label.kcal === undefined ? undefined : Math.round(label.kcal * services.unitScale()) }, note: sure ? undefined : CHECK });
        return;
      }
      if (result.kind !== "label" && result.kind !== "product") {
        set({ kind: "manual", data: { ...data, scan: result.kind === "unknown" ? result.scan : undefined }, note: "Couldn't read a label in that photo. Type the numbers, or try again." });
        return;
      }
      const { per100, servings } = result.food;
      set({ kind: "manual", data: { ...data, ...per100, kcal: Math.round(per100.kcal * services.unitScale()),
        perUnit: "g", perAmt: 100, servingUnit: "g", serving: servings[0]?.g }, note: data.name ? undefined : "Read from the label. Give it a name." });
    } catch (error) {
      if (job.active()) set({ kind: "manual", data, note: messageOf(error) });
    }
  }
  function canSave() {
    const m = mode();
    if (m.kind !== "manual") return false;
    const d = m.data;
    return !!d.name.trim() && labelValid(d);
  }
  async function save() {
    const d = draft();
    if (!d || !canSave() || !services.active()) return;
    const job = start({ kind: "saving", data: d });
    const { base, scale, units } = toFood(d);
    const per = scaleMacros(d, scale);
    const food: Food = { id: uid(), name: d.name.trim(), barcode: d.barcode, base, per: { ...per, kcal: per.kcal / services.unitScale() }, units };
    try {
      const saved = await services.save(food);
      if (saved.barcode) services.share?.(saved);
      services.scanned?.(d.scan, saved);
      if (!job.active()) return;
      search();
      services.add(saved);
    } catch (error) {
      if (job.active()) set({ kind: "manual", data: d, note: messageOf(error) });
    }
  }
  const note = () => { const m = mode(); return "note" in m ? m.note : undefined; };
  function busy() {
    const m = mode();
    if (m.kind === "lookup") return `Looking up ${m.code}…`;
    if (m.kind === "reading") return "Reading the label…";
    if (m.kind === "saving") return "Saving…";
  }
  const canAddQuick = () => { const q = quick(); return !!q && !!q.kcal && valid(q); };
  return { mode, note, busy, draft, quick, scan, label, edit, openQuick, editQuick, canSave, canAddQuick, save, back, search, cancel };
}
