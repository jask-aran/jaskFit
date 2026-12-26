import { For, Show, type JSX } from "solid-js";
import { Check, Plus, Search, X, Delete } from "lucide-solid";
import { E, unit } from "../app/nav";
import { DropMenu, Ring, holdable, type MenuItem } from "./food";
import { rolling } from "./arrive";
import "./goal.css";
import "./trends.css";
import "../workout/workout.css";
import "./kitchen.css";

// The Kitchen's pieces, on the same card, sections and rows as Workouts and Trends (ui/pane.css).
type PCF = { p: number; c: number; f: number };

/** A food, dish or pot on a line: its name over a mono line, its energy, then its ring (or a ring button). */
type PaneRowProps = { name: string; sub?: string; warn?: boolean; kcal: number; side?: string; m: PCF; label?: string; onClick?: () => void; end?: JSX.Element; under?: JSX.Element; ref?: (el: HTMLElement) => void };
export function PaneRow(p: PaneRowProps & { held?: ReturnType<typeof holdable> }) {
  return <div ref={(el) => p.ref?.(el)} class="pn-row kt-row" role={p.onClick ? "button" : undefined} tabindex={p.onClick ? 0 : undefined} aria-label={p.label} {...(p.held ?? { onClick: () => p.onClick?.() })}
    onKeyDown={(e) => { if (p.onClick && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); p.onClick(); } }}>
    <span class="pn-two"><b>{p.name}</b><Show when={p.sub}><span class="mono" data-warn={p.warn ? "" : undefined}>{p.sub}</span></Show>{p.under}</span>
    <span class="kt-k"><span>{E(p.kcal)}</span><Show when={p.side}><span class="mono">{p.side}</span></Show></span>{p.end ?? <Ring m={p.m} />}</div>;
}
/** The same row, with a menu when it's held. */
export const HoldRow = (p: PaneRowProps & { menu: () => MenuItem[] }) =>
  <DropMenu label={`${p.name} actions`} align="right" block items={p.menu} trigger={(show) => <PaneRow {...p} held={holdable(show, () => p.onClick?.())} />} />;
/** An icon that adds something, in a header or beside a search. */
export const IconAct = (p: { label: string; onClick: () => void; children: JSX.Element }) => <button aria-label={p.label} onClick={() => p.onClick()}>{p.children}</button>;
/** The quiet row that adds one more to its section. */
export const AddRow = (p: { children: string; onClick: () => void }) =>
  <button class="pn-row pn-quiet" onClick={() => p.onClick()}><span class="pn-lead"><Plus />{p.children}</span></button>;

/** The card's figure with its unit, and something beside it. */
export const Figure = (p: { n: string; of?: string; children?: JSX.Element }) =>
  <div class="kt-fig"><div class="goal-fig">{p.n} <small class="mono">{p.of ?? unit()}</small></div>{p.children}</div>;

// A small amount keeps its first decimal.
const grams = (v: number) => v >= 10 || Math.round(v * 10) % 10 === 0 ? Math.round(v).toLocaleString("en-AU") : v.toFixed(1);
const MACROS = [["Protein", "p"], ["Carbs", "c"], ["Fat", "f"]] as const;
/** What a food, dish or meal is made of: its energy inside a ring of where that comes from, and the grams of each macro. */
export const Makeup = (p: { kcal: number; m: PCF; children?: JSX.Element }) => { const v = rolling(() => ({ kcal: p.kcal, p: p.m.p, c: p.m.c, f: p.m.f, on: p.m.p + p.m.c + p.m.f > 0 ? 1 : 0 }), ["kcal", "p", "c", "f", "on"]); return <div class="mk">
  <div class="mk-ring"><Ring m={{ p: v.p(), c: v.c(), f: v.f() }} fill={v.on()} plus /><span><b>{E(v.kcal())}</b><small class="mono">{unit()}</small></span></div>
  <div class="mk-of"><For each={MACROS}>{([name, k]) => <div><span style={{ color: `var(--${k})` }}>{name}</span><b>{grams(v[k]())}<small class="mono">g</small></b></div>}</For></div>
  <Show when={p.children}><div class="mk-end">{p.children}</div></Show></div>; };
/** What a figure's row can be finished with: a set ticked off. can: whether there's enough in it yet. */
export type Finish = { label: string; can: boolean; run: () => void };
/** The number pad, at the thumb. onNext adds a tall key that moves on to the next figure; finish shares its place with a tick. */
export const Keypad = (p: { label: string; onKey: (k: string) => void; onNext?: () => void; nextLabel?: string; finish?: Finish; signed?: boolean }) => <div class="keypad" data-finish={p.finish ? "" : undefined} data-signed={p.signed ? "" : undefined} role="group" aria-label={p.label} data-next={p.onNext ? "" : undefined} onMouseDown={(e) => e.preventDefault()}>
  <For each={["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"]}>{(k) => <button data-k={k} aria-label={k === "⌫" ? "Delete digit" : k === "." ? "Point" : k} onClick={() => p.onKey(k)}>{k === "." ? "·" : k === "⌫" ? <Delete /> : k}</button>}</For>
  <Show when={p.signed}><button data-k="±" aria-label="Plus or minus" onClick={() => p.onKey("±")}>±</button></Show>
  <Show when={p.onNext}><button data-k="next" onClick={() => p.onNext!()}>{p.nextLabel ?? "Next"}</button></Show>
  <Show when={p.finish}>{(f) => <button data-k="finish" aria-label={f().label} disabled={!f().can} onClick={() => f().run()}><Check stroke-width={2.6} /></button>}</Show></div>;
/** What's left of a pot, a segment to a portion and part of one where it was part eaten. take: how much of it is about to
    go, coloured at the end that empties. onTake: drag or tap to choose that, in portions. */
export function HitBar(p: { n: number; left: number; take?: number; onTake?: (portions: number) => void }) {
  const n = () => p.n > 0 && p.n <= 12 ? p.n : 1, k = () => n() / (p.n || 1), part = (v: number, i: number) => Math.max(0, Math.min(1, v * k() - i)) * 100;
  const at = (e: PointerEvent) => { const b = (e.currentTarget as HTMLElement).getBoundingClientRect(), x = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * (p.n || 1); p.onTake!(Math.max(0, p.left - x)); };
  return <div class="hb" data-pick={p.onTake ? "" : undefined} data-mobile-swipe-ignore={p.onTake ? "" : undefined} aria-hidden="true" onPointerDown={(e) => { if (p.onTake) { e.currentTarget.setPointerCapture(e.pointerId); at(e); } }} onPointerMove={(e) => { if (p.onTake && e.buttons) at(e); }}>
    <For each={Array.from({ length: n() })}>{(_, i) => <i><b style={{ width: `${part(p.left, i())}%` }} data-take={p.take ? "" : undefined} /><b style={{ width: `${part(p.left - (p.take ?? 0), i())}%` }} /></i>}</For></div>;
}
/** A pot's portions, the ones still there lit. on: which of them, counting from the first. */
export const Parts = (p: { n: number; on: (i: number) => boolean }) =>
  <div class="kt-parts" aria-hidden="true"><For each={Array.from({ length: Math.min(p.n, 12) })}>{(_, i) => <i data-on={p.on(i()) ? "" : undefined} style={{ "--i": i() }} />}</For></div>;

export const Find = (p: { label: string; value: string; onInput: (v: string) => void; end?: JSX.Element; ref?: (el: HTMLInputElement) => void }) => <div class="wo-find"><label><Search />
  <input ref={(el) => p.ref?.(el)} placeholder="Search" aria-label={p.label} value={p.value} onInput={(e) => p.onInput(e.currentTarget.value)} />
  <Show when={p.value} fallback={p.end}><button aria-label="Clear search" onClick={() => p.onInput("")}><X /></button></Show></label></div>;

export const PaneName = (p: { label: string; value: string; onInput: (v: string) => void; placeholder?: string }) =>
  <input class="kt-name" placeholder={p.placeholder ?? "Name it"} aria-label={p.label} value={p.value} onInput={(e) => p.onInput(e.currentTarget.value)} />;
