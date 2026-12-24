import { Capacitor, registerPlugin } from "@capacitor/core";

const native = { plugin: registerPlugin<{ begin(o: { name: string; type: string }): Promise<{ open: boolean }>; write(o: { data: string }): Promise<void>; end(o: { whole: boolean }): Promise<void> }>("JaskFitFiles") };
// A multiple of three, so each piece is whole base64.
const PIECE = 3 * 256 * 1024;
const base64 = (b: Blob) => new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(",")[1] ?? ""); r.onerror = () => reject(r.error); r.readAsDataURL(b); });

/** An app from before it could save files (its plugin comes with a new APK). */
export const canSaveFiles = () => !Capacitor.isNativePlatform() || Capacitor.isPluginAvailable("JaskFitFiles");
/** Saves a file where you say. False when you closed the page without choosing. */
export async function saveFile(name: string, file: Blob) {
  if (!Capacitor.isNativePlatform()) {
    const a = document.createElement("a"), url = URL.createObjectURL(file); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); return true;
  }
  if (!(await native.plugin.begin({ name, type: file.type })).open) return false;
  try { for (let at = 0; at < file.size; at += PIECE) await native.plugin.write({ data: await base64(file.slice(at, at + PIECE)) }); }
  catch (error) { await native.plugin.end({ whole: false }).catch(() => {}); throw error; }
  await native.plugin.end({ whole: true }); return true;
}
