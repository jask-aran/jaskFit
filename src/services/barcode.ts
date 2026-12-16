// Barcode from a still photo. Native BarcodeDetector where it exists (Android Chrome), ZXing otherwise (iOS Safari).
import { BrowserMultiFormatReader, DecodeHintType, BarcodeFormat } from "@zxing/library";

export async function decodeBarcode(file: Blob): Promise<string | null> {
  const bmp = await createImageBitmap(file);
  try {
    const BD = (window as any).BarcodeDetector;
    if (BD) {
      try { const det = new BD({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"] }); const r = await det.detect(bmp); if (r[0]?.rawValue) return r[0].rawValue; } catch {}
    }
    const hints = new Map(); hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128]); hints.set(DecodeHintType.TRY_HARDER, true);
    const reader = new BrowserMultiFormatReader(hints);
    // Try full size then a downscale; ZXing is sensitive to resolution.
    for (const max of [1600, 900]) {
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const img = new Image(); img.src = c.toDataURL("image/jpeg", 0.9); await img.decode();
      try { const r = await reader.decodeFromImageElement(img); if (r?.getText()) return r.getText(); } catch {}
    }
    return null;
  } finally { bmp.close?.(); }
}

// Downscale before sending to vision: faster upload, enough detail for a label.
export async function shrink(file: Blob, max = 1400): Promise<Blob> {
  const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.85));
}
