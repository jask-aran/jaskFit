import { Segmented, Switch as CSwitch, Field as CField, Input } from "@/components/ui/controls";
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
  return <div class="row"><div class="main"><div>{p.title}</div><Show when={p.sub}><div class="sub">{p.sub}</div></Show></div><Switch checked={p.checked} onChange={p.onChange} label={p.title} /></div>;
}
export function Field(p: { label: string; children: JSX.Element; hint?: string }) {
  return <CField label={p.label}>{p.children}<Show when={p.hint}><span class="sub muted" style={{ "font-size": "12.5px" }}>{p.hint}</span></Show></CField>;
}
export function NumInput(p: { value: number | undefined; onInput: (v: number | undefined) => void; unit?: string; step?: number; placeholder?: string; label?: string; autofocus?: boolean }) {
  return <div class="input-unit"><Input class="mono" inputmode="decimal" type="number" step={p.step ?? "any"} aria-label={p.label} placeholder={p.placeholder} autofocus={p.autofocus}
    value={p.value ?? ""} onInput={(e) => { const v = e.currentTarget.value; p.onInput(v === "" ? undefined : Number(v)); }} /><Show when={p.unit}><span>{p.unit}</span></Show></div>;
}
export function Ring(p: { pct: number; over?: boolean; size?: number; children?: any }) {
  const r = 44, c = 2 * Math.PI * r;
  return <div class="ring" style={{ width: `${p.size ?? 112}px`, height: `${p.size ?? 112}px` }}>
    <svg viewBox="0 0 100 100"><defs><linearGradient id="ringg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--c)" /><stop offset="1" stop-color="var(--p)" /></linearGradient></defs><circle cx="50" cy="50" r={r} class="ring-bg" /><circle cx="50" cy="50" r={r} class="ring-fg" style={{ opacity: p.pct > 0.5 ? 1 : 0 }} data-over={p.over ? "" : undefined} stroke-dasharray={`${c * Math.min(1, Math.max(0, p.pct / 100))} ${c}`} /></svg>
    <div class="ring-in">{p.children}</div></div>;
}
export function Spark(p: { vals: number[]; w?: number; h?: number }) {
  const w = p.w ?? 120, h = p.h ?? 32; const v = p.vals; if (v.length < 2) return <svg width={w} height={h} />;
  const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * w},${h - 3 - ((x - lo) / sp) * (h - 6)}`).join(" ");
  return <svg class="spark" width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none"><polyline points={pts} /></svg>;
}
export function Meter(p: { pct: number; color: string }) {
  return <div class="meter"><i style={{ width: `${Math.max(0, Math.min(100, p.pct))}%`, background: p.color }} /></div>;
}

// Full-screen pushed sheet: chevron left, centred title, one quiet action right.
export function Full(p: { title: string; onBack: () => void; action?: JSX.Element; children: JSX.Element; foot?: JSX.Element; close?: boolean }) {
  return <div class="full" role="dialog" aria-label={p.title}>
    <div class="bhdr"><button class="icon-btn" aria-label={p.close ? "Close" : "Back"} onClick={p.onBack}>{p.close ? <X size={20} /> : <ChevronLeft size={22} />}</button><b>{p.title}</b><div style={{ display: "flex", "justify-content": "flex-end" }}>{p.action}</div></div>
    <div class="body">{p.children}</div>
    <Show when={p.foot}><div class="foot">{p.foot}</div></Show>
  </div>;
}
// Bottom frost sheet over a scrim.
export function Sheet(p: { label: string; onClose: () => void; children: JSX.Element }) {
  return <><div class="scrim" onClick={p.onClose} /><div class="sheet frost" role="dialog" aria-label={p.label}><div class="grab" />{p.children}</div></>;
}
export function DateNav(p: { title: string; sub: string; onPrev: () => void; onNext: () => void }) {
  return <div class="hdr-nav">
    <button class="icon-btn" aria-label="Previous" onClick={p.onPrev}><ChevronLeft size={20} /></button>
    <div class="hdr-title"><b>{p.title}</b><span class="lbl">{p.sub}</span></div>
    <button class="icon-btn" aria-label="Next" onClick={p.onNext}><ChevronRight size={20} /></button>
  </div>;
}
export function MacroBars(p: { p: number; c: number; f: number; tp?: number; tc?: number; tf?: number }) {
  const items = () => [{ n: "Protein", v: p.p, t: p.tp, col: "var(--p)" }, { n: "Carbs", v: p.c, t: p.tc, col: "var(--c)" }, { n: "Fat", v: p.f, t: p.tf, col: "var(--f)" }];
  return <div class="grid3" style={{ gap: "14px" }}><For each={items()}>{(m) => <div>
    <div style={{ display: "flex", "justify-content": "space-between", "align-items": "baseline" }}><span class="lbl">{m.n}</span><span class="mono" style={{ "font-size": "11.5px", color: "var(--muted)" }}>{Math.round(m.v)}{m.t ? `/${m.t}` : ""}g</span></div>
    <div style={{ "margin-top": "6px" }}><Meter pct={m.t ? (m.v / m.t) * 100 : 0} color={m.col} /></div></div>}</For></div>;
}
export function Spinner() { return <span class="spinner" role="status" aria-label="Working" />; }

const [toastMsg, setToastMsg] = createSignal<{ text: string; undo?: () => void; action?: string } | null>(null);
let tt: number | undefined;
export const toast = (text: string, undo?: () => void, action = "Undo", ms = 4000) => { setToastMsg({ text, undo, action }); clearTimeout(tt); tt = window.setTimeout(() => setToastMsg(null), ms); };
export function Toast() {
  return <Show when={toastMsg()}>{(t) => <div class="toast frost" role="status"><span>{t().text}</span><Show when={t().undo}><button onClick={() => { t().undo!(); setToastMsg(null); }}>{(t() as any).action ?? "Undo"}</button></Show></div>}</Show>;
}
export function Btn(p: JSX.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "secondary" | "quiet" | "danger" | "sm"; block?: boolean }) {
  const [l, rest] = splitProps(p, ["kind", "block", "class"]);
  return <button {...rest} class={`btn ${l.kind ?? "secondary"} ${l.block ? "block" : ""} ${l.class ?? ""}`} />;
}

// P / C / F grams in mono with the macro colours. Used for list rows and running totals.
export function MacroLine(p: { m: { p: number; c: number; f: number }; class?: string }) {
  return <span class={`macl mono ${p.class ?? ""}`}><span><i style={{ color: "var(--p)" }}>P</i>{Math.round(p.m.p)}</span><span><i style={{ color: "var(--c)" }}>C</i>{Math.round(p.m.c)}</span><span><i style={{ color: "var(--f)" }}>F</i>{Math.round(p.m.f)}</span></span>;
}

// The frost overlay that builders live in: it rises over the current view instead of pushing a new screen.
export function Panel(p: { title: string; onClose: () => void; action?: JSX.Element; children: JSX.Element; foot?: JSX.Element }) {
  return <><div class="scrim" onClick={p.onClose} /><div class="panel frost" role="dialog" aria-label={p.title}>
    <div class="bhdr"><button class="icon-btn" aria-label="Close" onClick={p.onClose}><X size={20} /></button><b>{p.title}</b><div style={{ display: "flex", "justify-content": "flex-end" }}>{p.action}</div></div>
    <div class="body">{p.children}</div>
    <Show when={p.foot}><div class="foot">{p.foot}</div></Show>
  </div></>;
}
