import { Paced } from "./Paced";
import { ProBadge } from "./ProBadge";
import { messageOf } from "../port";
import { numberField } from "./NumberKeys";
import { send, view } from "../app/nav";
import { periodSwipe } from "./periodSwipe";
import { NotificationToaster, toast as ctoast } from "@/components/ui/notifications";
import { Spinner as CSpinner, Segmented, Switch as CSwitch, Input, Button } from "@/components/ui/controls";
import { JSX, Show } from "solid-js";
import { ChevronDown, ChevronLeft, ChevronRight, Settings, X } from "lucide-solid";

// The controls are Conduit's library pieces (components/ui/controls.tsx); these keep the app's call shapes.
export function Seg<T extends string>(p: { value: T; options: { v: T; label: string; aria?: string; icon?: JSX.Element }[]; onChange: (v: T) => void; label?: string; class?: string }) {
  return <div class={p.class}><Segmented label={p.label ?? ""} value={p.value} onChange={p.onChange} icons={p.options.some((o) => o.icon)} options={p.options.map((o) => ({ value: o.v, label: o.label, title: o.aria, icon: o.icon }))} /></div>;
}
export function Switch(p: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <CSwitch label={p.label} checked={p.checked} onChange={p.onChange} />;
}
export function NumInput(p: { value: number | undefined; onInput: (v: number | undefined) => void; onCommit?: () => void; unit?: string; placeholder?: string; label?: string; autofocus?: boolean }) {
  return <div class="input-unit"><Input class="mono" {...numberField()} aria-label={p.label} placeholder={p.placeholder} autofocus={p.autofocus}
    onBlur={() => p.onCommit?.()} onKeyDown={e => { if (e.key === "Enter") p.onCommit?.(); }}
    value={p.value ?? ""} onInput={(e) => { const v = e.currentTarget.value; p.onInput(v === "" ? undefined : Number(v)); }} /><Show when={p.unit}><span>{p.unit}</span></Show></div>;
}
// A pushed screen's navigation bar uses Conduit's ghost buttons at every viewport width.
export function SheetHeader(p: { onBack: () => void; close?: boolean; down?: boolean; action?: JSX.Element }) {
  return <header class="fbar">
    <Button variant="ghost" size="icon" class="fbar-b jf-touch-start" aria-label={p.close ? "Close" : "Back"} onClick={p.onBack}>{p.down ? <ChevronDown /> : p.close ? <X /> : <ChevronLeft />}</Button>
    <div class="fbar-actions">{p.action}</div>
  </header>;
}
export type TitleName = { label: string; value: string; icon: JSX.Element; onInput: (v: string) => void };
// Full-screen pushed sheet: navigation and a heading above its content.
export function Full(p: { title: string; onBack: () => void; action?: JSX.Element; children: JSX.Element; foot?: JSX.Element; close?: boolean; untitled?: boolean; pane?: boolean; sub?: string; down?: boolean; under?: JSX.Element; aside?: JSX.Element; folds?: string; keys?: JSX.Element; label?: string; class?: string; name?: TitleName }) {
  // name: the title is the thing's own name, typed where it stands, with an icon for what kind of thing it is.
  // keys: the number keyboard, over the foot.
  // pane: the tabs' look, with the title in the header and the content on an inset card.
  if (p.pane) return <div class={`full ${p.class ?? ""}`} role="dialog" aria-label={p.label ?? p.title} data-folds={p.folds}>
    <header class="pg-head">
      <div class="pg-date"><Button variant="ghost" size="icon" class="pg-chev jf-touch-start" aria-label={p.close || p.down ? "Close" : "Back"} onClick={p.onBack}>{p.down ? <ChevronDown /> : p.close ? <X /> : <ChevronLeft />}</Button><div class="pg-t" data-stack={p.sub ? "" : undefined}><Show when={p.name} fallback={<b>{p.title}</b>}>{(n) => <label class="pg-name">{n().icon}<textarea rows={1} aria-label={n().label} placeholder={p.title} value={n().value} enterkeyhint="done" onInput={(e) => n().onInput(e.currentTarget.value.replace(/\n/g, " "))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} /></label>}</Show><Show when={p.sub}><span class="lbl">{p.sub}</span></Show></div></div>
      {p.aside}<div class="pg-r">{p.action}</div>
    </header>
    {p.under}
    <div class="body full-pane"><Paced>{p.children}</Paced></div>
    <Show when={p.foot}><div class="foot">{p.foot}</div></Show>
    {p.keys}
  </div>;
  return <div class="full" role="dialog" aria-label={p.title}>
    <SheetHeader onBack={p.onBack} close={p.close} action={p.action} />
    <div class="body"><Show when={!p.untitled}><div class="fhead ftitle"><h1>{p.title}</h1></div></Show>{p.children}</div>
    <Show when={p.foot}><div class="foot">{p.foot}</div></Show>
  </div>;
}
// Every tab uses one header with an inline title, optional date or subtitle, and controls on the right.
// Period pages also provide previous/next navigation and swipe between periods.
export type PeriodNav = { prev: string; next: string; go: (dir: -1 | 1) => void; current: boolean; today: () => void };
export function Page(p: { title: string; sub?: string; right?: JSX.Element; class?: string; nav?: PeriodNav; swipe?: (dir: -1 | 1) => void; onBack?: () => void; pro?: boolean; children: JSX.Element }) {
  return <div class={`screen page ${p.class ?? ""}`} data-period={p.nav ? "" : undefined} ref={(el) => { if (p.nav) periodSwipe(el, (d) => p.nav!.go(d), p.class?.includes("dayscreen") ? ".dayscroll" : undefined); else if (p.swipe) periodSwipe(el, p.swipe, ".analysis-pane"); }}>
    <header class="pg-head">
      <div class="pg-date">
        <Show when={p.onBack}><Button variant="ghost" size="icon" class="pg-chev jf-touch-start" aria-label="Back" onClick={() => p.onBack?.()}><ChevronLeft /></Button></Show>
        <Show when={p.nav}>{(n) => <Button variant="ghost" size="icon" class="pg-chev jf-touch-start" aria-label={n().prev} onClick={() => n().go(-1)}><ChevronLeft /></Button>}</Show>
        <div class="pg-t"><b>{p.title}</b><Show when={p.sub}><span class="lbl">{p.sub}</span></Show>
          </div>
        <Show when={p.nav}>{(n) => <Button variant="ghost" size="icon" class="pg-chev" aria-label={n().next} onClick={() => n().go(1)}><ChevronRight /></Button>}</Show>
        {/* Always there; struck through while you're looking at some other day, and a tap goes back. */}
        <Show when={p.nav}><button class="pg-today lbl" data-away={p.nav!.current ? undefined : ""} onClick={() => p.nav!.today()}>Today</button></Show>
      </div>
      <div class="pg-r"><Show when={p.pro !== false}><ProBadge /></Show>{p.right}<Show when={view() !== "settings"}><Button variant="ghost" size="icon" aria-label="Settings" onClick={() => send({ type: "VIEW", view: "settings" })}><Settings /></Button></Show></div>
    </header>
    {p.children}
  </div>;
}
// No slideovers: a small task is a full screen too, with back and its title, like every other process.
export function Sheet(p: { label: string; onClose: () => void; children: JSX.Element; foot?: JSX.Element }) {
  return <Full title={p.label} onBack={p.onClose} foot={p.foot}>{p.children}</Full>;
}
export function Spinner() { return <span role="status" aria-label="Working"><CSpinner /></span>; }

// Where the app's messages (port.ts) show, as Conduit's notifications.
export const Toast = () => <NotificationToaster />;
