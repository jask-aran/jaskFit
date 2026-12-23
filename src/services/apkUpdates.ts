import { noticeUpdate } from "./updateNotice";
import { createSignal } from "solid-js";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { UPDATE_URL, readApkManifest, type ApkManifest } from "../machines/update";
import { messageOf } from "./host";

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

// What Settings › App update shows. "waiting": a newer app exists and the background check left it for Wi-Fi.
export type AppUpdate = { phase: "idle" | "checking" | "current" | "failed" } | { phase: "waiting" | "downloading" | "ready"; release: ApkManifest };
const [appUpdate, setAppUpdate] = createSignal<AppUpdate>({ phase: "idle" });
export { appUpdate, available as canUpdateApp };

let offered: string | undefined;

async function release(): Promise<ApkManifest | undefined> {
  const response = await fetch(UPDATE_URL + "/apk.json", { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (response.status === 404) return;
  if (!response.ok) throw new Error("App release manifest unavailable");
  return readApkManifest(await response.json(), Number((await App.getInfo()).build));
}

/** Opens Android's installer on the downloaded app; Android asks first. */
export async function installApp() {
  const u = appUpdate();
  if (u.phase !== "ready") return;
  try {
    const { needsPermission } = await native.plugin.install({ version: u.release.version });
    // Android shows its "Install unknown apps" switch; the update stays ready for the next tap.
    if (needsPermission) { offered = undefined; noticeUpdate({ kind: "ready", title: "Allow installs, then Install again", action: { label: "Install", run: installApp } }); }
  } catch (error) { offered = undefined; noticeUpdate({ kind: "failed", title: "Could not install: " + messageOf(error) }); }
}

function offer(m: ApkManifest) {
  if (offered === m.version) return;
  offered = m.version;
  noticeUpdate({ kind: "ready", title: "App update ready", notes: m.notes || undefined, action: { label: "Install", run: installApp } });
}

// One check at a time. Asked for by hand, it uses mobile data too and says what went wrong.
let running: Promise<boolean> | undefined;
async function run(byHand: boolean) {
  const before = appUpdate();
  if (before.phase !== "ready") setAppUpdate({ phase: "checking" });
  try {
    const m = await release();
    if (!m) { setAppUpdate({ phase: "current" }); return false; }
    if (before.phase !== "ready" || before.release.version !== m.version) setAppUpdate({ phase: "downloading", release: m });
    const { ready } = await native.plugin.download({ url: m.url, version: m.version, sha256: m.sha256, unmeteredOnly: !byHand });
    setAppUpdate({ phase: ready ? "ready" : "waiting", release: m });
    if (ready && !byHand) offer(m);
    return ready;
  } catch (error) {
    setAppUpdate(before.phase === "ready" ? before : { phase: "failed" });
    if (byHand) noticeUpdate({ kind: "failed", title: "Could not update: " + messageOf(error) });
    return false;
  }
}
const start = (byHand: boolean) => running ??= run(byHand).finally(() => { running = undefined; });

/** True when a newer app is ready and offered: it carries its own interface, so no interface update is needed. */
export async function checkApk(): Promise<boolean> {
  return available() ? start(false) : false;
}
export async function updateApp() {
  if (!available()) return;
  // Let a background check finish first, then go again without waiting for Wi-Fi if it left the download.
  await running;
  if (appUpdate().phase !== "ready") await start(true);
}
