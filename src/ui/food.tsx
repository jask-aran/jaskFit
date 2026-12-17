import { For, Show, createSignal, onCleanup, type JSX } from "solid-js";
import { Check, ChevronDown, ChevronLeft, MoreHorizontal, Plus, X } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import "./food.css";

// The pieces every food screen is built from, drawn to the design canvas (Add food, How much, Meal, Recipe, Kitchen).
type PCF = { p: number; c: number; f: number };

// The macro ring: a food's energy split into protein, carbs and fat. It is the app's motif: it sits on every food row
// and, with a plus inside it, it is the add button.
// Its drawing area ends at the ring's outer edge, so a ring lines up wherever its box does; CSS sizes it (--ring,
// --ring-add).
export function Ring(p: { m: PCF; plus?: boolean; done?: boolean }) {
  const r = () => p.plus ? 10 : 8, L = () => 2 * Math.PI * r(), sw = () => p.plus ? 2.2 : 3.2, o = () => r() + sw() / 2;
  const segs = () => {
    // A macro under 5% of the energy is left out and the rest close up, so the ring reads at a glance.
    const raw = [p.m.p * 4, p.m.c * 4, p.m.f * 9], all = raw[0] + raw[1] + raw[2];
    if (!(all > 0)) return [];
    const e = raw.map(v => v / all < 0.05 ? 0 : v), t = e[0] + e[1] + e[2];
    let at = 0;
    return e.flatMap((v, k) => {
      if (v <= 0) return [];
      const len = L() * v / t, s = { len: Math.max(len - 1.2, 0.5), at, col: ["var(--p)", "var(--c)", "var(--f)"][k] };
      at += len; return [s];
    });
  };
  return <svg class="mring" data-plus={p.plus ? "" : undefined} viewBox={`${12 - o()} ${12 - o()} ${2 * o()} ${2 * o()}`} aria-hidden="true">
    <Show when={!segs().length}><circle cx="12" cy="12" r={r()} class="mring-bg" stroke-width={sw()} /></Show>
    <For each={segs()}>{(s) => <circle cx="12" cy="12" r={r()} stroke={s.col} stroke-width={sw()} stroke-dasharray={`${s.len} ${L()}`} stroke-dashoffset={-s.at} transform="rotate(-90 12 12)" />}</For>
  </svg>;
}

// The ring with a plus in it: adds the row's food at its usual amount. Once added it turns into a tick.
export function RingPlus(p: { m: PCF; label: string; done?: boolean; onClick: () => void }) {
  return <button class="ringplus jf-touch-end" data-done={p.done ? "" : undefined} aria-label={p.done ? `Added ${p.label.replace(/^Add /, "")}` : p.label}
    onClick={(e) => { e.stopPropagation(); haptic("press"); p.onClick(); }}>
    <Show when={p.done} fallback={<><Ring m={p.m} plus /><Plus size={18} stroke-width={2} /></>}><Check size={18} stroke-width={2.4} /></Show>
  </button>;
}

// A food row: name and a quiet line under it, the amount, its kcal, then a ring (or a ring button).
export function FoodRow(p: { name: string; sub?: string; amount?: string; kcal: string; m: PCF; onClick?: () => void; end?: JSX.Element; warn?: boolean; label?: string }) {
  return <div class="frow jf-row" role={p.onClick ? "button" : undefined} tabindex={p.onClick ? 0 : undefined} aria-label={p.label}
    onClick={p.onClick} onKeyDown={(e) => { if (p.onClick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); p.onClick(); } }}>
    <div class="frow-n"><div>{p.name}</div><Show when={p.sub}><small data-warn={p.warn ? "" : undefined}>{p.sub}</small></Show></div>
    <Show when={p.amount}><span class="frow-a">{p.amount}</span></Show>
    <span class="mono frow-k">{p.kcal}</span>
    {p.end ?? <Ring m={p.m} />}
  </div>;
}

// A big number with its unit, and the three macros under it.
export function Big(p: { n: string; unit: string; right?: JSX.Element }) {
  return <div class="fbig"><div><b>{p.n}</b><span>{p.unit}</span></div>{p.right}</div>;
}
export function Macros(p: { m: PCF; center?: boolean; lead?: JSX.Element }) {
  const g = (v: number) => v >= 10 || v === 0 ? String(Math.round(v)) : v.toFixed(1);
  return <div class="fmac" data-center={p.center ? "" : undefined}>{p.lead}
    <span><b style={{ color: "var(--p)" }}>{g(p.m.p)}</b> protein</span><span><b style={{ color: "var(--c)" }}>{g(p.m.c)}</b> carbs</span><span><b style={{ color: "var(--f)" }}>{g(p.m.f)}</b> fat</span></div>;
}
export const Section = (p: { children: JSX.Element; right?: JSX.Element }) => <div class="fsec"><span class="lbl">{p.children}</span>{p.right}</div>;

// The top bar: back (or close) on the left, a chip and actions on the right.
// down: the screen goes away but keeps going (a live workout), so its mark points down, not back.
export function Bar(p: { onBack: () => void; close?: boolean; down?: boolean; right?: JSX.Element; title?: string }) {
  return <div class="fbar"><button class="fbar-b" aria-label={p.close ? "Close" : "Back"} onClick={p.onBack}>{p.down ? <ChevronDown size={24} /> : p.close ? <X size={22} /> : <ChevronLeft size={24} />}</button>
    <Show when={p.title}><b class="fbar-t">{p.title}</b></Show><div style={{ flex: 1 }} />{p.right}</div>;
}
export const Chip = (p: { children: JSX.Element; onClick?: () => void; menu?: boolean; label?: string }) =>
  <button class="fchip" aria-label={p.label} onClick={p.onClick}>{p.children}<Show when={p.menu}><ChevronDown size={14} /></Show></button>;

// Frost buttons at a screen's foot: the big one is what you do most.
export function Btn(p: { children: JSX.Element; onClick: () => void; small?: boolean; disabled?: boolean; label?: string }) {
  return <button class="fbtn ui-frost" data-small={p.small ? "" : undefined} data-quiet={p.small ? "" : undefined} disabled={p.disabled} aria-label={p.label} onClick={() => { haptic("confirm"); p.onClick(); }}>{p.children}</button>;
}
export const Foot = (p: { children: JSX.Element }) => <div class="ffoot">{p.children}</div>;

export function Stepper(p: { value: number; sub?: string; label: string; min?: number; onChange: (n: number) => void }) {
  return <div class="fstep">
    <button aria-label={`Less ${p.label}`} disabled={p.value <= (p.min ?? 1)} onClick={() => { haptic("select"); p.onChange(p.value - 1); }}>−</button>
    <div><b>{p.value}</b><Show when={p.sub}><small>{p.sub}</small></Show></div>
    <button aria-label={`More ${p.label}`} onClick={() => { haptic("select"); p.onChange(p.value + 1); }}>+</button>
  </div>;
}

// A frosted menu under its button, with a dim scrim behind; ticks the chosen row.
export type MenuItem = { label: string; detail?: JSX.Element; on?: boolean; danger?: boolean; run: () => void };
export function DropMenu(p: { trigger: (open: () => void, isOpen: boolean) => JSX.Element; items: () => MenuItem[]; label: string; align?: "left" | "right" | "center"; block?: boolean; up?: () => boolean }) {
  const [open, setOpen] = createSignal(false);
  const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
  document.addEventListener("keydown", key); onCleanup(() => document.removeEventListener("keydown", key));
  return <span class="fdrop" data-block={p.block ? "" : undefined}>
    {p.trigger(() => { haptic(open() ? "dismiss" : "open"); setOpen(!open()); }, open())}
    <Show when={open()}>
      <div class="fdrop-scrim" onClick={() => setOpen(false)} />
      <div class="fdrop-menu ui-frost ui-frost-raised" role="menu" aria-label={p.label} data-align={p.align ?? "right"} data-up={p.up?.() ? "" : undefined}>
        <For each={p.items()}>{(it) => <button role="menuitem" data-danger={it.danger ? "" : undefined} onClick={() => { haptic("select"); setOpen(false); it.run(); }}>
          <span class="fdrop-l">{it.label}</span><Show when={it.detail}><span class="fdrop-d">{it.detail}</span></Show><span class="fdrop-t">{it.on ? <Check size={16} /> : null}</span></button>}</For>
      </div>
    </Show>
  </span>;
}
// Long press (or right-click) on a row, or a tap: the handlers to spread on it. A hold is never also a tap.
const HOLD_MS = 450, HOLD_SLOP = 10;
export function holdable(onHold: (el: HTMLElement) => void, onTap: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined, x0 = 0, y0 = 0, held = false;
  const stop = () => { clearTimeout(timer); timer = undefined; };
  // The finger lifting after a hold lands on whatever the hold opened (a menu's scrim): that is not a tap.
  const swallow = () => {
    const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
    addEventListener("click", eat, { capture: true, once: true });
    addEventListener("pointerdown", () => removeEventListener("click", eat, { capture: true }), { capture: true, once: true });
  };
  const fire = (el: HTMLElement, touch = true) => { stop(); if (held) return; held = true; haptic("hold"); if (touch) swallow(); onHold(el); };
  return {
    onPointerDown: (e: PointerEvent) => {
      held = false; if (!e.isPrimary || e.button > 0) return;
      x0 = e.clientX; y0 = e.clientY; const el = e.currentTarget as HTMLElement;
      timer = setTimeout(() => fire(el), HOLD_MS);
    },
    onPointerMove: (e: PointerEvent) => { if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > HOLD_SLOP) stop(); },
    onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    onContextMenu: (e: MouseEvent) => { e.preventDefault(); const t = !!timer || held; fire(e.currentTarget as HTMLElement, t); if (!t) held = false; },
    onClick: () => { if (held) { held = false; return; } onTap(); },
  };
}
export const MoreButton = (p: { onClick: () => void; open?: boolean }) => <button class="fbar-b" aria-label="More" aria-expanded={p.open} onClick={p.onClick}><MoreHorizontal size={22} /></button>;

// Key / grams / kcal: the facts about a food that help you pick an amount.
export function Facts(p: { rows: { k: string; g: string; kcal: string }[]; unit: string }) {
  return <div class="ffacts"><For each={p.rows}>{(r) => <div><span>{r.k}</span><span class="mono">{r.g}</span><span class="mono">{r.kcal} <small>{p.unit}</small></span></div>}</For></div>;
}
