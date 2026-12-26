import { For, Show, createMemo } from "solid-js";
import { duration, easing, reducedMotion } from "@/components/ui/motion";
import { BARS, MAX_PLATES, PLATES, loaded, platesFor, type Load } from "../domain/plates";
import { tween } from "./tween";
import { haptic } from "../port";

const BAR_NAMES: Record<number, string> = { 20: "Olympic bar", 15: "Short bar", 10: "EZ bar", 0: "No bar" };
// How tall and wide each plate is drawn, against the biggest.
const SIZE: Record<number, [number, number]> = { 25: [1, 1], 20: [1, .92], 15: [.87, .84], 10: [.73, .8], 5: [.6, .72], 2.5: [.5, .64], 1.25: [.42, .58] };
const colour = (kg: number) => ({ "--plate": `var(--plate-${String(kg).replace(".", "-")})`, "--ink": kg === 5 || kg === 15 ? "var(--plate-ink-dark)" : "var(--plate-ink)" });

/** A set's weight as the plates on one end of its bar, small enough for a row. */
export function MiniPlates(p: { kg: number; bar: number; yours: readonly Load[] }) {
  const count = createMemo(() => platesFor(p.kg, p.bar, p.yours)), side = () => count().side;
  return <span class="pm" role="img" aria-label={count().tooMany ? "Too many plates to show" : side().length ? `Each side: ${side().join(", ")} kg` : "Empty bar"}>
    <Show when={count().tooMany} fallback={<><i class="pm-bar" /><For each={side()}>{(x) => <i class="pm-on" style={{ ...colour(x), "--tall": SIZE[x]![0] }} />}</For></>}>…</Show></span>;
}

/** The weight being loaded, and how much of it no plates make up. */
export function PlateTotal(p: { total: number; bar: number; side: number[]; tooMany: boolean }) {
  const note = () => { if (p.tooMany) return "Too many plates"; if (p.side.length >= MAX_PLATES) return `${MAX_PLATES} plates per side`;
    const short = Math.round((p.total - loaded(p.side, p.bar)) * 100) / 100; return !short ? undefined : short > 0 ? `${short} kg short` : `${-short} kg under the bar`; };
  // Counts to the new weight as the day's energy does.
  const gliding = tween(() => p.total), shown = () => gliding() === p.total ? p.total : Math.round(gliding());
  return <div class="pk-total"><b>{shown()} kg</b><Show when={note()}><small>{note()}</small></Show></div>;
}

/** In the keys' place: one end of the bar as it'd be loaded. A plate below goes on, a plate on the bar comes off, and the
    bar's own label changes which bar it is. With too many to draw there's only the weight above, and the number keys. */
export function PlateKeys(p: { bar: number; side: number[]; tooMany: boolean; onSide: (side: number[]) => void; onBar: (kg: number) => void }) {
  const put = (side: number[]) => { haptic("select"); p.onSide(side.sort((a, b) => b - a)); };
  // A plate goes on from the end of the bar and comes off the same way; ones already there when this opens just are.
  let tapped = false;
  const slide = () => [{ transform: "none", opacity: 1 }, { transform: "translateX(var(--size-4xl))", opacity: 0 }];
  // Not yet on the page when its ref is called, so it moves once it is.
  const on = (el: HTMLElement) => { if (tapped && !reducedMotion()) queueMicrotask(() => el.animate(slide().reverse(), { duration: duration("--duration-gentle"), easing: easing("--ease-arrive") })); };
  const add = (x: number) => { tapped = true; put([...p.side, x]); tapped = false; };
  const off = (el: HTMLElement, i: number) => {
    const gone = () => put(p.side.filter((_, k) => k !== i));
    if (reducedMotion()) return gone();
    const go = el.animate(slide(), { duration: duration("--duration-quick"), easing: easing("--ease-leave"), fill: "forwards" });
    void go.finished.then(() => { gone(); go.cancel(); });
  };
  return <div class="pk" role="group" aria-label="Plates">
    <div class="pk-end" hidden={p.tooMany}><i class="pk-shaft" aria-hidden="true" />
      <button class="pk-bar" aria-label={`${BAR_NAMES[p.bar] ?? "Bar"}, ${p.bar} kg`} onClick={() => { haptic("select"); p.onBar(BARS[(BARS.indexOf(p.bar as typeof BARS[number]) + 1) % BARS.length]!); }}><b>{p.bar} kg</b><span>{BAR_NAMES[p.bar]}</span></button>
      <i class="pk-collar" aria-hidden="true" />
      <div class="pk-load"><For each={p.side}>{(x, i) => <button class="pk-on" ref={on} style={{ ...colour(x), "--tall": SIZE[x]![0], "--wide": SIZE[x]![1] }} aria-label={`Take off ${x} kg`} onClick={(e) => off(e.currentTarget, i())}><span>{x}</span></button>}</For></div></div>
    <div class="pk-add" hidden={p.tooMany}><For each={PLATES}>{(x) => <button style={colour(x)} disabled={p.side.length >= MAX_PLATES} aria-label={`Add ${x} kg`} onClick={() => add(x)}>{x}</button>}</For></div></div>;
}
