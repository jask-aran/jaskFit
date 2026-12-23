import { createSignal, onCleanup, onMount, Show, type JSX } from "solid-js";
import { barcodeReader, barcodeLatch } from "../app/device";
import { hasNativeCam, openNativeCam } from "../app/device";

// A live camera in the page. On the phone it's the phone's own (services/nativeCam.ts), which covers this element, so
// controls go beside it and not on it. Elsewhere it's Conduit's Viewfinder approach: getUserMedia into a <video>, with barcodes read
// continuously from the frames so a scan completes the moment a code is in view, no shutter needed.
// inPage keeps it in the page on the phone too, for a camera with its controls on it.
// Where the camera can't open (the artifact frame, a refused permission) it shows `fallback` instead.
export type CamHandle = { shot: () => Promise<Blob | null> };

export function LiveCam(p: { onCode?: (code: string) => void; ref?: (h: CamHandle) => void; fallback?: JSX.Element; class?: string; children?: JSX.Element; inPage?: boolean }) {
  let video!: HTMLVideoElement, root!: HTMLDivElement, native: Awaited<ReturnType<typeof openNativeCam>> | undefined;
  let stream: MediaStream | null = null, timer = 0, stopped = false;
  const [live, setLive] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  function release() {
    clearTimeout(timer); native?.close(); native = undefined;
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    if (video) video.srcObject = null;
  }
  function hear(accept: ReturnType<typeof barcodeLatch>, code: string | null) {
    if (accept(code, performance.now()) && code) { navigator.vibrate?.(30); p.onCode?.(code); }
  }
  function listen() {
    const reader = barcodeReader(), accept = barcodeLatch();
    const tick = async () => {
      if (stopped) return;
      const code = video.videoWidth ? await reader.detect(video).catch(() => null) : null;
      if (stopped) return;
      hear(accept, code);
      if (!stopped) timer = window.setTimeout(tick, reader.delay());
    };
    void tick();
  }

  // A real photo, with the camera's own focus and processing: far sharper on small print than a frame of the video. Where
  // that can't be had, or takes too long, the frame it is.
  async function still(): Promise<Blob | null> {
    if (native) return native.shot().catch(() => null);
    const track = stream?.getVideoTracks()[0], Capture = (window as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto(o?: object): Promise<Blob>; getPhotoCapabilities(): Promise<{ imageWidth?: { max: number }; imageHeight?: { max: number } }> } }).ImageCapture;
    if (!track || !Capture || p.inPage) return null;
    const late = new Promise<null>(r => setTimeout(() => r(null), 4000));
    const take = async () => {
      const c = new Capture(track), can = await c.getPhotoCapabilities(), w = can.imageWidth?.max, h = can.imageHeight?.max;
      // At most about 12 megapixels: more is slow to open and no easier to read.
      const k = w && h ? Math.min(1, 4000 / Math.max(w, h)) : 1;
      const b = await c.takePhoto(w && h ? { imageWidth: Math.round(w * k), imageHeight: Math.round(h * k) } : undefined);
      return b.size ? b : null;
    };
    return Promise.race([take().catch(() => null), late]);
  }

  onMount(async () => {
    p.ref?.({ shot: async () => await still() ?? new Promise((r) => { if (stopped || !video?.videoWidth) return r(null); const c = document.createElement("canvas"); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext("2d")!.drawImage(video, 0, 0); c.toBlob((b) => r(b), "image/jpeg", 0.92); }) });
    if (!p.inPage && hasNativeCam()) try {
      const accept = barcodeLatch(), cam = await openNativeCam(root, p.onCode && (code => { if (!stopped) hear(accept, code); }));
      if (stopped) return cam.close();
      native = cam; setLive(true);
      return;
    } catch { if (stopped) return; /* the page's camera, then */ }
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", // Reading a label's small print from a frame needs the detail; a photo of you doesn't.
        ...(p.inPage ? { width: { ideal: 1280 }, height: { ideal: 960 } } : { width: { ideal: 2560 }, height: { ideal: 1920 } }) } });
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

  return <div ref={root} class={`cam ${p.class ?? ""}`} data-live={live() ? "" : undefined}>
    <Show when={!failed()} fallback={p.fallback}><video ref={video} playsinline muted autoplay aria-hidden="true" /></Show>
    <i class="c tl" /><i class="c tr" /><i class="c bl" /><i class="c br" />
    {p.children}
  </div>;
}
