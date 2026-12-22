import { Capacitor, registerPlugin } from "@capacitor/core";
import { bestLabel, betterRead, readLabelText, tableIn, type Word } from "../domain/labelText";
import { uid } from "../domain/id";
import { aiAvailable, readPhoto, type ScanRead } from "./ai";
import { cropTurned, shrink } from "./barcode";
import { askLabel, keepScan, sendsLabels } from "./labelScans";

// Photos of nutrition labels. The phone reads them itself: JaskFitTextPlugin finds the words and domain/labelText.ts
// makes figures of them. A small model reads the same table through the catalog Worker, and the two are compared.
// In the hosted copy, which has no plugin, Claude reads the photo instead.
const Text = registerPlugin<{ read(o: { jpeg: string }): Promise<{ words: Word[] }> }>("JaskFitText");
const base64 = (b: Blob) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(",")[1] ?? ""); r.onerror = () => fail(r.error); r.readAsDataURL(b); });
// A nutrition label's own words: one of these with no figures means there's a label there, only not a readable one.
const LABEL_WORD = /nutri|energy|protein|carboh|serving|sodium/i;
const PHONE_PX = 2000, MODEL_PX = 1200, KEPT_PX = 3000;

export async function readFoodPhoto(photo: Blob, library: { id: string; name: string }[] = [], barcode?: string): Promise<ScanRead> {
  const native = Capacitor.isPluginAvailable("JaskFitText");
  if (!native && await aiAvailable()) return readPhoto(await shrink(photo), library);
  if (!native && !sendsLabels()) throw new Error(Capacitor.isNativePlatform() ? "Reading labels needs the newest app. Get it in Settings." : "Labels can only be read in the phone app. Type the numbers in.");
  // Looked at twice: the whole photo, shrunk, to find the table, then just the table from the photo as taken, where its
  // small print is as sharp as it gets and nothing beside it can be mistaken for its figures.
  const jpeg = await shrink(photo, PHONE_PX), look = async (b: Blob) => native ? (await Text.read({ jpeg: await base64(b) }).catch(() => ({ words: [] }))).words : [];
  const words = await look(jpeg), table = tableIn(words), close = table && await cropTurned(photo, table, PHONE_PX, PHONE_PX).catch(() => undefined), near = close ? await look(close) : [];
  const mine = betterRead(readLabelText(words), readLabelText(near)), scan = uid(), meta = { id: scan, barcode, words, near, phone: mine?.label, sure: !!mine?.sure };
  const shown = close ? await shrink(close, MODEL_PX) : jpeg;
  // A model reads it as well, even when the phone is sure: the phone can be sure of the wrong column. It isn't waited
  // for as long then.
  const best = bestLabel(mine, await askLabel(meta, close ? shown : await shrink(jpeg, MODEL_PX), mine?.sure ? 7000 : 15000));
  // The one kept for tuning is the whole photo, sharper than either was shown.
  keepScan(meta, await shrink(photo, KEPT_PX));
  return best ? { kind: "figures", ...best, scan, photo: shown } : { kind: "unknown", note: "", scan, seen: [...words, ...near].some(w => LABEL_WORD.test(w[0])) };
}
