import { Capacitor, registerPlugin } from "@capacitor/core";
import { readLabelText, type Word } from "../domain/labelText";
import { aiAvailable, readPhoto, type ScanRead } from "./ai";
import { shrink } from "./barcode";

// Photos of nutrition labels, read on the phone itself: JaskFitTextPlugin finds the words and domain/labelText.ts makes
// figures of them. Nothing is sent anywhere. In the hosted copy, which has no plugin, Claude reads the photo instead.
const Text = registerPlugin<{ read(o: { jpeg: string }): Promise<{ words: Word[] }> }>("JaskFitText");
const base64 = (b: Blob) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(",")[1] ?? ""); r.onerror = () => fail(r.error); r.readAsDataURL(b); });

export async function readFoodPhoto(photo: Blob, library: { id: string; name: string }[] = []): Promise<ScanRead> {
  if (Capacitor.isPluginAvailable("JaskFitText")) {
    const { words } = await Text.read({ jpeg: await base64(await shrink(photo, 2000)) }), got = readLabelText(words);
    return got ? { kind: "figures", ...got } : { kind: "unknown", note: "" };
  }
  if (await aiAvailable()) return readPhoto(await shrink(photo), library);
  throw new Error(Capacitor.isNativePlatform() ? "Reading labels needs the newest app. Get it in Settings." : "Labels can only be read in the phone app. Type the numbers in.");
}
