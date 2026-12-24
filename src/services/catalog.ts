import { BUNDLE } from "./updates";
import { uid } from "../domain/id";

// The catalog Worker (worker/catalog): where exercises and barcode foods people add are sent. Nothing is read from it.
export const CATALOG_URL = ((import.meta.env?.VITE_CATALOG_URL as string | undefined) ?? "https://jaskfit-catalog.jask-aran.com").replace(/\/$/, "");
const INSTALL_KEY = "jf.install";
// A random id for this install, so a phone counts once; it says nothing about whose it is.
export function install() {
  try { let id = localStorage.getItem(INSTALL_KEY); if (!id) { id = uid(); localStorage.setItem(INSTALL_KEY, id); } return id; } catch { return "unknown"; }
}
/** Only the installed app sends: the preview and the tests have made-up logs. */
export const canSend = () => BUNDLE !== "dev";

/** Sends items and answers with the ids that need no resending: the ones kept, and the ones it can never take. */
export async function submit(route: "submissions" | "foods", items: ({ customId: string } | { id: string })[]): Promise<Set<string>> {
  const done = new Set<string>();
  for (let i = 0; i < items.length; i += 50) {
    const r = await fetch(`${CATALOG_URL}/v1/${route}`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ install: install(), app: BUNDLE, items: items.slice(i, i + 50) }), signal: AbortSignal.timeout(15000) });
    if (r.status !== 202) throw new Error("Catalog server said " + r.status);
    const { kept, refused } = await r.json() as { kept: string[]; refused: string[] };
    for (const id of [...kept, ...refused]) done.add(id);
  }
  return done;
}

/** Runs a send again until it works: at once, then after 5 s, 10 s and so on up to an hour. One at a time. */
export function retrying(run: () => Promise<void>, may = canSend) {
  let busy = false, again = false, wait = 5000, timer: ReturnType<typeof setTimeout> | undefined;
  return async function go(): Promise<void> {
    if (!may()) return;
    if (busy) { again = true; return; }
    busy = true; clearTimeout(timer);
    try { await run(); wait = 5000; }
    catch { timer = setTimeout(go, wait); wait = Math.min(wait * 2, 3600e3); }
    finally { busy = false; }
    if (again) { again = false; void go(); }
  };
}
