import { For, Show } from "solid-js";
import { Check, ChevronDown } from "lucide-solid";
import { DropMenu } from "./Menu";
import type { Activity } from "../domain/types";
import "./about.css";

export const ACT: { v: Activity; t: string; s: string }[] = [
  { v: 1.2, t: "Desk", s: "Little exercise" }, { v: 1.375, t: "Light", s: "1–3 sessions a week" }, { v: 1.55, t: "Moderate", s: "3–5 sessions a week" },
  { v: 1.725, t: "Hard", s: "6–7 sessions a week" }, { v: 1.9, t: "Athlete", s: "Or a physical job" }];
// What each shape comes to. Women carry more fat for the same look, so theirs read higher.
export const GUIDE: Record<"m" | "f", readonly (readonly [number, string])[]> = {
  m: [[10, "Visible abs"], [15, "Some definition"], [20, "Soft outline"], [25, "Little definition"], [30, "Rounder all over"]],
  f: [[18, "Visible abs"], [22, "Some definition"], [27, "Soft outline"], [32, "Little definition"], [37, "Rounder all over"]] };
/** The shape nearest a figure. */
export const nearest = (sex: "m" | "f", pct: number) => GUIDE[sex].reduce((a, b) => Math.abs(b[0] - pct) < Math.abs(a[0] - pct) ? b : a);

// Shoulder, waist and hip half-widths for each of the five, then how sharp the muscle lines are.
const SHAPE = { m: { s: [21, 20.5, 20, 20.5, 21.5], w: [11, 12.5, 14.5, 17.5, 21], h: [13, 14, 15.5, 17.5, 20] },
  f: { s: [16, 16.5, 17, 18, 19], w: [9, 10, 12, 14.5, 18], h: [16, 17, 18.5, 20.5, 23] } };
const ABS = [0.9, 0.5, 0.2, 0, 0], CHEST = [0.8, 0.65, 0.45, 0.3, 0.25], BELLY = [0, 0, 0.15, 0.55, 0.85];

function Torso(p: { sex: "m" | "f"; at: number }) {
  const s = () => SHAPE[p.sex].s[p.at], w = () => SHAPE[p.sex].w[p.at], h = () => SHAPE[p.sex].h[p.at];
  const side = (k: 1 | -1) => ({ x: (d: number) => 30 + k * d });
  const body = () => { const l = side(-1), r = side(1);
    return `M ${l.x(4)} 17 L ${l.x(5)} 21 Q ${l.x(s())} 22 ${l.x(s())} 29 Q ${l.x(s() - 4)} 37 ${l.x(s() - 5)} 40 Q ${l.x(w())} 50 ${l.x(w())} 57 Q ${l.x(w())} 62 ${l.x(h())} 70 Q ${l.x(h())} 78 ${l.x(h() - 3)} 95 L ${l.x(3)} 95 L 30 79 L ${r.x(3)} 95 L ${r.x(h() - 3)} 95 Q ${r.x(h())} 78 ${r.x(h())} 70 Q ${r.x(w())} 62 ${r.x(w())} 57 Q ${r.x(w())} 50 ${r.x(s() - 5)} 40 Q ${r.x(s() - 4)} 37 ${r.x(s())} 29 Q ${r.x(s())} 22 ${r.x(5)} 21 L ${r.x(4)} 17 Z`; };
  const arm = (k: 1 | -1) => `M ${30 + k * (s() - 2)} 28 Q ${30 + k * (s() + 4)} 45 ${30 + k * Math.max(s() + 3, h() + 4)} 68`;
  const chest = () => p.sex === "m" ? `M ${30 - s() + 6} 35 Q ${30 - 7} 41 29 36 M 31 36 Q 37 41 ${30 + s() - 6} 35` : `M ${30 - s() + 5} 35 Q ${30 - 10} 46 29 39 M 31 39 Q 40 46 ${30 + s() - 5} 35`;
  return <svg class="bf-svg" viewBox="0 0 60 96" aria-hidden="true">
    <circle cx="30" cy="10" r="7.5" />
    <path class="bf-arm" d={arm(-1)} /><path class="bf-arm" d={arm(1)} />
    <path d={body()} />
    <path class="bf-line" d={chest()} style={{ opacity: CHEST[p.at] }} />
    <path class="bf-line" d="M 30 46 V 68 M 25 51 H 35 M 25 57 H 35 M 26 63 H 34" style={{ opacity: ABS[p.at] }} />
    <path class="bf-line" d={`M ${30 - w() + 3} 68 Q 30 ${74 + p.at} ${30 + w() - 3} 68`} style={{ opacity: BELLY[p.at] }} />
  </svg>;
}

/** Five bodies side by side: tap the one closest to yours. */
export function BodyShapes(p: { sex: "m" | "f"; on: number | null; pick: (pct: number) => void }) {
  return <div class="bf" role="radiogroup" aria-label="Closest body shape">
    <For each={GUIDE[p.sex]}>{([pct, label], i) => <button type="button" role="radio" aria-checked={p.on === pct} aria-label={`${label}, about ${pct}%`} onClick={() => p.pick(pct)}><Torso sex={p.sex} at={i()} /><span>{pct}%</span></button>}</For>
    <Show when={GUIDE[p.sex].find(g => g[0] === p.on)}>{(g) => <p>{g()[1]}</p>}</Show>
  </div>;
}

/** One of a few, shown as a line saying which; a tap lists them all. */
export function Pick(p: { label: string; value: string; options: { label: string; detail: string; on: boolean; run: () => void }[] }) {
  return <DropMenu label={p.label} align="right" block items={() => p.options.map(o => ({ label: o.label, detail: <>{o.detail}</>, on: o.on, icon: o.on ? <Check /> : undefined, run: o.run }))}
    trigger={(menu) => <button class="ab-line" aria-label={p.label} onClick={menu}><span>{p.label}</span><span class="ab-value">{p.value}<ChevronDown /></span></button>} />;
}
export const activityOptions = (on: Activity, pick: (v: Activity) => void) => ACT.map(a => ({ label: a.t, detail: a.s, on: a.v === on, run: () => pick(a.v) }));
