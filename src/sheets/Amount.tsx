import * as core from "../core/food";
import { screen } from "../ui/screen";
import { haptic } from "../port";
import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { typeKey } from "../domain/amount";
import type { Sheet } from "../machines/app";
import { back } from "../app/nav";
import { Full } from "../ui/kit";
import { Btn } from "../ui/food";
import { Keypad, Makeup } from "../ui/kitchen";

// How much: what it comes to on top (its energy and macros), then the amount between − and +
// with its units as chips, then a number pad, so an amount is typed without the phone's keyboard. The first key replaces
// what's there. Add more goes back to Add food for the next thing; Add & done goes back to what you are building.
// Opened on an item already in the list, it saves or removes it.
export default function Amount(p: Omit<Extract<Sheet, { name: "amount" }>, "name">) {
  const s = screen(core.amount({ name: "amount", ...p })), d = () => s.data;
  // What's typed stays as it was typed until something else sets the amount.
  const [typed, setTyped] = createSignal<string>(), txt = () => typed() ?? String(d().count), ems = () => Math.max(1.4, txt().length * 0.62);
  const enter = (v: string) => { setTyped(v); const to = Number(v); if (Number.isFinite(to)) s.act("count", { to }); };
  const key = (k: string) => { haptic("select"); enter(typeKey(typed() ?? "", k)); };
  const change = (f: () => void) => { setTyped(undefined); f(); };
  // The number shrinks to fit between − and +, however many digits.
  let numEl: HTMLInputElement | undefined;
  const [room, setRoom] = createSignal(0);
  const fit = () => { const el = numEl, w = room(); d().unit; if (!el || !w) return 1;
    const unitW = (el.nextElementSibling as HTMLElement | null)?.offsetWidth ?? 0, gap = parseFloat(getComputedStyle(el.parentElement!).columnGap) || 0;
    const fullPx = parseFloat(getComputedStyle(el).fontSize) / (Number(el.style.getPropertyValue("--fit")) || 1) * ems();
    return Math.min(1, (w - unitW - gap) / fullPx); };
  onMount(() => { const mid = numEl?.closest(".amt-mid"); if (!mid) return; const ro = new ResizeObserver(() => setRoom(mid.clientWidth)); ro.observe(mid); onCleanup(() => ro.disconnect()); });

  return <Full title="How much" label={`How much ${d().name}`} sub={p.editing ? d().into : `To ${d().into}`} onBack={back} pane class="wo kt kt-how"
    foot={<div class="wo-foot"><Show when={p.editing} fallback={<>
        <Btn small onClick={() => s.act("add", {})} disabled={!d().valid}>Add &amp; done</Btn>
        <Btn onClick={() => s.act("add", { more: true })} disabled={!d().valid}>Add more</Btn></>}>
        <Btn small onClick={() => s.act("remove")} disabled={d().busy}>Remove</Btn>
        <Btn onClick={() => s.act("save")} disabled={!d().valid}>Save</Btn>
      </Show></div>}>
    <section class="pn-sec"><div class="kt-whole"><b>{d().name}</b><Show when={d().about}><span class="mono">{d().about}</span></Show></div><Makeup kcal={d().kcal} m={d()} /></section>
    <section class="pn-sec kt-amt">
      <div class="amt-row">
        <button class="amt-pm" aria-label="Less" onClick={() => change(() => s.act("less"))}>−</button>
        <div class="amt-mid"><div class="amt-num">
          <input ref={numEl} inputmode="none" aria-label="Amount" value={txt()} style={{ width: `${ems()}em`, "--fit": fit() }}
            onFocus={() => setTyped(undefined)} onBlur={() => setTyped(undefined)}
            onInput={(ev) => { const v = ev.currentTarget.value.replace(",", "."); if (v === "") setTyped(v); else enter(v); }} />
        </div><div class="amt-g">{d().reads}</div></div>
        <button class="amt-pm" aria-label="More" onClick={() => change(() => s.act("more"))}>+</button>
      </div>
      <div class="amt-units" role="radiogroup" aria-label="Unit"><For each={d().units}>{(x) =>
        <button role="radio" aria-checked={x.label === d().unit} aria-label={`Unit: ${x.name}`} onClick={() => change(() => s.act("unit", { label: x.label }))}>{x.name}<Show when={x.weighs}><span class="mono">{x.weighs}</span></Show></button>}</For></div>
    </section>
    <Keypad label="Amount keys" onKey={key} />
  </Full>;
}
