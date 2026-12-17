import { For, Show, createSignal, type JSX } from "solid-js";
import { Check, ChevronDown, ChevronLeft, MoreHorizontal, Plus, X } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { Button, Stepper as CStepper } from "@/components/ui/controls";
import { PaneHeader, HeaderButton } from "@/components/ui/header";
import { Row } from "@/components/ui/row";
import { DropdownMenu, MenuContent, MenuControl, MenuRow } from "@/components/ui/menus";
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
// A food, dish or pot in a list: Conduit's list row — the name over its line, then the amount, the energy and its ring.
export function FoodRow(p: { name: string; sub?: string; amount?: string; kcal: string; m: PCF; onClick?: () => void; end?: JSX.Element; warn?: boolean; label?: string }) {
  return <Row class="frow jf-row" role={p.onClick ? "button" : undefined} tabindex={p.onClick ? 0 : undefined} aria-label={p.label}
    onClick={p.onClick} onKeyDown={(e: KeyboardEvent) => { if (p.onClick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); p.onClick(); } }}
    label={p.name} detail={p.sub ? <span data-warn={p.warn ? "" : undefined}>{p.sub}</span> : undefined} meta={p.amount}
    end={<><span class="frow-k">{p.kcal}</span>{p.end ?? <Ring m={p.m} />}</>} />;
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
// plain: the right side is a row of its own controls (a live workout's clock, pause and Finish), not a frosted group.
export function Bar(p: { onBack: () => void; close?: boolean; down?: boolean; right?: JSX.Element; title?: string; plain?: boolean }) {
  // Conduit's phone header carries no title: the screen's title is its first heading.
  return <><PaneHeader class="fbar" lead={<HeaderButton label={p.close ? "Close" : "Back"} icon={p.down ? <ChevronDown /> : p.close ? <X /> : <ChevronLeft />} onClick={p.onBack} tabIndex={0} />}
    after={p.plain ? <div class="fbar-plain">{p.right}</div> : undefined} actions={p.plain ? undefined : p.right} /><Show when={p.title}><div class="fhead ftitle"><h1>{p.title}</h1></div></Show></>;
}
export const Chip = (p: { children: JSX.Element; onClick?: () => void; menu?: boolean; label?: string }) =>
  <Button variant="ghost" size="sm" aria-label={p.label} onClick={p.onClick} haptic={p.onClick ? undefined : false}>{p.children}<Show when={p.menu}><ChevronDown /></Show></Button>;

// Frost buttons at a screen's foot: the big one is what you do most.
export function Btn(p: { children: JSX.Element; onClick: () => void; small?: boolean; disabled?: boolean; label?: string }) {
  return <Button variant={p.small ? "secondary" : "primary"} size="lg" class="fbtn" data-small={p.small ? "" : undefined} disabled={p.disabled} aria-label={p.label} onClick={p.onClick}>{p.children}</Button>;
}
export const Foot = (p: { children: JSX.Element }) => <div class="ffoot">{p.children}</div>;

// Conduit's stepper (− number +), with an optional line under it (what one serving comes to).
export function Stepper(p: { value: number; sub?: string; label: string; min?: number; onChange: (n: number) => void }) {
  return <div class="fstep"><CStepper label={p.label} value={p.value} min={p.min ?? 1} max={99} onChange={p.onChange} /><Show when={p.sub}><small>{p.sub}</small></Show></div>;
}

// A frosted menu under its button, with a dim scrim behind; ticks the chosen row.
export type MenuItem = { label: string; detail?: JSX.Element; icon?: JSX.Element; on?: boolean; danger?: boolean; run: () => void };
// A menu from any trigger: Conduit's own dropdown (positioning, edges, flip, Frost rows), opened by the trigger's
// `open` — a tap, or a long press on a row. The menu anchors to the trigger and sizes to its content.
export function DropMenu(p: { trigger: (open: () => void, isOpen: boolean) => JSX.Element; items: () => MenuItem[]; label: string; align?: "left" | "right" | "center"; block?: boolean; up?: boolean }) {
  const [open, setOpen] = createSignal(false);
  const place = () => `${p.up ? "top" : "bottom"}${p.align === "left" ? "-start" : p.align === "center" ? "" : "-end"}` as "bottom-end";
  return <DropdownMenu open={open()} onOpenChange={setOpen} placement={place()}>
    <span class="fdrop" data-block={p.block ? "" : undefined}>
      {p.trigger(() => setOpen(!open()), open())}
      <MenuControl as="span" class="fdrop-anchor" tabIndex={-1} aria-hidden="true" />
    </span>
    <MenuContent>
      <For each={p.items()}>{(it) => <MenuRow icon={it.icon} checked={it.on || undefined} destructive={it.danger} meta={it.detail ? <span class="fdrop-d">{it.detail}</span> : undefined}
        onSelect={() => it.run()}>{it.label}</MenuRow>}</For>
    </MenuContent>
  </DropdownMenu>;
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
export const MoreButton = (p: { onClick: () => void; open?: boolean }) => <Button variant="ghost" size="icon" class="fbar-b" aria-label="More" aria-expanded={p.open} onClick={p.onClick}><MoreHorizontal /></Button>;

// Key / grams / kcal: the facts about a food that help you pick an amount.
export function Facts(p: { rows: { k: string; g: string; kcal: string }[]; unit: string }) {
  return <div class="ffacts"><For each={p.rows}>{(r) => <div><span>{r.k}</span><span>{r.g}</span><span>{r.kcal} <small>{p.unit}</small></span></div>}</For></div>;
}
