import { For } from "solid-js";
import { Check, ChevronDown } from "lucide-solid";
import { DropMenu } from "./Menu";
import type { Activity } from "../domain/types";
import "./about.css";

export const ACT: { v: Activity; t: string; s: string }[] = [
  { v: 1.2, t: "Desk", s: "Little exercise" }, { v: 1.375, t: "Light", s: "1–3 sessions a week" }, { v: 1.55, t: "Moderate", s: "3–5 sessions a week" },
  { v: 1.725, t: "Hard", s: "6–7 sessions a week" }, { v: 1.9, t: "Athlete", s: "Or a physical job" }];
export const GUIDE = [[10, "Visible abs"], [15, "Some definition"], [20, "Soft outline"], [25, "Little definition"], [30, "Rounder all over"]] as const;

/** One of a few, shown as a line saying which; a tap lists them all. */
export function Pick(p: { label: string; value: string; options: { label: string; detail: string; on: boolean; run: () => void }[] }) {
  return <DropMenu label={p.label} align="right" block items={() => p.options.map(o => ({ label: o.label, detail: <>{o.detail}</>, on: o.on, icon: o.on ? <Check /> : undefined, run: o.run }))}
    trigger={(menu) => <button class="ab-line" aria-label={p.label} onClick={menu}><span>{p.label}</span><span class="ab-value">{p.value}<ChevronDown /></span></button>} />;
}
export const activityOptions = (on: Activity, pick: (v: Activity) => void) => ACT.map(a => ({ label: a.t, detail: a.s, on: a.v === on, run: () => pick(a.v) }));
export const fatOptions = (on: number | null, pick: (pct: number) => void) => GUIDE.map(([pct, label]) => ({ label, detail: `About ${pct}%`, on: on === pct, run: () => pick(pct) }));
