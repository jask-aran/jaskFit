import { Btn } from "../ui/food";
import { Figure, Macros as MacroBars } from "../ui/kitchen";
import { Note } from "@/components/ui/state";
import { For, Match, Show, Switch, createSignal, createMemo, createEffect, onCleanup } from "solid-js";
import { createActor } from "xstate";
import { Camera, ImagePlus } from "lucide-solid";
import { scanMachine } from "../machines/scan";
import { state } from "../store/store";
import { decodeBarcode } from "../services/barcode";
import { lookupBarcode, aiAvailable, type FoodGuess } from "../services/ai";
import { readFoodPhoto } from "../services/labelReader";
import { lookupProduct } from "../services/products";
import { quick } from "../domain/entry";
import { back, replace, E, unit } from "../ctx";
import { ofGrams, uid } from "../domain/calc";
import { createSheetSubmission } from "./submit";
import { usePicker } from "./pick";
import { PhotoInput } from "./PhotoButton";
import { LiveCam, type CamHandle } from "../ui/LiveCam";
import { Full, Spinner, NumInput } from "../ui/kit";
import type { Food, Macros } from "../domain/types";
import type { Label } from "../domain/label";
import type { Target } from "../machines/app";

const toFood = (g: FoodGuess, barcode?: string): Food => ({
  id: uid(), name: g.name, brand: g.brand, barcode, base: "g", per: g.per100,
  units: g.servings.map(s => ({ label: s.label, amt: s.g })),
});

async function webLookup(code: string, signal: AbortSignal): Promise<Food | null> {
  const found = await lookupProduct(code, signal).catch(() => null);
  if (found || signal.aborted || !(await aiAvailable()) || signal.aborted) return found;
  const g = await lookupBarcode(code);
  return g ? toFood(g, code) : null;
}

export default function Scan(p: { target?: Target; label?: { barcode?: string; name0?: string } }) {
  let scan: string | undefined;
  const { active, pickFood, pickEntries } = usePicker();
  const { submit } = createSheetSubmission();
  const target = () => p.target ?? "log";
  const actor = createActor(scanMachine({
    decode: decodeBarcode,
    local: code => state.foods.find(f => f.barcode === code),
    web: webLookup,
    async read(photo, code) {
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
    // The last photo is still over the camera: look again before taking another.
    if (st() === "failed") return actor.send({ type: "AGAIN" });
    const b = await cam?.shot();
    if (!active()) return;
    if (b) photo(b); else fileIn.click();
  };
  const onCode = (code: string) => {
    if (active() && ["waiting", "failed", "notFound"].includes(st())) { scan = undefined; actor.send({ type: "CODE", code }); }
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
  const ready = () => st() === "waiting" || (!!p.label && st() === "notFound"), found = () => !ready();
  const typeIn = (read?: { label: Label; sure: boolean; photo?: Blob }) => { if (p.label) back(); if (read || !p.label) replace({ name: "food", name0: p.label?.name0, barcode: ctx().code ?? p.label?.barcode, then: target() === "library" ? undefined : target(), read, scan }); };
  // A barcode nobody knows: typed in, or photographed from there.
  createEffect(() => { if (st() === "notFound" && !p.label) typeIn(); });
  // A label read on the phone opens as a new ingredient, to check and name.
  createEffect(() => { const r = ctx().read; if (st() === "read" && r?.kind === "figures") typeIn({ label: r.label, sure: r.sure, photo: r.photo }); });
  // The camera is the card: barcodes are read straight from the picture, the shutter is for labels and plates. What it
  // finds comes up on a card under it.
  return <Full title={p.label ? "Scan the label" : target() === "cook" ? "Scan ingredient" : "Scan food"} label="Scan" onBack={back} pane class={`wo kt scan-full ${found() ? "" : "scan-wait"}`}
    under={<div class="scan-room" data-bleed><LiveCam class={`scan-cam ${p.label ? "scan-table" : ""}`} ref={(h) => (cam = h)} onCode={onCode}>
      <Show when={url() && !ready()}><img class="scan-shot" src={url()} alt="Your photo" style={{ opacity: busy() ? 0.55 : 1 }} /></Show>
    </LiveCam>
      <Show when={ready()}><div class="scan-ctl">
        <PhotoInput label="Choose from library" capture={false} onPhoto={photo}><ImagePlus /></PhotoInput>
        <button class="scan-shutter" aria-label="Take a photo" onClick={shoot}><span><Camera size={22} /></span></button>
        <span style={{ width: "var(--pill-size)" }} />
      </div></Show>
      <input ref={fileIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) photo(f); e.currentTarget.value = ""; }} />
    </div>}
    foot={mealItems() ? <div class="wo-foot"><Btn onClick={logPlate} disabled={!(plate().kcal > 0)}>Add {E(plate().kcal)} {unit()}</Btn></div>
      : st() === "failed" ? <div class="wo-foot"><Btn small onClick={() => typeIn()}>Type it in</Btn><Btn onClick={shoot}>Try again</Btn></div> : undefined}>
    <Switch>
      <Match when={ready()}>{null}</Match>
      <Match when={busy() || st() === "adding"}><section class="pn-sec"><div class="kt-wait"><Spinner /><span>{status() ?? `Adding ${ctx().food?.name}…`}</span></div></section></Match>
      <Match when={mealItems()}><section class="pn-sec"><span class="lbl">On the plate · estimate</span><Figure n={E(plate().kcal)} /><MacroBars m={plate()} /></section>
        <section class="pn-sec"><For each={items()}>{(it, i) => <div class="pn-row kt-row"><span class="pn-two"><b>{it.name}</b><span class="mono">{E(ofGrams(it.per100, it.g).kcal)} {unit()}</span></span>
          <div style={{ width: "var(--size-5xl)" }}><NumInput label={`${it.name} grams`} value={it.g} unit="g" onInput={(v) => setItems((l) => l.map((x, j) => j === i() ? { ...x, g: v ?? 0 } : x))} /></div></div>}</For></section></Match>
      <Match when={st() === "read" && ctx().read?.kind === "unknown"}><section class="pn-sec"><div class="pn-two"><b>Couldn't tell what that is</b><span class="kt-note">{unknownNote()}</span></div></section></Match>
      <Match when={st() === "failed"}><section class="pn-sec"><Note tone="error"><span>{ctx().error}</span></Note></section></Match>
    </Switch>
  </Full>;
}
