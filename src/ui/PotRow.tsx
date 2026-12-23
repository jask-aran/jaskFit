import { Show, createEffect, on, type JSX } from "solid-js";
import { fmt, round2 } from "../domain/amount";
import type { PotShown } from "../core/kitchen";
import { E, unit } from "../app/nav";
import { DropMenu, RingPlus, holdable, type MenuItem } from "./food";
import { swell } from "./arrive";
import { HitBar } from "./kitchen";

/** A pot as the fridge lists it: one cook, with its own energy and what's left on its hit bar. A tap opens it, and the
    ring takes a portion. ended: it's finished, and this is when. */
export function PotRow(p: { it: PotShown; label?: string; done?: boolean; ended?: string; onOpen: () => void; onEat?: () => void; eat?: string; menu?: () => MenuItem[] }) {
  const n = () => p.it.of ?? 0, old = () => p.it.ageDays >= 4;
  const when = () => p.it.ageDays === 0 ? "Today" : p.it.ageDays === 1 ? "Yesterday" : `${p.it.ageDays} days`;
  // Eaten from, what's left swells as its bar drains.
  let left!: HTMLElement; createEffect(on(() => p.it.leftG, () => swell(left), { defer: true }));
  const row = (does: JSX.ButtonHTMLAttributes<HTMLButtonElement>) => <div class="fr-pot" data-ended={p.ended ? "" : undefined}><button class="fr-open" aria-label={p.label ?? p.it.name} {...does}>
      <span class="fr-name"><b>{p.it.name}</b><span class="mono"><Show when={!p.ended} fallback={p.ended}><span data-warn={old() ? "" : undefined}>{when()}</span> · {E(p.it.portionKcal ?? p.it.leftKcal)} {unit()}{n() ? " each" : ""}</Show></span></span>
      <span class="fr-left"><b ref={left}>{n() ? round2(p.it.left!) : fmt(p.it.leftG)}</b><span class="mono">{n() ? `of ${n()}` : "g"}</span></span>
      <HitBar n={n() || 1} left={p.it.left ?? p.it.leftG / p.it.cookedG} /></button>
    <Show when={p.onEat}><RingPlus m={p.it.takes} done={p.done} label={p.eat ?? `Eat a portion of ${p.it.name}`} onClick={() => p.onEat!()} /></Show></div>;
  return p.menu ? <DropMenu label={`${p.it.name} actions`} align="right" block items={p.menu} trigger={(show) => row(holdable(show, () => p.onOpen()))} /> : row({ onClick: () => p.onOpen() });
}
