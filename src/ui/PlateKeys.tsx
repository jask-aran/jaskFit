import { For, Show } from "solid-js";
import { BARS, PLATES } from "../domain/plates";
import { haptic } from "../port";

const BAR_NAMES: Record<number, string> = { 20: "Olympic bar", 15: "Short bar", 10: "EZ bar", 0: "No bar" };
// How tall and wide each plate is drawn, against the biggest.
const SIZE: Record<number, [number, number]> = { 25: [1, 1], 20: [1, .92], 15: [.87, .84], 10: [.73, .8], 5: [.6, .72], 2.5: [.5, .64], 1.25: [.42, .58] };
const colour = (kg: number) => ({ "--plate": `var(--plate-${String(kg).replace(".", "-")})`, "--ink": kg === 5 || kg === 15 ? "var(--plate-ink-dark)" : "var(--plate-ink)" });

/** The weight being loaded, and how much of it no plates make up. */
export function PlateTotal(p: { total: number; bar: number; side: number[] }) {
  const short = () => Math.round((p.total - p.bar - 2 * p.side.reduce((a, x) => a + x, 0)) * 100) / 100;
  return <div class="pk-total"><b>{p.total} kg</b><Show when={short()}><small>{short() > 0 ? `${short()} kg short` : `${-short()} kg under the bar`}</small></Show></div>;
}

/** In the keys' place: one end of the bar as it'd be loaded. A plate below goes on, a plate on the bar comes off, and the
    bar's own label changes which bar it is. */
export function PlateKeys(p: { bar: number; side: number[]; onSide: (side: number[]) => void; onBar: (kg: number) => void }) {
  const put = (side: number[]) => { haptic("select"); p.onSide(side.sort((a, b) => b - a)); };
  return <div class="pk" role="group" aria-label="Plates">
    <div class="pk-end"><i class="pk-shaft" aria-hidden="true" />
      <button class="pk-bar" aria-label={`${BAR_NAMES[p.bar] ?? "Bar"}, ${p.bar} kg`} onClick={() => { haptic("select"); p.onBar(BARS[(BARS.indexOf(p.bar as typeof BARS[number]) + 1) % BARS.length]!); }}><b>{p.bar} kg</b><span>{BAR_NAMES[p.bar]}</span></button>
      <i class="pk-collar" aria-hidden="true" />
      <div class="pk-load"><For each={p.side}>{(x, i) => <button class="pk-on" style={{ ...colour(x), "--tall": SIZE[x]![0], "--wide": SIZE[x]![1] }} aria-label={`Take off ${x} kg`} onClick={() => put(p.side.filter((_, k) => k !== i()))}><span>{x}</span></button>}</For></div></div>
    <div class="pk-add"><For each={PLATES}>{(x) => <button style={colour(x)} aria-label={`Add ${x} kg`} onClick={() => put([...p.side, x])}>{x}</button>}</For></div></div>;
}
