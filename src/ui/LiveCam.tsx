import { createSignal, onCleanup, onMount, Show, type JSX } from "solid-js";
import { barcodeReader, barcodeLatch } from "../services/barcode";

// A live camera in the page (Conduit's Viewfinder approach): getUserMedia into a <video>, with barcodes read
// continuously from the frames so a scan completes the moment a code is in view, no shutter needed.
// Where the camera can't open (the artifact frame, a refused permission) it shows `fallback` instead.
export type CamHandle = { shot: () => Promise<Blob | null> };

export function LiveCam(p: { onCode?: (code: string) => void; ref?: (h: CamHandle) => void; fallback?: JSX.Element; class?: string; children?: JSX.Element; front?: boolean }) {
  let video!: HTMLVideoElement;
  let stream: MediaStream | null = null, timer = 0, stopped = false;
  const [live, setLive] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  function release() {
    clearTimeout(timer);
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    if (video) video.srcObject = null;
  }
  function listen() {
    const reader = barcodeReader(), accept = barcodeLatch();
    const tick = async () => {
      if (stopped) return;
      const code = video.videoWidth ? await reader.detect(video).catch(() => null) : null;
      if (stopped) return;
      if (accept(code, performance.now()) && code) {
        navigator.vibrate?.(30);
        p.onCode?.(code);
      }
      if (!stopped) timer = window.setTimeout(tick, reader.delay());
    };
    void tick();
  }

  onMount(async () => {
    p.ref?.({ shot: () => new Promise((r) => { if (stopped || !video?.videoWidth) return r(null); const c = document.createElement("canvas"); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext("2d")!.drawImage(video, 0, 0); c.toBlob((b) => r(b), "image/jpeg", 0.92); }) });
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: p.front ? "user" : "environment", // Reading a label's small print from a frame needs the detail; a face doesn't.
        ...(p.front ? { width: { ideal: 1280 }, height: { ideal: 960 } } : { width: { ideal: 2560 }, height: { ideal: 1920 } }) } });
      if (stopped) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      video.srcObject = s;
      await video.play();
      if (stopped) return;
      setLive(true);
      if (p.onCode) listen();
    } catch {
      release();
      if (!stopped) setFailed(true);
    }
  });
  onCleanup(() => { stopped = true; release(); });

  return <div class={`cam ${p.class ?? ""}`} data-live={live() ? "" : undefined}>
    <Show when={!failed()} fallback={p.fallback}><video ref={video} playsinline muted autoplay aria-hidden="true" /></Show>
    <i class="c tl" /><i class="c tr" /><i class="c bl" /><i class="c br" />
    {p.children}
  </div>;
}
