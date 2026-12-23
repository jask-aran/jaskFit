import { scanModel } from "../app/models/scan";
import { Btn } from "../ui/food";
import { Makeup } from "../ui/kitchen";
import { Note } from "@/components/ui/state";
import { For, Match, Show, Switch } from "solid-js";
import { Camera, ImagePlus } from "lucide-solid";
import { back, E, unit } from "../app/nav";
import { ofGrams } from "../domain/calc";
import { PhotoInput } from "./PhotoButton";
import { LiveCam, type CamHandle } from "../ui/LiveCam";
import { Full, Spinner, NumInput } from "../ui/kit";
import type { Target } from "../machines/app";

export default function Scan(p: { target?: Target; label?: { barcode?: string; name0?: string } }) {
  const { active, target, actor, st, ctx, url, photo, onCode, items, setItems, mealItems, unknownNote, logPlate, status, busy, plate, ready, found, typeIn } = scanModel(p);
  let cam: CamHandle | undefined;
  let fileIn!: HTMLInputElement;
  const shoot = async () => {
    if (st() === "adding") return;
    // The last photo is still over the camera: look again before taking another.
    if (st() === "failed") return actor.send({ type: "AGAIN" });
    const b = await cam?.shot();
    if (!active()) return;
    if (b) photo(b); else fileIn.click();
  };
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
      <Match when={mealItems()}><section class="pn-sec"><span class="lbl">On the plate · estimate</span><Makeup kcal={plate().kcal} m={plate()} /></section>
        <section class="pn-sec"><For each={items()}>{(it, i) => <div class="pn-row kt-row"><span class="pn-two"><b>{it.name}</b><span class="mono">{E(ofGrams(it.per100, it.g).kcal)} {unit()}</span></span>
          <div style={{ width: "var(--size-5xl)" }}><NumInput label={`${it.name} grams`} value={it.g} unit="g" onInput={(v) => setItems((l) => l.map((x, j) => j === i() ? { ...x, g: v ?? 0 } : x))} /></div></div>}</For></section></Match>
      <Match when={st() === "read" && ctx().read?.kind === "unknown"}><section class="pn-sec"><div class="pn-two"><b>Couldn't tell what that is</b><span class="kt-note">{unknownNote()}</span></div></section></Match>
      <Match when={st() === "failed"}><section class="pn-sec"><Note tone="error"><span>{ctx().error}</span></Note></section></Match>
    </Switch>
  </Full>;
}
