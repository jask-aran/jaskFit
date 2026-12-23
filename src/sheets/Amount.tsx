import * as core from "../core/food";
import { screen } from "../ui/screen";
import { haptic } from "../port";
import { For, Show, createEffect, createSignal, on, onCleanup, onMount } from "solid-js";
import { PACKS, typeKey } from "../domain/amount";
import type { Sheet } from "../machines/app";
import { back } from "../app/nav";
import { Full, Seg } from "../ui/kit";
import { Camera } from "lucide-solid";
import { Btn } from "../ui/food";
import { stepped } from "../ui/arrive";
import { Keypad, Makeup } from "../ui/kitchen";

// How much: what it comes to on top (its energy and macros), then the amount between − and +
// with its units as chips, then a number pad, so an amount is typed without the phone's keyboard. The first key replaces
// what's there. Add more goes back to Add food for the next thing; Add & done goes back to what you are building.
// Opened on an item already in the list, it saves or removes it.
export default function Amount(p: Omit<Extract<Sheet, { name: "amount" }>, "name">) {
  const s = screen(core.amount({ name: "amount", ...p })), d = () => s.data;
  // What's typed stays as it was typed until something else sets the amount.
  const [typed, setTyped] = createSignal<string>(), txt = () => pack() ? weighs() || "0" : typed() ?? String(d().count), ems = () => Math.max(1.4, txt().length * 0.62);
  const enter = (v: string) => { setTyped(v); const to = Number(v); if (Number.isFinite(to)) s.act("count", { to }); };
  const key = (k: string) => { haptic("select"); if (pack()) setWeighs(typeKey(weighs(), k)); else enter(typeKey(typed() ?? "", k)); };
  // What a whole can of it weighs, when nobody has said: the same number and keys, for that instead.
  const [pack, setPack] = createSignal<(typeof PACKS)[number]>(), [weighs, setWeighs] = createSignal(""), [by, setBy] = createSignal<"weight" | "servings">("weight");
  const whole = () => Number(weighs()) * (by() === "servings" ? d().serving ?? 1 : 1);
  createEffect(on(() => d().packRead, (amt) => { if (amt) { setBy("weight"); setWeighs(String(amt)); if (!pack()) setPack("pack"); } }, { defer: true }));
  const keepPack = () => { const is = pack(); if (is && whole() > 0) s.act("pack", { is, amt: whole() }); setPack(undefined); setWeighs(""); setTyped(undefined); };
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
    foot={<div class="wo-foot"><Show when={!pack()} fallback={<><Btn small onClick={() => { setPack(undefined); setWeighs(""); }}>Cancel</Btn><Btn small label="Scan the label" onClick={() => s.act("scanPack")}><Camera size={18} /></Btn><Btn onClick={keepPack} disabled={!(whole() > 0)}>Save the {pack()}</Btn></>}><Show when={p.editing} fallback={<>
        <Btn small onClick={() => s.act("add", {})} disabled={!d().valid}>Add &amp; done</Btn>
        <Show when={!d().swaps}><Btn onClick={() => s.act("add", { more: true })} disabled={!d().valid}>Add more</Btn></Show></>}>
        <Btn small onClick={() => s.act("remove")} disabled={d().busy}>Remove</Btn>
        <Btn onClick={() => s.act("save")} disabled={!d().valid}>Save</Btn>
      </Show></Show></div>}>
    <section class="pn-sec"><div class="kt-whole"><b>{d().name}</b><Show when={d().about}><span class="mono">{d().about}</span></Show></div><Makeup kcal={d().kcal} m={d()} /></section>
    <section class="pn-sec kt-amt">
      <div class="amt-row">
        <button class="amt-pm" aria-label="Less" disabled={!!pack()} onClick={() => { change(() => s.act("less")); stepped(numEl, -1); }}>−</button>
        <div class="amt-mid"><div class="amt-num">
          <input ref={numEl} inputmode="none" aria-label="Amount" value={txt()} style={{ width: `${ems()}em`, "--fit": fit() }}
            onFocus={() => setTyped(undefined)} onBlur={() => setTyped(undefined)}
            onInput={(ev) => { const v = ev.currentTarget.value.replace(",", "."); if (pack()) return void setWeighs(v); if (v === "") setTyped(v); else enter(v); }} />
        </div><div class="amt-g"><Show when={pack()} fallback={d().reads}><Show when={d().serving} fallback={`${d().base} in a whole ${pack()}`}>
          <Seg label="Given in" value={by()} onChange={(v) => { setBy(v); setWeighs(""); }} options={[{ v: "weight", label: d().base }, { v: "servings", label: "servings" }]} /></Show></Show></div></div>
        <button class="amt-pm" aria-label="More" disabled={!!pack()} onClick={() => { change(() => s.act("more")); stepped(numEl, 1); }}>+</button>
      </div>
      <Show when={!pack()} fallback={<div class="amt-units" role="radiogroup" aria-label="Comes in a"><For each={PACKS}>{(x) => <button role="radio" aria-checked={x === pack()} onClick={() => setPack(x)}>{x}</button>}</For></div>}><div class="amt-units" role="radiogroup" aria-label="Unit"><For each={d().units}>{(x) =>
        <button role="radio" aria-checked={x.label === d().unit} aria-label={`Unit: ${x.name}`} onClick={() => change(() => s.act("unit", { label: x.label }))}>{x.name}<Show when={x.weighs}><span class="mono">{x.weighs}</span></Show></button>}</For><Show when={d().packless}><button aria-label="Add what a whole can weighs" onClick={() => { haptic("select"); setPack("can"); }}>+ can</button></Show></div></Show>
    </section>
    <Keypad label="Amount keys" onKey={key} />
  </Full>;
}
