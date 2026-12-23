import { usePicker } from "../pick";
import { createSheetSubmission } from "../submit";
import { createActor } from "xstate";
import { scanMachine } from "../../machines/scan";
import { decodeBarcode } from "../../services/barcode";
import { state } from "../log";
import { readFoodPhoto, readPackPhoto } from "../../services/labelReader";
import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { type Food, type Macros } from "../../domain/types";
import { quick } from "../../domain/entry";
import { ofGrams, uid } from "../../domain/calc";
import { type Label } from "../../domain/label";
import { back, replace } from "../nav";
import { setPackRead } from "../packRead";
import { type Target } from "../../machines/app";
import { lookupProduct } from "../../services/products";
import { aiAvailable, lookupBarcode, type FoodGuess } from "../../services/ai";

export const toFood = (g: FoodGuess, barcode?: string): Food => ({
  id: uid(), name: g.name, brand: g.brand, barcode, base: "g", per: g.per100,
  units: g.servings.map(s => ({ label: s.label, amt: s.g })),
});
export async function webLookup(code: string, signal: AbortSignal): Promise<Food | null> {
  const found = await lookupProduct(code, signal).catch(() => null);
  if (found || signal.aborted || !(await aiAvailable()) || signal.aborted) return found;
  const g = await lookupBarcode(code);
  return g ? toFood(g, code) : null;
}

export function scanModel(p: { target?: Target; label?: { barcode?: string; name0?: string; sizes?: string } }) {
  let scan: string | undefined;
  const { active, pickFood, pickEntries } = usePicker();
  const { submit } = createSheetSubmission();
  const target = () => p.target ?? "log";
  const actor = createActor(scanMachine({
    decode: photo => p.label?.sizes ? Promise.resolve(null) : decodeBarcode(photo),
    local: code => state.foods.find(f => f.barcode === code),
    web: webLookup,
    async read(photo, code) {
      const { sizes } = p.label ?? {};
      if (sizes) { const amt = await readPackPhoto(photo); if (!active()) throw new Error("Scan closed"); setPackRead({ food: sizes, amt }); back(); return new Promise<never>(() => {}); }
      const r = await readFoodPhoto(photo, state.foods.map(({ id, name }) => ({ id, name })), code);
      scan = r.kind === "figures" || r.kind === "unknown" ? r.scan : undefined;
      if (!active()) throw new Error("Scan closed");
      if (r.kind === "unknown" && !r.note) throw new Error(r.seen ? "Couldn't make out the figures. Try again from a little further back." : "No nutrition label found in that photo.");
      if (r.kind === "product" && r.libraryId) {
        const found = state.foods.find(f => f.id === r.libraryId && (!code || code === f.barcode));
        if (found) return found;
      }
      return r.kind === "label" || r.kind === "product" ? toFood(r.food, code) : r;
    },
    async pick(f) { if (active()) await pickFood(f, target()); },
  })).start();
  // label: opened from Custom ingredient, for the photo of a label; what it reads goes back into that screen.
  if (p.label?.barcode) actor.send({ type: "LABEL", code: p.label.barcode });
  const [s, setS] = createSignal(actor.getSnapshot());
  const sub = actor.subscribe(setS);
  onCleanup(() => { sub.unsubscribe(); actor.stop(); });
  const st = () => s().value;
  const ctx = () => s().context;
  const photo = (f: Blob) => { if (active()) actor.send({ type: "PHOTO", photo: f }); };
  const onCode = (code: string) => {
    if (active() && !p.label?.sizes && ["waiting", "failed", "notFound"].includes(st())) { scan = undefined; actor.send({ type: "CODE", code }); }
  };
  const [items, setItems] = createSignal<{ name: string; g: number; per100: Macros }[]>([]);
  const mealItems = createMemo(() => {
    const r = ctx().read;
    return r?.kind === "meal" ? r.items : undefined;
  });
  createEffect(() => setItems(mealItems() ?? []));
  const unknownNote = () => { const r = ctx().read; return r?.kind === "unknown" ? r.note : ""; };
  const logPlate = () => {
    const entries = items().filter(i => i.g > 0 && Number.isFinite(i.g)).map(i => quick(i.name, i.per100, i.g));
    if (entries.length) return submit(() => pickEntries(entries, target()), () => {});
  };
  const status = () => {
    switch (st()) {
      case "decoding": return "Looking for a barcode…";
      case "lookup": return `Looking up ${ctx().code}…`;
      case "reading": return "Reading the label…";
    }
  };
  const busy = () => !!status();
  const plate = () => items().reduce((a, it) => { const m = ofGrams(it.per100, it.g); return { kcal: a.kcal + m.kcal, p: a.p + m.p, c: a.c + m.c, f: a.f + m.f }; }, { kcal: 0, p: 0, c: 0, f: 0 });
  const ready = () => st() === "waiting" || (!!p.label && st() === "notFound");
  const typeIn = (read?: { label: Label; sure: boolean; photo?: Blob; pack?: { amt: number; unit: "g" | "ml" } }) => { if (p.label) back(); if (read || !p.label) replace({ name: "food", name0: p.label?.name0, barcode: ctx().code ?? p.label?.barcode, then: target() === "library" ? undefined : target(), read, scan }); };
  // A barcode nobody knows: typed in, or photographed from there.
  createEffect(() => { if (st() === "notFound" && !p.label) typeIn(); });
  // A label read on the phone opens as a new ingredient, to check and name.
  createEffect(() => { const r = ctx().read; if (st() === "read" && r?.kind === "figures") typeIn({ label: r.label, sure: r.sure, photo: r.photo, pack: r.pack }); });
  return { active, target, actor, st, ctx, photo, onCode, items, setItems, mealItems, unknownNote, logPlate, status, busy, plate, ready, typeIn };
}
