// In-app updates for the installed app: on launch and whenever it comes back to the foreground, check the
// release manifest, download a newer web bundle in the background, and offer a restart into it.
// Native code changes still need a new APK; everything in src/ ships this way.
import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import { App } from "@capacitor/app";
import { toast } from "../ui/kit";

declare const __BUNDLE__: string;
export const BUNDLE = __BUNDLE__;
// jaskFit's own channel (jaskfit/ in the bucket): the old Calorie tracker app reads version.json at the root and is
// left alone.
export const UPDATE_URL = "https://calorie-tracker-updates.jaskarann-singhh.workers.dev/jaskfit";

// checksum: sha256 of the zip, hex. The updater refuses a download without one.
type Manifest = { version: string; url: string; checksum: string; notes?: string };
let busy = false;

async function check() {
  if (busy) return; busy = true;
  try {
    const m: Manifest = await (await fetch(`${UPDATE_URL}/version.json`, { cache: "no-store" })).json();
    // Versions are UTC timestamps (YYYY.MM.DD-HHMMSS), so newer sorts later; never step back to an older one.
    if (!m?.version || BUNDLE === "dev" || m.version <= BUNDLE) return;
    const list = (await CapacitorUpdater.list()).bundles;
    const have = list.find((b) => b.version === m.version && b.status === "success");
    const b = have ?? await CapacitorUpdater.download({ url: m.url.startsWith("http") ? m.url : `${UPDATE_URL}/${m.url}`, version: m.version, checksum: m.checksum });
    // Applied only when you tap Restart, so switching apps never reloads a half-made meal or cook.
    toast(m.notes ? `Update ready: ${m.notes}` : "Update ready", () => { localStorage.setItem("jf.updating", JSON.stringify({ from: BUNDLE, notes: m.notes ?? "" })); CapacitorUpdater.set({ id: b.id }); }, "Restart", 10000);
  } catch { /* offline or no manifest: try again next time */ }
  finally { busy = false; }
}

export async function startUpdates() {
  if (!Capacitor.isNativePlatform()) return;
  // Tells the updater this bundle booted fine; a bundle that never says so is rolled back.
  await CapacitorUpdater.notifyAppReady();
  // After Restart the reload is near-instant, so say that it happened (once).
  const u = localStorage.getItem("jf.updating");
  if (u) { localStorage.removeItem("jf.updating"); const { from, notes } = JSON.parse(u); if (from !== BUNDLE) toast(notes ? `Updated: ${notes}` : "Updated"); }
  check();
  App.addListener("resume", check);
}
