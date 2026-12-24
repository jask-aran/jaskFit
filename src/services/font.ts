import { createSignal } from "solid-js";

/* Which face the app is set in. It belongs to this phone, so it's kept beside the log, not in it: nothing to sync,
   back up, or for an older copy of the app to refuse. */
export const FONTS = [{ v: "geist", label: "Geist" }, { v: "inter", label: "Inter" }, { v: "satoshi", label: "Satoshi" }, { v: "katagami", label: "Katagami" }, { v: "katagami-round", label: "Katagami Round" }, { v: "katagami-serif", label: "Katagami Serif" }] as const;
export type Font = (typeof FONTS)[number]["v"];
const KEY = "jf.font";
const kept = (): Font => { try { const is = localStorage.getItem(KEY); return FONTS.find(f => f.v === is)?.v ?? "geist"; } catch { return "geist"; } };

const [font, set] = createSignal<Font>(kept());
export { font };
const apply = (is: Font) => { if (typeof document !== "undefined") document.documentElement.dataset.font = is; };
export function setFont(is: Font) { try { localStorage.setItem(KEY, is); } catch { /* kept for this run only */ } set(() => is); apply(is); }
export const startFont = () => apply(font());
