import { amountModel, type AmountTarget } from "../app/models/amount";
import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { unitLabel } from "../domain/amount";
import type { Entry } from "../domain/types";
import { back } from "../app/nav";
import { Full } from "../ui/kit";
import { Btn } from "../ui/food";
import { Keypad, Makeup } from "../ui/kitchen";

// How much: what it comes to on top (its energy and macros), then the amount between − and +
// with its units as chips, then a number pad, so an amount is typed without the phone's keyboard. The first key replaces
// what's there. Add more goes back to Add food for the next thing; Add & done goes back to what you are building.
// Opened on an item already in the list, it saves or removes it.
export default function Amount(p: { entry: Entry; target: AmountTarget; editing?: boolean }) {
  const { busy, e, u, n, txt, setTxt, step, pick, m, under, sub, chips, weighs, valid, where, add, save, remove, enter, setTyping, key, ems } = amountModel(p);
  // The number shrinks to fit between − and +, however many digits.
  let numEl: HTMLInputElement | undefined;
  const [room, setRoom] = createSignal(0);
  const fit = () => { const el = numEl, w = room(); u(); if (!el || !w) return 1;
    const unitW = (el.nextElementSibling as HTMLElement | null)?.offsetWidth ?? 0, gap = parseFloat(getComputedStyle(el.parentElement!).columnGap) || 0;
    const fullPx = parseFloat(getComputedStyle(el).fontSize) / (Number(el.style.getPropertyValue("--fit")) || 1) * ems();
    return Math.min(1, (w - unitW - gap) / fullPx); };
  onMount(() => { const mid = numEl?.closest(".amt-mid"); if (!mid) return; const ro = new ResizeObserver(() => setRoom(mid.clientWidth)); ro.observe(mid); onCleanup(() => ro.disconnect()); });

  return <Full title="How much" label={`How much ${e().name}`} sub={p.editing ? where() : `To ${where()}`} onBack={back} pane class="wo kt kt-how"
    foot={<div class="wo-foot"><Show when={p.editing} fallback={<>
        <Btn small onClick={() => add(false)} disabled={!valid()}>Add &amp; done</Btn>
        <Btn onClick={() => add(true)} disabled={!valid()}>Add more</Btn></>}>
        <Btn small onClick={remove} disabled={busy()}>Remove</Btn>
        <Btn onClick={save} disabled={!valid()}>Save</Btn>
      </Show></div>}>
    <section class="pn-sec"><div class="kt-whole"><b>{e().name}</b><Show when={sub()}><span class="mono">{sub()}</span></Show></div><Makeup kcal={m().kcal} m={m()} /></section>
    <section class="pn-sec kt-amt">
      <div class="amt-row">
        <button class="amt-pm" aria-label="Less" onClick={() => step(-1)}>−</button>
        <div class="amt-mid"><div class="amt-num">
          <input ref={numEl} inputmode="none" aria-label="Amount" value={txt()} style={{ width: `${ems()}em`, "--fit": fit() }}
            onFocus={() => setTyping(false)}
            onInput={(ev) => { setTyping(true); const v = ev.currentTarget.value.replace(",", "."); if (v === "") setTxt(v); else enter(v); }}
            onBlur={() => { setTxt(String(n())); setTyping(false); }} />
        </div><div class="amt-g">{under()}</div></div>
        <button class="amt-pm" aria-label="More" onClick={() => step(1)}>+</button>
      </div>
      <div class="amt-units" role="radiogroup" aria-label="Unit"><For each={chips()}>{(x) =>
        <button role="radio" aria-checked={x.label === u().label} aria-label={`Unit: ${unitLabel(x)}`} onClick={() => pick(x)}>{unitLabel(x)}<Show when={weighs(x)}><span class="mono">{weighs(x)}</span></Show></button>}</For></div>
    </section>
    <Keypad label="Amount keys" onKey={key} />
  </Full>;
}
export { type AmountTarget } from "../app/models/amount";
