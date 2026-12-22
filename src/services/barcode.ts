// One native/ZXing fallback for a still photo and live video frames.
import { MultiFormatReader, HTMLCanvasElementLuminanceSource, BinaryBitmap, HybridBinarizer, DecodeHintType, BarcodeFormat } from "@zxing/library";

type Frame = HTMLVideoElement | ImageBitmap;
type Detector = { detect(source: Frame): Promise<{ rawValue: string }[]> };
declare global {
  interface Window { BarcodeDetector?: new (options: { formats: string[] }) => Detector }
}
function nativeDetector() {
  try {
    if (window.BarcodeDetector) return new window.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"] });
  } catch { /* Some WebViews expose the API without these formats. */ }
}
// band: only the middle of the frame (where the frame marks are), which is all a live scan needs and a fraction of
// the pixels to decode.
function render(canvas: HTMLCanvasElement, source: Frame, max: number, band = false) {
  const width = "videoWidth" in source ? source.videoWidth : source.width;
  const height = "videoHeight" in source ? source.videoHeight : source.height;
  if (!width || !height) throw new Error("Empty camera frame");
  const sw = band ? width * 0.8 : width, sh = band ? height * 0.5 : height, sx = (width - sw) / 2, sy = (height - sh) / 2;
  const k = Math.min(1, max / Math.max(sw, sh));
  canvas.width = Math.max(1, Math.round(sw * k));
  canvas.height = Math.max(1, Math.round(sh * k));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not process the photo");
  context.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
}

export function barcodeReader() {
  let detector = nativeDetector();
  const canvas = document.createElement("canvas");
  let reader: MultiFormatReader | undefined;
  async function detect(source: Frame, still = false): Promise<string | null> {
    if (detector) {
      try {
        const code = (await detector.detect(source))[0]?.rawValue;
        if (code || !still) return code || null;
      } catch { detector = undefined; }
    }
    if (!reader) {
      const hints = new Map<DecodeHintType, unknown>();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128]);
      if (still) hints.set(DecodeHintType.TRY_HARDER, true);
      reader = new MultiFormatReader();
      reader.setHints(hints);
    }
    for (const max of still ? [1600, 900] : [720]) {
      render(canvas, source, max, !still);
      try {
        const image = new BinaryBitmap(new HybridBinarizer(new HTMLCanvasElementLuminanceSource(canvas)));
        const code = reader.decodeWithState(image).getText();
        if (code) return code;
      } catch { /* No barcode in this frame. */ }
    }
    return null;
  }
  return { detect, delay: () => detector ? 80 : 120 };
}

// Fire once while a code stays in view. A different product is immediate.
// A few missed frames do not count as taking the product away.
export function barcodeLatch() {
  let held: string | undefined;
  let absentSince: number | undefined;
  return (code: string | null, now: number) => {
    if (!code) {
      absentSince ??= now;
      if (now - absentSince >= 1000) held = undefined;
      return false;
    }
    const changed = held !== code || (absentSince !== undefined && now - absentSince >= 1000);
    held = code;
    absentSince = undefined;
    return changed;
  };
}

export async function decodeBarcode(file: Blob): Promise<string | null> {
  const bmp = await createImageBitmap(file);
  try { return await barcodeReader().detect(bmp, true); }
  finally { bmp.close(); }
}

export async function shrink(file: Blob, max = 1400): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    render(canvas, bmp, max);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(b => b ? resolve(b) : reject(new Error("Could not encode the photo")), "image/jpeg", 0.85);
    });
  } finally { bmp.close(); }
}

/** A straightened piece of a photo: turned by -tilt about its corner, then cut to the box (domain/labelText.ts, tableIn).
    max: its longest side. seen: the longest side of the copy the box was found in, when this is the bigger original. */
export async function cropTurned(file: Blob, box: { x: number; y: number; w: number; h: number; tilt: number }, max = 1200, seen?: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  try {
    // No further than the photo goes, or its edge would show as a black bar.
    const s = seen ? Math.max(1, Math.max(bmp.width, bmp.height) / seen) : 1, cos = Math.cos(-box.tilt), sin = Math.sin(-box.tilt), W = bmp.width / s, H = bmp.height / s;
    const xs = [0, W * cos, -H * sin, W * cos - H * sin], ys = [0, W * sin, H * cos, W * sin + H * cos], x = Math.max(box.x, Math.min(...xs)), y = Math.max(box.y, Math.min(...ys));
    const t = { tilt: box.tilt, x, y, w: Math.max(1, Math.min(box.x + box.w, Math.max(...xs)) - x), h: Math.max(1, Math.min(box.y + box.h, Math.max(...ys)) - y) };
    const canvas = document.createElement("canvas"), g = canvas.getContext("2d"), k = Math.min(2, max / (Math.max(t.w, t.h) * s));
    canvas.width = Math.max(1, Math.round(t.w * s * k)); canvas.height = Math.max(1, Math.round(t.h * s * k));
    if (!g) throw new Error("Could not process the photo");
    g.imageSmoothingQuality = "high"; g.scale(k, k); g.translate(-t.x * s, -t.y * s); g.rotate(-t.tilt); g.drawImage(bmp, 0, 0);
    return await new Promise<Blob>((done, fail) => canvas.toBlob(b => b ? done(b) : fail(new Error("Could not encode the photo")), "image/jpeg", 0.9));
  } finally { bmp.close(); }
}
