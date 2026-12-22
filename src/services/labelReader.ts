import { Capacitor, registerPlugin } from "@capacitor/core";
import { bestLabel, readLabelText, tableIn, type Word } from "../domain/labelText";
import { uid } from "../domain/id";
import { aiAvailable, readPhoto, type ScanRead } from "./ai";
import { cropTurned, shrink } from "./barcode";
import { askLabel, keepScan, sendsLabels } from "./labelScans";

// Photos of nutrition labels. The phone reads them itself: JaskFitTextPlugin finds the words and domain/labelText.ts
// makes figures of them. A small model reads the same table through the catalog Worker, and the two are compared.
// In the hosted copy, which has no plugin, Claude reads the photo instead.
const Text = registerPlugin<{ read(o: { jpeg: string }): Promise<{ words: Word[] }> }>("JaskFitText");
const base64 = (b: Blob) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(",")[1] ?? ""); r.onerror = () => fail(r.error); r.readAsDataURL(b); });
const PHONE_PX = 2000, MODEL_PX = 1200;

export async function readFoodPhoto(photo: Blob, library: { id: string; name: string }[] = [], barcode?: string): Promise<ScanRead> {
  const native = Capacitor.isPluginAvailable("JaskFitText");
  if (!native && await aiAvailable()) return readPhoto(await shrink(photo), library);
  if (!native && !sendsLabels()) throw new Error(Capacitor.isNativePlatform() ? "Reading labels needs the newest app. Get it in Settings." : "Labels can only be read in the phone app. Type the numbers in.");
  // Shrunk for both: the phone's reader needs small print to stay legible, the model is paid and timed by the pixel.
  const jpeg = await shrink(photo, PHONE_PX), words = native ? (await Text.read({ jpeg: await base64(jpeg) }).catch(() => ({ words: [] }))).words : [];
  const mine = readLabelText(words), scan = uid(), meta = { id: scan, barcode, words, phone: mine?.label, sure: !!mine?.sure };
  const table = tableIn(words), shown = table ? await cropTurned(jpeg, table).catch(() => jpeg) : jpeg;
  // A model reads it as well, even when the phone is sure: the phone can be sure of the wrong column. It isn't waited
  // for as long then.
  const best = bestLabel(mine, await askLabel(meta, await shrink(shown, MODEL_PX), mine?.sure ? 7000 : 15000));
  // The one kept for tuning is the whole photo, whatever the model was shown.
  keepScan(meta, jpeg);
  return best ? { kind: "figures", ...best, scan, photo: shown } : { kind: "unknown", note: "", scan };
}
