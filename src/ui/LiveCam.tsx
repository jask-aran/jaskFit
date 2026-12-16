import { createSignal, onCleanup, onMount, Show, type JSX } from "solid-js";
import { MultiFormatReader, HTMLCanvasElementLuminanceSource, BinaryBitmap, HybridBinarizer, DecodeHintType, BarcodeFormat } from "@zxing/library";

// A live camera in the page (Conduit's Viewfinder approach): getUserMedia into a <video>, with barcodes read
// continuously from the frames so a scan completes the moment a code is in view, no shutter needed.
// Where the camera can't open (the artifact frame, a refused permission) it shows `fallback` instead.
export type CamHandle = { shot: () => Promise<Blob | null> };
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"];

export function LiveCam(p: { onCode?: (code: string) => void; ref?: (h: CamHandle) => void; fallback?: JSX.Element; class?: string; children?: JSX.Element; front?: boolean }) {
  let video!: HTMLVideoElement;
  let stream: MediaStream | null = null, timer = 0, stopped = false, done = false;
  const [live, setLive] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  const BD = (window as any).BarcodeDetector;
  const det = BD ? new BD({ formats: FORMATS }) : null;
  let zx: MultiFormatReader | null = null;
  const canvas = document.createElement("canvas");

  const tick = async () => {
    if (stopped || done || !video.videoWidth) { timer = window.setTimeout(tick, 250); return; }
    let code: string | undefined;
    try {
      if (det) code = (await det.detect(video))[0]?.rawValue;
      else {
        // ZXing: decode a centred, downscaled crop each tick.
        if (!zx) { const h = new Map(); h.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128]); zx = new MultiFormatReader(); zx.setHints(h); }
        const w = 720, k = w / video.videoWidth; canvas.width = w; canvas.height = Math.round(video.videoHeight * k);
        canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
        try { code = zx.decodeWithState(new BinaryBitmap(new HybridBinarizer(new HTMLCanvasElementLuminanceSource(canvas)))).getText(); } catch {}
      }
    } catch {}
    if (code && !done) { done = true; navigator.vibrate?.(30); p.onCode?.(code); return; }
    timer = window.setTimeout(tick, det ? 120 : 300);
  };

  onMount(async () => {
    p.ref?.({ shot: () => new Promise((r) => { if (!video.videoWidth) return r(null); const c = document.createElement("canvas"); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext("2d")!.drawImage(video, 0, 0); c.toBlob((b) => r(b), "image/jpeg", 0.92); }) });
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: p.front ? "user" : "environment", width: { ideal: 1920 }, height: { ideal: 1440 } } });
      if (stopped) return s.getTracks().forEach((t) => t.stop());
      stream = s; video.srcObject = s; await video.play(); setLive(true);
      if (p.onCode) tick();
    } catch { if (!stopped) setFailed(true); }
  });
  onCleanup(() => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); });

  return <div class={`cam ${p.class ?? ""}`} data-live={live() ? "" : undefined}>
    <Show when={!failed()} fallback={p.fallback}><video ref={video} playsinline muted autoplay aria-hidden="true" /></Show>
    <i class="c tl" /><i class="c tr" /><i class="c bl" /><i class="c br" />
    {p.children}
  </div>;
}
