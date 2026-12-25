import { For, Show } from "solid-js";
import { BARS, PLATES } from "../domain/plates";
import { haptic } from "../port";

/** In the keys' place: one end of the bar as it'd be loaded. A plate below goes on, a plate on the bar comes off. */
export function PlateKeys(p: { total: number; bar: number; side: number[]; onSide: (side: number[]) => void; onBar: (kg: number) => void; onNext: () => void; nextLabel: string }) {
  const short = () => Math.round((p.total - p.bar - 2 * p.side.reduce((a, x) => a + x, 0)) * 100) / 100;
  const put = (side: number[]) => { haptic("select"); p.onSide(side.sort((a, b) => b - a)); };
  return <div class="pk" role="group" aria-label="Plates">
    <div class="pk-head"><span><b class="mono">{p.total}</b><small>kg</small><Show when={short()}><em class="mono">{short() > 0 ? `${short()} kg short` : `${-short()} kg under the bar`}</em></Show></span>
      <button class="pk-bar mono" aria-label={p.bar ? `Bar ${p.bar} kg` : "No bar"} onClick={() => { haptic("select"); p.onBar(BARS[(BARS.indexOf(p.bar as typeof BARS[number]) + 1) % BARS.length]!); }}>{p.bar ? `Bar ${p.bar}` : "No bar"}</button></div>
    <div class="pk-end"><i aria-hidden="true" />
      <For each={p.side}>{(x, i) => <button class="pk-on mono" style={{ "--pk": Math.sqrt(x / PLATES[0]) }} aria-label={`Take off ${x} kg`} onClick={() => put(p.side.filter((_, k) => k !== i()))}>{x}</button>}</For></div>
    <div class="pk-add"><For each={PLATES}>{(x) => <button class="mono" aria-label={`Add ${x} kg`} onClick={() => put([...p.side, x])}>{x}</button>}</For></div>
    <button class="pk-next" onClick={() => p.onNext()}>{p.nextLabel}</button></div>;
}
