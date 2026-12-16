import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/controls";
import { For, Match, Show, Switch, createSignal, createMemo, createEffect, onCleanup, onMount } from "solid-js";
import { createActor, fromPromise } from "xstate";
import { Camera, ChevronLeft, ImagePlus } from "lucide-solid";
import { scanMachine } from "../machines/scan";
import { state, putEvent, putFood, deleteEvent } from "../store/store";
import { decodeBarcode, shrink } from "../services/barcode";
import { lookupBarcode, readPhoto, aiAvailable, type FoodGuess } from "../services/ai";
import { offLookup } from "../services/off";
import { quick, macrosOf } from "../domain/entry";
import { back, close, open, replace, E, unit } from "../ctx";
import { ofGrams, uid } from "../domain/calc";
import { pickFood, pickEntries } from "./pick";
import { PhotoInput } from "./PhotoButton";
import { LiveCam, type CamHandle } from "../ui/LiveCam";
import { Spinner, toast, NumInput } from "../ui/kit";
import type { Food, Macros, Meal } from "../domain/types";
import type { Target } from "../machines/app";

let pending: File | undefined, pendingCode: string | undefined;
export const setPendingPhoto = (f: File) => { pending = f; };
export const setPendingCode = (c: string) => { pendingCode = c; };
const toFood = (g: FoodGuess, source: Food["source"], barcode?: string): Food => ({ id: uid(), name: g.name, brand: g.brand, barcode, base: "g", per: g.per100, units: (g.servings ?? []).filter((s) => s.g > 0).map((s) => ({ label: s.label, amt: s.g })), source });
// Open Food Facts first; Claude only where it exists (the artifact).
const webLookup = async (code: string): Promise<Food | null> => { try { const f = await offLookup(code, uid()); if (f) return f; } catch {} if (!(await aiAvailable())) return null; const g = await lookupBarcode(code); return g ? toFood(g, "web", code) : null; };

export default function Scan(p: { target?: Target }) {
  const actor = createActor(scanMachine.provide({ actors: {
    decode: fromPromise(({ input }) => decodeBarcode(input)),
    local: fromPromise(async ({ input }) => state.foods.find((f) => f.barcode === input) ?? null),
    web: fromPromise(({ input }) => webLookup(input)),
    read: fromPromise(async ({ input }) => readPhoto(await shrink(input), state.foods.map((f) => ({ id: f.id, name: f.name })))),
  } })).start();
  const [s, setS] = createSignal(actor.getSnapshot());
  const sub = actor.subscribe(setS); onCleanup(() => { sub.unsubscribe(); actor.stop(); });
  const [url, setUrl] = createSignal<string>();
  let cam: CamHandle | undefined; let fileIn!: HTMLInputElement;
  const photo = (f: Blob) => { if (url()) URL.revokeObjectURL(url()!); setUrl(URL.createObjectURL(f)); actor.send({ type: "PHOTO", photo: f }); };
  onMount(() => { if (pending) { photo(pending); pending = undefined; } else if (pendingCode) { actor.send({ type: "CODE", code: pendingCode }); pendingCode = undefined; } });
  const st = () => s().value as string;
  const ctx = () => s().context;
  const target = () => p.target ?? "log";
  // Resolve whatever was found into one food; it goes straight into the list (grams are edited there).
  const food = createMemo<Food | undefined>(() => {
    const c = ctx();
    if (st() === "found") return c.food;
    if (st() === "guessed" && c.guess) return c.guess;
    if (st() === "read" && c.read?.kind === "label") return toFood(c.read.food, "label", c.code);
    const r = c.read;
    if (st() === "read" && r?.kind === "product") return (r.libraryId && state.foods.find((f) => f.id === r.libraryId)) || toFood(r.food, "estimate", c.code);
  });
  const [items, setItems] = createSignal<{ name: string; g: number; per100: Macros }[]>([]);
  const mealItems = createMemo(() => { const r = ctx().read; if (st() === "read" && r?.kind === "meal") { setItems(r.items); return true; } return false; });
  // A plate lands as several items in the same list.
  const logPlate = () => pickEntries(items().filter((i) => i.g > 0).map((i) => quick(i.name, i.per100, i.g)), target());
  let picked = false;
  createEffect(() => { const f = food(); if (f && !picked) { picked = true; pickFood(f, target()); } });
  const busy = () => ["decoding", "local", "web", "reading"].includes(st());
  const status = () => ({ decoding: "Looking for a barcode…", local: `Barcode ${ctx().code}`, web: `Looking up ${ctx().code}…`, reading: ctx().code ? "Reading the label…" : "Reading the photo…" } as Record<string, string>)[st()];

  return <><div class="scrim" onClick={back} /><div class="scan-sheet frost" role="dialog" aria-label="Scan">
    <div class="grab" />
    <div class="bhdr"><button class="icon-btn" aria-label="Back" onClick={back}><ChevronLeft size={22} /></button><b>{target() === "library" ? "Add to your foods" : target() === "cook" ? "Scan ingredient" : target() === "meal" ? "Scan item" : "Quick scan"}</b><span /></div>
    <div class="body" style={{ "padding-bottom": "12px" }}>
      <Switch>
        <Match when={st() === "waiting"}><span /></Match>
        <Match when={busy()}><div style={{ display: "flex", gap: "12px", "align-items": "center", "padding-top": "10px" }}><Spinner /><span>{status()}</span></div></Match>
        <Match when={food()}><div style={{ display: "flex", gap: "12px", "align-items": "center", "padding-top": "10px" }}><Spinner /><span>Adding {food()!.name}…</span></div></Match>
        <Match when={mealItems()}><div><div style={{ "font-size": "20px", "font-weight": 600 }}>On the plate</div><div class="muted" style={{ "font-size": "13px" }}>Estimated. Adjust the grams.</div>
          <div class="list" style={{ "margin-top": "8px" }}><For each={items()}>{(it, i) => <Row label={it.name} detail={`${E(ofGrams(it.per100, it.g).kcal)} ${unit()}`} end={<div style={{ width: "110px" }}><NumInput label={`${it.name} grams`} value={it.g} unit="g" onInput={(v) => setItems((l) => l.map((x, j) => j === i() ? { ...x, g: v ?? 0 } : x))} /></div>} />}</For></div>
          <Button variant="primary" size="lg" class="block" style={{ "margin-top": "14px" }} onClick={logPlate}>Add {E(items().reduce((a, it) => a + ofGrams(it.per100, it.g).kcal, 0))} {unit()}</Button></div></Match>
        <Match when={st() === "notFound"}><div><div class="mono muted" style={{ "font-size": "12px", display: "flex", gap: "8px", "align-items": "center" }}><span class="dot warn" />{ctx().code}</div>
          <div style={{ "font-size": "21px", "font-weight": 600, "margin-top": "8px" }}>New product</div><div class="muted">Shoot the nutrition panel.</div>
          <div class="row-btns" style={{ "margin-top": "14px" }}><Button variant="secondary" onClick={back}>Search instead</Button><Button variant="secondary" onClick={() => open({ name: "food", barcode: ctx().code })}>Type it in</Button></div></div></Match>
        <Match when={st() === "read" && ctx().read?.kind === "unknown"}><div><div style={{ "font-size": "18px", "font-weight": 600 }}>Couldn't tell what that is</div><div class="muted">{(ctx().read as any)?.note}</div></div></Match>
        <Match when={st() === "failed"}><div class="notice"><span class="dot bad" /><span>{ctx().error}</span></div></Match>
      </Switch>
    </div>
    {/* Conduit Viewfinder layout: a live camera card inset at the bottom, the page visible above. Barcodes are read
        straight from the live picture; the shutter is for labels and plates. */}
    <LiveCam class="scan-cam" ref={(h) => (cam = h)} onCode={(code) => { if (["waiting", "read", "failed"].includes(st())) actor.send({ type: "CODE", code }); }}>
      <Show when={url() && st() !== "waiting"}><img class="scan-shot" src={url()} alt="Your photo" style={{ opacity: busy() ? 0.55 : 1 }} /></Show>
      <div class="scan-ctl">
        <PhotoInput label="Choose from library" capture={false} class="frost scan-side" onPhoto={photo}><ImagePlus size={18} /></PhotoInput>
        <button class="scan-shutter" aria-label="Take a photo" onClick={async () => { const b = await cam?.shot(); if (b) photo(b); else fileIn.click(); }}><span><Camera size={22} /></span></button>
        <input ref={fileIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) photo(f); e.currentTarget.value = ""; }} />
        <span style={{ width: "44px" }} />
      </div>
    </LiveCam>
  </div></>;
}
