// Scan: a live camera reads barcodes continuously. Found in your foods → amount; else Open Food Facts → amount;
// else the new-food form with the barcode filled in. Typing the number works when the camera can't.
import { Show, createSignal } from "solid-js";
import { Camera } from "lucide-solid";
import { state, putFood } from "./store/store";
import { offLookup } from "./services/off";
import { decodeBarcode } from "./services/barcode";
import { LiveCam } from "./ui/LiveCam";
import { Sheet, Spinner } from "./ui/kit";
import { close, setSheet, uid } from "./nav";

export default function Scan() {
  const [busy, setBusy] = createSignal<string>();
  const [err, setErr] = createSignal<string>();
  const [typed, setTyped] = createSignal("");
  const [camKey, setCamKey] = createSignal(0); // bump to restart the camera after a failed lookup

  const lookup = async (code: string) => {
    code = code.trim(); if (!code || busy()) return;
    setErr(); setBusy(`Looking up ${code}…`);
    const mine = state.foods.find((f) => f.barcode === code);
    if (mine) return setSheet({ name: "amount", food: mine });
    try {
      const f = await offLookup(code, uid());
      if (f) { await putFood(f); return setSheet({ name: "amount", food: f }); }
      setSheet({ name: "newFood", barcode: code });
    } catch {
      setBusy(); setErr("Couldn't reach Open Food Facts. Check your connection and try again."); setCamKey((k) => k + 1);
    }
  };
  const fromPhoto = async (f: File) => {
    setErr(); setBusy("Reading the barcode…");
    const code = await decodeBarcode(f).catch(() => null);
    setBusy(); if (code) lookup(code); else setErr("No barcode found in that photo.");
  };

  return <Sheet title="Scan barcode" onClose={close} bare bottom>
    <Show when={camKey() + 1} keyed>
      <LiveCam class="scan-cam" onCode={lookup} fallback={<div class="cam-off">
        <Camera size={28} />
        <span>The camera didn't open. Allow camera access, take a photo of the barcode, or type its number below.</span>
        <label class="btn">Take a photo<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) fromPhoto(f); e.currentTarget.value = ""; }} /></label>
      </div>}>
        <div class="scan-line" />
      </LiveCam>
    </Show>
    <div class="scan-under">
      <Show when={busy()} fallback={<Show when={err()} fallback={<p class="muted">Point the camera at a barcode.</p>}><p class="bad">{err()}</p></Show>}>
        <p class="busy"><Spinner />{busy()}</p>
      </Show>
      <form class="code-form" onSubmit={(e) => { e.preventDefault(); lookup(typed()); }}>
        <input class="input mono" inputmode="numeric" placeholder="Or type the barcode number" value={typed()} onInput={(e) => setTyped(e.currentTarget.value)} />
        <button class="btn" type="submit" disabled={!typed().trim() || !!busy()}>Look up</button>
      </form>
    </div>
  </Sheet>;
}
