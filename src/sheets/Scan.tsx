import { Note } from "@/components/ui/state";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/controls";
import { For, Match, Show, Switch, createSignal, createMemo, createEffect, onCleanup } from "solid-js";
import { createActor } from "xstate";
import { Camera, ChevronLeft, ImagePlus } from "lucide-solid";
import { scanMachine } from "../machines/scan";
import { state } from "../store/store";
import { decodeBarcode, shrink } from "../services/barcode";
import { lookupBarcode, readPhoto, aiAvailable, type FoodGuess } from "../services/ai";
import { offLookup } from "../services/off";
import { quick } from "../domain/entry";
import { back, replace, E, unit } from "../ctx";
import { ofGrams, uid } from "../domain/calc";
import { createSheetSubmission } from "./submit";
import { usePicker } from "./pick";
import { PhotoInput } from "./PhotoButton";
import { LiveCam, type CamHandle } from "../ui/LiveCam";
import { Spinner, NumInput } from "../ui/kit";
import type { Food, Macros } from "../domain/types";
import type { Target } from "../machines/app";

const toFood = (g: FoodGuess, barcode?: string): Food => ({
  id: uid(), name: g.name, brand: g.brand, barcode, base: "g", per: g.per100,
  units: g.servings.map(s => ({ label: s.label, amt: s.g })),
});

async function webLookup(code: string, signal: AbortSignal): Promise<Food | null> {
  const found = await offLookup(code, uid(), signal).catch(() => null);
  if (found || signal.aborted || !(await aiAvailable()) || signal.aborted) return found;
  const g = await lookupBarcode(code);
  return g ? toFood(g, code) : null;
}

export default function Scan(p: { target?: Target }) {
  const { active, pickFood, pickEntries } = usePicker();
  const { submit } = createSheetSubmission();
  const target = () => p.target ?? "log";
  const actor = createActor(scanMachine({
    decode: decodeBarcode,
    local: code => state.foods.find(f => f.barcode === code),
    web: webLookup,
    async read(photo, code) {
      const image = await shrink(photo);
      if (!active()) throw new Error("Scan closed");
      const r = await readPhoto(image, state.foods.map(({ id, name }) => ({ id, name })));
      if (r.kind === "product" && r.libraryId) {
        const found = state.foods.find(f => f.id === r.libraryId && (!code || code === f.barcode));
        if (found) return found;
      }
      return r.kind === "label" || r.kind === "product" ? toFood(r.food, code) : r;
    },
    async pick(f) { if (active()) await pickFood(f, target()); },
  })).start();
  const [s, setS] = createSignal(actor.getSnapshot());
  const sub = actor.subscribe(setS);
  onCleanup(() => { sub.unsubscribe(); actor.stop(); });
  const st = () => s().value;
  const ctx = () => s().context;
  const source = createMemo(() => ctx().photo);
  const url = createMemo(() => {
    const image = source();
    if (!image) return;
    const objectUrl = URL.createObjectURL(image);
    onCleanup(() => URL.revokeObjectURL(objectUrl));
    return objectUrl;
  });
  let cam: CamHandle | undefined;
  let fileIn!: HTMLInputElement;
  const photo = (f: Blob) => { if (active()) actor.send({ type: "PHOTO", photo: f }); };
  const shoot = async () => {
    if (st() === "adding") return;
    const b = await cam?.shot();
    if (!active()) return;
    if (b) photo(b); else fileIn.click();
  };
  const onCode = (code: string) => {
    if (active() && ["waiting", "failed", "notFound"].includes(st())) actor.send({ type: "CODE", code });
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
      case "reading": return ctx().code ? "Reading the label…" : "Reading the photo…";
    }
  };
  const busy = () => !!status();

  return <div class="full scan-full" role="dialog" aria-label="Scan">
    <div class="bhdr"><button class="icon-btn" aria-label="Back" onClick={back}><ChevronLeft size={22} /></button><b>{target() === "library" ? "Add to your foods" : target() === "cook" ? "Scan ingredient" : target() === "meal" ? "Scan item" : "Quick scan"}</b><div /></div>
    <div class="body" style={{ "padding-bottom": "var(--space-lg)" }}>
      <Switch>
        <Match when={st() === "waiting"}><span /></Match>
        <Match when={busy()}><div style={{ display: "flex", gap: "var(--space-lg)", "align-items": "center", "padding-top": "var(--space-md)" }}><Spinner /><span>{status()}</span></div></Match>
        <Match when={st() === "adding"}><div style={{ display: "flex", gap: "var(--space-lg)", "align-items": "center", "padding-top": "var(--space-md)" }}><Spinner /><span>Adding {ctx().food?.name}…</span></div></Match>
        <Match when={mealItems()}><div><div style={{ "font-size": "var(--text-title)", "font-weight": 600 }}>On the plate</div><div class="muted" style={{ "font-size": "var(--text-row)" }}>Estimated. Adjust the grams.</div>
          <div class="list" style={{ "margin-top": "var(--space-md)" }}><For each={items()}>{(it, i) => <Row label={it.name} detail={`${E(ofGrams(it.per100, it.g).kcal)} ${unit()}`} end={<div style={{ width: "var(--size-5xl)" }}><NumInput label={`${it.name} grams`} value={it.g} unit="g" onInput={(v) => setItems((l) => l.map((x, j) => j === i() ? { ...x, g: v ?? 0 } : x))} /></div>} />}</For></div>
          <Button variant="primary" size="lg" class="block" style={{ "margin-top": "var(--space-lg)" }} onClick={logPlate}>Add {E(items().reduce((a, it) => a + ofGrams(it.per100, it.g).kcal, 0))} {unit()}</Button></div></Match>
        <Match when={st() === "notFound"}><div><div class="mono muted" style={{ "font-size": "var(--text-caption)", display: "flex", gap: "var(--space-md)", "align-items": "center" }}><span class="dot warn" />{ctx().code}</div>
          <div style={{ "font-size": "var(--text-heading)", "font-weight": 600, "margin-top": "var(--space-md)" }}>New product</div><div class="muted">Shoot the nutrition panel.</div>
          <div class="row-btns" style={{ "margin-top": "var(--space-lg)" }}><Button variant="secondary" onClick={back}>Search instead</Button><Button variant="secondary" onClick={() => replace({ name: "food", barcode: ctx().code, then: target() === "library" ? undefined : target() })}>Type it in</Button></div></div></Match>
        <Match when={st() === "read" && ctx().read?.kind === "unknown"}><div><div style={{ "font-size": "var(--text-title)", "font-weight": 600 }}>Couldn't tell what that is</div><div class="muted">{unknownNote()}</div></div></Match>
        <Match when={st() === "failed"}><Note tone="error"><span>{ctx().error}</span></Note></Match>
      </Switch>
    </div>
    {/* Conduit Viewfinder layout: a live camera card inset at the bottom, the page visible above. Barcodes are read
        straight from the live picture; the shutter is for labels and plates. */}
    <LiveCam class="scan-cam" ref={(h) => (cam = h)} onCode={onCode}>
      <Show when={url() && st() !== "waiting"}><img class="scan-shot" src={url()} alt="Your photo" style={{ opacity: busy() ? 0.55 : 1 }} /></Show>
      <div class="scan-ctl">
        <PhotoInput label="Choose from library" capture={false} class="ui-frost scan-side" onPhoto={photo}><ImagePlus size={18} /></PhotoInput>
        <button class="scan-shutter" aria-label="Take a photo" onClick={shoot}><span><Camera size={22} /></span></button>
        <input ref={fileIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) photo(f); e.currentTarget.value = ""; }} />
        <span style={{ width: "var(--size-touch)" }} />
      </div>
    </LiveCam>
  </div>;
}
