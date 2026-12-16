import { JSX, Show, createSignal } from "solid-js";
import { X } from "lucide-solid";

// A sheet: full-height panel over the day with a title bar and an optional sticky footer.
export function Sheet(p: { title: string; onClose: () => void; children: JSX.Element; foot?: JSX.Element; bare?: boolean }) {
  return <div class={`sheet ${p.bare ? "bare" : ""}`} role="dialog" aria-label={p.title}>
    <div class="sheet-hdr"><b>{p.title}</b><button class="icon-btn" aria-label="Close" onClick={p.onClose}><X size={22} /></button></div>
    <div class="sheet-body">{p.children}</div>
    <Show when={p.foot}><div class="sheet-foot">{p.foot}</div></Show>
  </div>;
}

export function Spinner() { return <span class="spinner" role="status" aria-label="Working" />; }

const [toastMsg, setToastMsg] = createSignal<{ text: string; undo?: () => void; action?: string } | null>(null);
let tt: number | undefined;
export const toast = (text: string, undo?: () => void, action = "Undo", ms = 4000) => { setToastMsg({ text, undo, action }); clearTimeout(tt); tt = window.setTimeout(() => setToastMsg(null), ms); };
export function Toast() {
  return <Show when={toastMsg()}>{(t) => <div class="toast" role="status"><span>{t().text}</span><Show when={t().undo}><button onClick={() => { t().undo!(); setToastMsg(null); }}>{t().action}</button></Show></div>}</Show>;
}

export const num = (s: string) => { const n = parseFloat(s.replace(",", ".")); return Number.isFinite(n) ? n : undefined; };
