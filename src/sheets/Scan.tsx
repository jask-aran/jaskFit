import * as core from "../core/food";
import { screen } from "../ui/screen";
import { useEditors } from "../app/editors";
import { Btn } from "../ui/food";
import { Makeup } from "../ui/kitchen";
import { Note } from "@/components/ui/state";
import { For, Match, Show, Switch, createSignal, onCleanup } from "solid-js";
import { Camera, ImagePlus } from "lucide-solid";
import { back, E, unit } from "../app/nav";
import { PhotoInput } from "./PhotoButton";
import { LiveCam, type CamHandle } from "../ui/LiveCam";
import { Full, Spinner, NumInput } from "../ui/kit";
import type { Target } from "../machines/app";

export default function Scan(p: { target?: Target; label?: { barcode?: string; name0?: string; sizes?: string } }) {
  const s = screen(core.scan({ name: "scan", ...p })), d = () => s.data, { active } = useEditors(), ready = () => d().looking, st = () => d().state;
  // The photo just taken stays over the camera while it's read.
  const [url, setUrl] = createSignal<string>(), forget = () => { const u = url(); if (u) URL.revokeObjectURL(u); };
  const photo = (f: Blob) => { if (!active()) return; forget(); setUrl(URL.createObjectURL(f)); s.act("photo", { dataUrl: f }); }; onCleanup(forget);
  let cam: CamHandle | undefined;
  let fileIn!: HTMLInputElement;
  const shoot = async () => {
    if (st() === "adding") return;
    // The last photo is still over the camera: look again before taking another.
    if (st() === "failed") return s.act("again");
    const b = await cam?.shot();
    if (!active()) return;
    if (b) photo(b); else fileIn.click();
  };
  // The camera is the card: barcodes are read straight from the picture, the shutter is for labels and plates. What it
  // finds comes up on a card under it.
  return <Full title={p.label?.sizes ? "Scan the size" : p.label ? "Scan the label" : p.target === "cook" ? "Scan ingredient" : "Scan food"} label="Scan" onBack={back} pane class={`wo kt scan-full ${ready() ? "scan-wait" : ""}`}
    under={<div class="scan-room" data-bleed><LiveCam class={`scan-cam ${p.label ? "scan-table" : ""}`} ref={(h) => (cam = h)} onCode={(code) => s.act("code", { code })}>
      <Show when={d().hasPhoto && url() && !ready()}><img class="scan-shot" src={url()} alt="Your photo" style={{ opacity: d().busy ? 0.55 : 1 }} /></Show>
    </LiveCam>
      <Show when={ready()}><div class="scan-ctl">
        <PhotoInput label="Choose from library" onPhoto={photo}><ImagePlus /></PhotoInput>
        <button class="scan-shutter" aria-label="Take a photo" onClick={shoot}><span><Camera size={22} /></span></button>
        <span style={{ width: "var(--pill-size)" }} />
      </div></Show>
      <input ref={fileIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) photo(f); e.currentTarget.value = ""; }} />
    </div>}
    foot={d().plate ? <div class="wo-foot"><Btn onClick={() => s.act("logPlate")} disabled={!(d().plate!.total.kcal > 0)}>Add {E(d().plate!.total.kcal)} {unit()}</Btn></div>
      : st() === "failed" ? <div class="wo-foot"><Btn small onClick={() => s.act("typeIn")}>Type it in</Btn><Btn onClick={shoot}>Try again</Btn></div> : undefined}>
    <Switch>
      <Match when={ready()}>{null}</Match>
      <Match when={d().busy || st() === "adding"}><section class="pn-sec"><div class="kt-wait"><Spinner /><span>{d().status ?? `Adding ${d().adding}…`}</span></div></section></Match>
      <Match when={d().plate}>{(plate) => <><section class="pn-sec"><span class="lbl">On the plate · estimate</span><Makeup kcal={plate().total.kcal} m={plate().total} /></section>
        <section class="pn-sec"><For each={plate().items}>{(it, i) => <div class="pn-row kt-row"><span class="pn-two"><b>{it.name}</b><span class="mono">{E(it.kcal)} {unit()}</span></span>
          <div style={{ width: "var(--size-5xl)" }}><NumInput label={`${it.name} grams`} value={it.g} unit="g" onInput={(g) => s.act("plateAmount", { i: i(), g: g ?? 0 })} /></div></div>}</For></section></>}</Match>
      <Match when={d().unknown}><section class="pn-sec"><div class="pn-two"><b>Couldn't tell what that is</b><span class="kt-note">{d().note}</span></div></section></Match>
      <Match when={st() === "failed"}><section class="pn-sec"><Note tone="error"><span>{d().error}</span></Note></section></Match>
    </Switch>
  </Full>;
}
