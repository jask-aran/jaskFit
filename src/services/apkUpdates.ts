import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { OFFER_MS, UPDATE_URL, readApkManifest, type ApkManifest } from "../machines/update";
import { messageOf } from "./host";
import { toast } from "../ui/kit";

/* App (APK) updates, for what an interface update can't carry: native code, plugins, permissions. scripts/release.sh
   --apk publishes the APK and jaskfit/apk.json; on launch and resume the app reads it, downloads a newer APK in the
   background on Wi-Fi (checked against its SHA-256), then offers Install, which opens Android's installer. An app
   without the plugin (installed before this existed) skips all of it. */
interface Updater {
  download(o: { url: string; version: string; sha256: string; unmeteredOnly: boolean }): Promise<{ ready: boolean }>;
  install(o: { version: string }): Promise<{ needsPermission?: boolean }>;
}
// Held in an object: a plugin has a `then` (any name is a native method), so a promise resolving to one never settles.
const native = { plugin: registerPlugin<Updater>("JaskFitUpdater") };
const available = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("JaskFitUpdater");

let busy = false, offered: string | undefined;

async function release(): Promise<ApkManifest | undefined> {
  const response = await fetch(UPDATE_URL + "/apk.json", { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (response.status === 404) return;
  if (!response.ok) throw new Error("App release manifest unavailable");
  return readApkManifest(await response.json(), Number((await App.getInfo()).build));
}

function offer(m: ApkManifest) {
  if (offered === m.version) return;
  offered = m.version;
  toast(m.notes ? `App update ready: ${m.notes}` : "App update ready", async () => {
    try {
      const { needsPermission } = await native.plugin.install({ version: m.version });
      // Android shows its "Install unknown apps" switch; the update stays ready for the next tap.
      if (needsPermission) { offered = undefined; toast("Allow installs, then Install again"); }
    } catch (error) { offered = undefined; toast("Could not install: " + messageOf(error)); }
  }, "Install", OFFER_MS);
}

/** True when a newer app is ready and offered: it carries its own interface, so no interface update is needed. */
export async function checkApk(): Promise<boolean> {
  if (!available() || busy) return false;
  busy = true;
  try {
    const m = await release();
    if (!m) return false;
    const { ready } = await native.plugin.download({ url: m.url, version: m.version, sha256: m.sha256, unmeteredOnly: true });
    if (ready) offer(m);
    return ready;
  } catch { return false; } finally { busy = false; }
}
