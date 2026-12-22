import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { uid } from "../domain/id";

// The phone's own camera (JaskFitCameraPlugin), drawn over the element that keeps its place on the page. An app from
// before the plugin, and the browser, use the page's camera instead (ui/LiveCam.tsx).
type Place = { id: string; x: number; y: number; w: number; h: number; covered: boolean };
const Cam = registerPlugin<{
  open(o: Place & { radius: number; codes: boolean }): Promise<void>;
  place(o: Place): Promise<void>;
  shot(o: { id: string }): Promise<{ path: string }>;
  close(o: { id: string }): Promise<void>;
  addListener(event: "code", f: (e: { id: string; code: string }) => void): Promise<PluginListenerHandle>;
}>("JaskFitCamera");
export const hasNativeCam = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("JaskFitCamera");

// It's drawn above the whole page, so it steps aside for anything the page puts over its place: a menu, another screen.
const SPOTS = [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9], [0.5, 0.1], [0.5, 0.9]];
const isCovered = (el: Element, r: DOMRect) => SPOTS.some(([x, y]) => { const top = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); return top !== el && top?.tagName !== "VIDEO"; });

/** Opens it over `el` and keeps it there. Rejects when the camera can't be had. */
export async function openNativeCam(el: HTMLElement, onCode?: (code: string | null) => void) {
  const id = uid(), dpr = () => window.devicePixelRatio || 1;
  let frame = 0, n = 0, covered = false, last = "", stopped = false, listener: PluginListenerHandle | undefined;
  const place = (): Place => { const r = el.getBoundingClientRect(), k = dpr(); if (n++ % 6 === 0) covered = isCovered(el, r); return { id, x: r.left * k, y: r.top * k, w: r.width * k, h: r.height * k, covered }; };
  const follow = () => { if (stopped) return; const p = place(), now = JSON.stringify(p); if (now !== last) { last = now; void Cam.place(p).catch(() => {}); } frame = requestAnimationFrame(follow); };
  const close = () => { if (stopped) return; stopped = true; cancelAnimationFrame(frame); void listener?.remove(); void Cam.close({ id }).catch(() => {}); };
  try {
    if (onCode) listener = await Cam.addListener("code", e => { if (e.id === id && !stopped) onCode(e.code || null); });
    const opening = Cam.open({ ...place(), radius: (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0) * dpr(), codes: !!onCode });
    follow();
    await opening;
  } catch (error) { close(); throw error; }
  return { close, shot: async () => { const { path } = await Cam.shot({ id }); const r = await fetch(Capacitor.convertFileSrc(path)); return r.ok ? await r.blob() : null; } };
}
