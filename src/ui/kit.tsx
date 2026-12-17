import { messageOf } from "../services/host";
import { NotificationToaster, toast as ctoast } from "@/components/ui/notifications";
import { Row } from "@/components/ui/row";
import { Spinner as CSpinner, Segmented, Switch as CSwitch, Field as CField, Input } from "@/components/ui/controls";
import { PaneHeader, HeaderButton } from "@/components/ui/header";
import { For, JSX, Show, createSignal, splitProps } from "solid-js";
import { ChevronLeft, ChevronRight, X } from "lucide-solid";

// The controls are Conduit's library pieces (components/ui/controls.tsx); these keep the app's call shapes.
export function Seg<T extends string>(p: { value: T; options: { v: T; label: string; aria?: string }[]; onChange: (v: T) => void; label?: string; class?: string }) {
  return <div class={p.class}><Segmented label={p.label ?? ""} value={p.value} onChange={p.onChange} options={p.options.map((o) => ({ value: o.v, label: o.label, title: o.aria }))} /></div>;
}
export function Switch(p: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <CSwitch label={p.label} checked={p.checked} onChange={p.onChange} />;
}
export function NumInput(p: { value: number | undefined; onInput: (v: number | undefined) => void; onCommit?: () => void; unit?: string; step?: number; placeholder?: string; label?: string; autofocus?: boolean }) {
  return <div class="input-unit"><Input class="mono" inputmode="decimal" type="number" step={p.step ?? "any"} aria-label={p.label} placeholder={p.placeholder} autofocus={p.autofocus}
    onBlur={() => p.onCommit?.()} onKeyDown={e => { if (e.key === "Enter") p.onCommit?.(); }}
    value={p.value ?? ""} onInput={(e) => { const v = e.currentTarget.value; p.onInput(v === "" ? undefined : Number(v)); }} /><Show when={p.unit}><span>{p.unit}</span></Show></div>;
}
// Full-screen pushed sheet: chevron left, centred title, one quiet action right.
export function Full(p: { title: string; onBack: () => void; action?: JSX.Element; children: JSX.Element; foot?: JSX.Element; close?: boolean; untitled?: boolean }) {
  return <div class="full" role="dialog" aria-label={p.title}>
    <PaneHeader class="fbar" lead={<HeaderButton label={p.close ? "Close" : "Back"} icon={p.close ? <X /> : <ChevronLeft />} onClick={p.onBack} tabIndex={0} />} actions={p.action} />
    <div class="body"><Show when={!p.untitled}><div class="fhead ftitle"><h1>{p.title}</h1></div></Show>{p.children}</div>
    <Show when={p.foot}><div class="foot">{p.foot}</div></Show>
  </div>;
}
// Every tab is a Page: one header (title and an optional small line on the left, the page's controls on the right),
// then its content. Same place, same type, on every tab; nothing else draws a tab's header.
export function Page(p: { title: string; sub?: string; right?: JSX.Element; class?: string; children: JSX.Element }) {
  return <div class={`screen page ${p.class ?? ""}`}>
    <header class="pg-head"><div class="pg-t"><b>{p.title}</b><span class="lbl" aria-hidden={p.sub ? undefined : "true"}>{p.sub ?? "\u00a0"}</span></div><div class="pg-r">{p.right}</div></header>
    {p.children}
  </div>;
}
// No slideovers: a small task is a full screen too, with back and its title, like every other process.
export function Sheet(p: { label: string; onClose: () => void; children: JSX.Element; foot?: JSX.Element }) {
  return <Full title={p.label} onBack={p.onClose} foot={p.foot}>{p.children}</Full>;
}
export function Spinner() { return <span role="status" aria-label="Working"><CSpinner /></span>; }

// Toasts are Conduit's notifications (DESIGN.md: a toast goes through the notifications adapter). An undo, or any one
// action, rides on it as its button.
export const toast = (text: string, undo?: () => void, action = "Undo", ms = 4000) =>
  ctoast(text, { duration: ms, ...(undo ? { action: { label: action, onClick: async () => {
    try { await undo(); } catch (error) { reportSaveError(error); }
  } } } : {}) });
export const reportSaveError = (error: unknown) => toast("Couldn't save: " + messageOf(error));
export const Toast = () => <NotificationToaster />;
