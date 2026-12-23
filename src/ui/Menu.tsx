import { For, Show, createEffect, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { Check } from "lucide-solid";
import { createBack } from "@/components/ui/back";
import { duration, reducedMotion } from "@/components/ui/motion";
import { feltSince, haptic } from "../port";
import { swallowClick } from "./swallow";
import type { MenuItem } from "./food";

type At = { left?: string; right?: string; top?: string; bottom?: string; "--kb-menu-content-transform-origin": string };
/** A menu that opens from what was tapped or held. It is Conduit's frosted menu (its surface, rows and motion), placed
    by one look at the trigger: a phone's menus open where there's room above or below and never move after, so there's
    nothing to keep measuring. */
export function DropMenu(p: { trigger: (open: () => void, isOpen: boolean) => JSX.Element; items: () => MenuItem[]; label: string; align?: "left" | "right" | "center"; block?: boolean; up?: boolean; head?: () => JSX.Element }) {
  const [at, setAt] = createSignal<At>(), [leaving, setLeaving] = createSignal(false);
  let root!: HTMLSpanElement, timer: ReturnType<typeof setTimeout> | undefined;
  const open = () => !!at() && !leaving();
  const show = () => {
    const r = root.getBoundingClientRect(), W = document.documentElement.clientWidth, H = innerHeight, up = p.up || r.bottom > H * 0.6, side = p.align === "left" ? "left" : p.align === "center" ? "center" : "right";
    clearTimeout(timer); setLeaving(false);
    // Opened by a hold, it has been felt already.
    if (!feltSince(performance.now() - 50)) haptic("open");
    setAt({ ...(up ? { bottom: `calc(${H - r.top}px + var(--space-sm))` } : { top: `calc(${r.bottom}px + var(--space-sm))` }),
      ...(side === "left" ? { left: `${r.left}px` } : { right: `${Math.max(0, W - r.right)}px` }), "--kb-menu-content-transform-origin": `${up ? "bottom" : "top"} ${side}` });
  };
  const close = (chosen?: boolean) => { if (!open()) return; setLeaving(true); if (!chosen) haptic("dismiss"); timer = setTimeout(() => { setAt(undefined); setLeaving(false); }, reducedMotion() ? 0 : duration("--duration-quick")); };
  onCleanup(() => clearTimeout(timer));
  createBack(open, () => close());
  return <span class="fdrop" data-block={p.block ? "" : undefined} ref={root}>
    {p.trigger(() => open() ? close() : show(), open())}
    <Show when={at()}>{(place) => <Portal><Surface place={place()} leaving={leaving()} label={p.label} items={p.items()} head={p.head?.()} onClose={close} /></Portal>}</Show>
  </span>;
}

function Surface(p: { place: At; leaving: boolean; label: string; items: MenuItem[]; head?: JSX.Element; onClose: (chosen?: boolean) => void }) {
  let el!: HTMLDivElement;
  const was = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  const rows = () => [...el.querySelectorAll<HTMLElement>("[role^=menuitem]")];
  const key = (e: KeyboardEvent) => {
    const all = rows(), i = all.indexOf(document.activeElement as HTMLElement), to = { ArrowDown: i + 1, ArrowUp: i < 0 ? all.length - 1 : i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); all[(to + all.length) % all.length]?.focus({ preventScroll: true }); }
    else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); p.onClose(); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); all[i]?.click(); }
  };
  onMount(() => el.focus({ preventScroll: true }));
  createEffect(() => { if (p.leaving && el.contains(document.activeElement)) was?.focus({ preventScroll: true }); });
  return <>
    <div class="menu-away" data-leaving={p.leaving ? "" : undefined} onPointerDown={() => { swallowClick(); p.onClose(); }} onClick={() => p.onClose()} />
    <div class="ui-frost ui-menu menu" ref={el} role="menu" aria-label={p.label} tabIndex={-1} data-slot={p.leaving ? undefined : "ui-menu-content"} data-surface="frost" data-lift="raised"
      data-expanded={p.leaving ? undefined : ""} data-closed={p.leaving ? "" : undefined} style={p.place as unknown as JSX.CSSProperties} onKeyDown={key}>
      {p.head}
      <div class="ui-menu-parent"><For each={p.items}>{(it) => <div class="ui-row" data-density="menu" role={it.on === undefined ? "menuitem" : "menuitemradio"} aria-checked={it.on} data-checked={it.on ? "" : undefined} data-destructive={it.danger ? "" : undefined} tabIndex={-1}
        onClick={() => { haptic(it.danger ? "destructive" : "select"); p.onClose(true); it.run(); }}>
        <Show when={it.icon || it.on}><span class="ui-icon">{it.icon ?? <Check />}</span></Show><span class="ui-label">{it.label}</span><Show when={it.detail}><small><span class="fdrop-d">{it.detail}</span></small></Show></div>}</For></div>
    </div></>;
}
