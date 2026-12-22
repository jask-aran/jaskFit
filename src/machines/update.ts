import type { BundleInfo } from "@capgo/capacitor-updater";
import { isDateKey } from "../domain/calendar";
import { record } from "../domain/parse";
import { messageOf } from "../services/host";

export const UPDATE_URL = "https://jaskfit.jask-aran.com/updates";
export const OFFER_MS = 10000;
type Manifest = { version: string; url: string; checksum: string; notes: string };
type Bundle = Pick<BundleInfo, "id" | "version" | "checksum" | "status">;
type Release = { manifest: Manifest; id: string };
type UpdateState =
  | { phase: "idle" | "stopped" }
  | { phase: "checking"; controller: AbortController }
  | { phase: "downloading"; version: string }
  | { phase: "ready"; release: Release; offeredAt: number }
  | { phase: "applying"; release: Release }
  | { phase: "failed"; note: string };

type Services = {
  current: string;
  now: () => number;
  manifest: (signal: AbortSignal) => Promise<unknown>;
  list: () => Promise<Bundle[]>;
  download: (m: Manifest) => Promise<Bundle>;
  remove: (id: string) => Promise<unknown>;
  // A version that was started and rolled back. Any other failed copy was a download cut short, worth another go.
  rejected: (version: string) => boolean;
  offer: (notes: string, restart: () => Promise<void>) => void;
  apply: (release: Release) => Promise<void>;
  failed: (message: string) => void;
};

function version(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}\.\d\d\.\d\d-(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(value)
    && isDateKey(value.slice(0, 10).replaceAll(".", "-"));
}

// Match scripts/release.sh exactly. Old manifests without a checksum and
// any path outside the app's own channel are never passed to native code.
export function readManifest(raw: unknown, current: string): Manifest | undefined {
  if (!version(current)) return;
  const m = record(raw, "release manifest");
  if (!version(m.version) || m.version <= current) return;
  const path = "bundles/" + m.version + ".zip";
  const url = UPDATE_URL + "/" + path;
  if (m.url !== path && m.url !== url) throw new Error("Unexpected update path");
  if (typeof m.checksum !== "string" || !/^[0-9a-f]{64}$/i.test(m.checksum)) throw new Error("Invalid update checksum");
  const notes = typeof m.notes === "string" ? m.notes.trim() : "";
  return { version: m.version, checksum: m.checksum.toLowerCase(), url, notes };
}

// App (APK) releases: jaskfit/apk.json, written by scripts/release.sh --apk after the APK it names. code is the
// Android versionCode (the release's minute), so a newer app has a larger one. Like the bundle manifest, nothing
// outside the app's own channel or without a SHA-256 reaches native code.
export type ApkManifest = { version: string; code: number; url: string; sha256: string; notes: string };
export function readApkManifest(raw: unknown, installedCode: number): ApkManifest | undefined {
  const m = record(raw, "app release manifest");
  if (!version(m.version) || !Number.isSafeInteger(m.code) || (m.code as number) <= 0) throw new Error("Invalid app release");
  if (!Number.isSafeInteger(installedCode) || (m.code as number) <= installedCode) return;
  const path = "apks/" + m.version + ".apk";
  if (m.url !== path) throw new Error("Unexpected app update path");
  if (typeof m.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(m.sha256)) throw new Error("Invalid app update checksum");
  return { version: m.version, code: m.code as number, url: UPDATE_URL + "/" + path, sha256: m.sha256, notes: typeof m.notes === "string" ? m.notes.trim() : "" };
}

// Malformed flags and a failed update that rolled back are not successes.
// Older versions saved only "from" and notes.
export function updateReceipt(raw: string | null, current: string): { notes: string } | undefined {
  if (!raw || !version(current)) return;
  try {
    const r = record(JSON.parse(raw), "update receipt");
    if (!version(r.from) || r.from >= current || (r.to !== undefined && r.to !== current)) return;
    return { notes: typeof r.notes === "string" ? r.notes : "" };
  } catch { return; }
}

// The version an update moved to that isn't the one running: it was rolled back.
export function rolledBack(raw: string | null, current: string): string | undefined {
  if (!raw || !version(current)) return;
  try { const r = record(JSON.parse(raw), "update receipt"); return version(r.to) && r.to !== current && r.from === current ? r.to : undefined; } catch { return; }
}

function matches(b: Bundle, m: Manifest) {
  return !!b.id && b.version === m.version && b.checksum === m.checksum &&
    (b.status === "pending" || b.status === "success");
}

// Only launch/resume requests a check. Only the offered action may switch
// bundles. Late results and actions from superseded toasts are ignored.
export function createUpdater(services: Services) {
  let state: UpdateState = { phase: "idle" };
  const active = (job: UpdateState) => state === job;

  async function restart(offer: Extract<UpdateState, { phase: "ready" }>) {
    if (!active(offer)) return;
    const job = { phase: "applying", release: offer.release } as const;
    state = job;
    try {
      await services.apply(job.release);
      // Native set() reloads the app. Stay in applying until the reload.
    } catch (error) {
      if (!active(job)) return;
      state = { phase: "failed", note: messageOf(error) };
      services.failed(state.note);
    }
  }
  // By hand, a rolled-back version is tried again too.
  async function check(byHand = false) {
    if (!version(services.current)) return;
    if (state.phase === "ready" && services.now() - state.offeredAt < OFFER_MS) return;
    if (state.phase !== "idle" && state.phase !== "failed" && state.phase !== "ready") return;
    const controller = new AbortController();
    let job: UpdateState = { phase: "checking", controller };
    state = job;
    try {
      const manifest = readManifest(await services.manifest(controller.signal), services.current);
      if (!active(job)) return;
      if (!manifest) { state = { phase: "idle" }; return; }
      const bundles = (await services.list()).filter(b => b.version === manifest.version);
      if (!active(job)) return;
      let bundle = bundles.find(b => matches(b, manifest));
      if (!bundle) {
        // Do not loop on a version that rolled back, or cut into one the native updater is still busy with.
        if ((!byHand && services.rejected(manifest.version)) || bundles.some(b => b.status === "downloading" || b.status === "deleting")) {
          state = { phase: "idle" };
          return;
        }
        job = { phase: "downloading", version: manifest.version };
        state = job;
        for (const b of bundles) if (b.status === "error") await services.remove(b.id).catch(() => {});
        if (!active(job)) return;
        bundle = await services.download(manifest);
        if (!active(job)) return;
        if (!matches(bundle, manifest)) throw new Error("Downloaded bundle does not match the release");
      }
      const offer = { phase: "ready", release: { manifest, id: bundle.id }, offeredAt: services.now() } as const;
      job = offer;
      state = offer;
      services.offer(manifest.notes, () => restart(offer));
    } catch (error) {
      if (active(job)) state = { phase: "failed", note: messageOf(error) };
    }
  }
  function stop() {
    if (state.phase === "checking") state.controller.abort();
    state = { phase: "stopped" };
  }
  // Settings' Restart, for when the offer has gone.
  const apply = async () => { if (state.phase === "ready") await restart(state); };
  return { check, apply, stop, state: (): UpdateState => state };
}
