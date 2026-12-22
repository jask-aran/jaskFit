import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import { App } from "@capacitor/app";
import { createSignal } from "solid-js";
import { createUpdater, OFFER_MS, rolledBack, UPDATE_URL, updateReceipt } from "../machines/update";
import { messageOf } from "./host";
import { toast } from "../ui/kit";
import { checkApk } from "./apkUpdates";

declare const __BUNDLE__: string;
export const BUNDLE = __BUNDLE__;
const RECEIPT = "jf.updating", REJECTED = "jf.update.rejected";

function showReceipt() {
  try {
    const raw = localStorage.getItem(RECEIPT);
    if (!raw) return;
    localStorage.removeItem(RECEIPT);
    const bad = rolledBack(raw, BUNDLE);
    if (bad) { localStorage.setItem(REJECTED, bad); toast("The update didn't start, so the last version is back"); }
    const receipt = updateReceipt(raw, BUNDLE);
    if (receipt) toast(receipt.notes ? `Updated: ${receipt.notes}` : "Updated");
  } catch { /* A missing receipt cannot prevent the next check. */ }
}

const updater = createUpdater({
  current: BUNDLE,
  now: Date.now,
  async manifest(signal) {
    const response = await fetch(UPDATE_URL + "/version.json", {
      cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    });
    if (!response.ok) throw new Error("Release manifest unavailable");
    return response.json();
  },
  list: async () => (await CapacitorUpdater.list()).bundles,
  download: ({ url, checksum, version }) => CapacitorUpdater.download({ url, checksum, version }),
  remove: id => CapacitorUpdater.delete({ id }),
  rejected: version => { try { return localStorage.getItem(REJECTED) === version; } catch { return false; } },
  offer: (notes, restart) => toast(notes ? `Update ready: ${notes}` : "Update ready", restart, "Restart", OFFER_MS),
  async apply({ manifest, id }) {
    const receipt = { from: BUNDLE, to: manifest.version, notes: manifest.notes };
    try { localStorage.setItem(RECEIPT, JSON.stringify(receipt)); } catch { /* best effort */ }
    try { await CapacitorUpdater.set({ id }); }
    catch (error) {
      try { localStorage.removeItem(RECEIPT); } catch { /* verified against the running version at boot */ }
      throw error;
    }
  },
  failed: message => toast("Could not restart: " + message),
});

// What Settings › App update shows for the interface: checked on launch and resume, or by hand, which says what went wrong.
const [webUpdate, setWebUpdate] = createSignal<"idle" | "checking" | "current" | "ready" | "failed">("idle");
export { webUpdate };
export const applyUpdate = () => updater.apply();
export async function checkWeb(byHand = false) {
  setWebUpdate("checking");
  await updater.check(byHand);
  const s = updater.state();
  setWebUpdate(s.phase === "ready" ? "ready" : s.phase === "failed" ? "failed" : s.phase === "idle" ? "current" : "checking");
  if (byHand && s.phase === "failed") toast("Could not update: " + s.note);
}

let started: Promise<void> | undefined;
async function start() {
  // A bundle that never reports readiness is rolled back by the native app.
  await CapacitorUpdater.notifyAppReady();
  showReceipt();
  if (BUNDLE === "dev") return;
  // A newer app, once downloaded, comes first: it carries its own interface. Otherwise interface updates as before.
  const check = async () => { if (!(await checkApk())) await checkWeb(); };
  void check();
  const listener = await App.addListener("resume", check);
  if (import.meta.hot) import.meta.hot.dispose(() => { updater.stop(); void listener.remove(); });
}
export function startUpdates() {
  if (!Capacitor.isNativePlatform()) return;
  return started ??= start().catch(error => {
    started = undefined;
    toast("Could not start updates: " + messageOf(error));
  });
}
