import { Row } from "@/components/ui/row";
import { Spinner as CSpinner, Segmented, Switch as CSwitch, Field as CField, Input } from "@/components/ui/controls";
import { For, JSX, Show, createSignal, splitProps } from "solid-js";
import { ChevronLeft, ChevronRight, X } from "lucide-solid";

// The controls are Conduit's library pieces (components/ui/controls.tsx); these keep the app's call shapes.
export function Seg<T extends string>(p: { value: T; options: { v: T; label: string; aria?: string }[]; onChange: (v: T) => void; label?: string; class?: string }) {
  return <div class={p.class}><Segmented label={p.label ?? ""} value={p.value} onChange={p.onChange} options={p.options.map((o) => ({ value: o.v, label: o.label, title: o.aria }))} /></div>;
}
export function Switch(p: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <CSwitch label={p.label} checked={p.checked} onChange={p.onChange} />;
}
export function SwitchRow(p: { checked: boolean; onChange: (v: boolean) => void; title: string; sub?: string }) {
  return <Row element="label" label={p.title} detail={p.sub} end={<Switch checked={p.checked} onChange={p.onChange} label={p.title} />} />;
}
export function Field(p: { label: string; children: JSX.Element; hint?: string }) {
  return <CField label={p.label}>{p.children}<Show when={p.hint}><span class="sub muted" style={{ "font-size": "12.5px" }}>{p.hint}</span></Show></CField>;
}
export function NumInput(p: { value: number | undefined; onInput: (v: number | undefined) => void; unit?: string; step?: number; placeholder?: string; label?: string; autofocus?: boolean }) {
  return <div class="input-unit"><Input class="mono" inputmode="decimal" type="number" step={p.step ?? "any"} aria-label={p.label} placeholder={p.placeholder} autofocus={p.autofocus}
    value={p.value ?? ""} onInput={(e) => { const v = e.currentTarget.value; p.onInput(v === "" ? undefined : Number(v)); }} /><Show when={p.unit}><span>{p.unit}</span></Show></div>;
}
export function Spark(p: { vals: number[]; w?: number; h?: number }) {
  const w = p.w ?? 120, h = p.h ?? 32; const v = p.vals; if (v.length < 2) return <svg width={w} height={h} />;
  const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * w},${h - 3 - ((x - lo) / sp) * (h - 6)}`).join(" ");
  return <svg class="spark" width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none"><polyline points={pts} /></svg>;
}
// Full-screen pushed sheet: chevron left, centred title, one quiet action right.
export function Full(p: { title: string; onBack: () => void; action?: JSX.Element; children: JSX.Element; foot?: JSX.Element; close?: boolean }) {
  return <div class="full" role="dialog" aria-label={p.title}>
    <div class="bhdr"><button class="icon-btn" aria-label={p.close ? "Close" : "Back"} onClick={p.onBack}>{p.close ? <X size={20} /> : <ChevronLeft size={22} />}</button><b>{p.title}</b><div style={{ display: "flex", "justify-content": "flex-end" }}>{p.action}</div></div>
    <div class="body">{p.children}</div>
    <Show when={p.foot}><div class="foot">{p.foot}</div></Show>
  </div>;
}
// No slideovers: a small task is a full screen too, with back and its title, like every other process.
export function Sheet(p: { label: string; onClose: () => void; children: JSX.Element; foot?: JSX.Element }) {
  return <Full title={p.label} onBack={p.onClose} foot={p.foot}>{p.children}</Full>;
}
export function DateNav(p: { title: string; sub: string; onPrev: () => void; onNext: () => void }) {
  return <div class="hdr-nav">
    <button class="icon-btn" aria-label="Previous" onClick={p.onPrev}><ChevronLeft size={20} /></button>
    <div class="hdr-title"><b>{p.title}</b><span class="lbl">{p.sub}</span></div>
    <button class="icon-btn" aria-label="Next" onClick={p.onNext}><ChevronRight size={20} /></button>
  </div>;
}
export function Spinner() { return <span role="status" aria-label="Working"><CSpinner /></span>; }

const [toastMsg, setToastMsg] = createSignal<{ text: string; undo?: () => void; action?: string } | null>(null);
let tt: number | undefined;
export const toast = (text: string, undo?: () => void, action = "Undo", ms = 4000) => { setToastMsg({ text, undo, action }); clearTimeout(tt); tt = window.setTimeout(() => setToastMsg(null), ms); };
export function Toast() {
  return <Show when={toastMsg()}>{(t) => <div class="toast frost" role="status"><span>{t().text}</span><Show when={t().undo}><button onClick={() => { t().undo!(); setToastMsg(null); }}>{(t() as any).action ?? "Undo"}</button></Show></div>}</Show>;
}
