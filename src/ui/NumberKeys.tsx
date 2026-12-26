import { haptic } from "../port";
import { createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { Dumbbell } from "lucide-solid";
import { typeKey } from "../domain/amount";
import { loaded, platesFor, type Load } from "../domain/plates";
import { PlateKeys, PlateTotal } from "./PlateKeys";
import { KeySheet } from "./KeySheet";
import type { Finish } from "./kitchen";

/** Spread on an input that only takes a number: the app's own keys come up for it in place of the phone's keyboard.
    signed: it can go below nought. digits: a code, whose leading noughts count. */
export const numberField = (kind: "" | "signed" | "digits" = "") => ({ "data-keys": kind, inputmode: "none" as const, autocomplete: "off" });

/** What a field's row gives its keys. finish: a tick that finishes the row, for as long as there is one. yours: the plates its
    weights were made with before. */
type Row = { finish: () => Finish | undefined; yours: () => readonly Load[] };
export const keysFor = (el: HTMLInputElement, row: Row) => { rows.set(el, row); };
const rows = new WeakMap<HTMLInputElement, Row>();

/** What a field's "counted" event says: the plates on one end, and whether that's how they were left. */
export type Counted = { kg: number; plates: number[]; kept: boolean };
const byTouch = () => matchMedia("(pointer: coarse)").matches;
const FIELD = "input[data-keys]", DIGITS = 14;
const typedInto = (kind: string, was: string, k: string) => {
  if (kind === "digits") return k === "⌫" ? was.slice(0, -1) : /^\d$/.test(k) && was.length < DIGITS ? was + k : was;
  const minus = was.startsWith("-"), n = was.replace("-", "");
  return k === "±" ? (minus ? n : `-${n}`) : (minus ? "-" : "") + typeKey(n, k);
};

/** The number keyboard for every such field, once for the whole app. It types into whichever has the focus, as a
    keyboard would, so each field goes on saving the way it already does. */
export function NumberKeys() {
  const [on, setOn] = createSignal<HTMLInputElement>();
  // A field that says what bar it loads can be filled by plates instead. The choice stays from field to field.
  const [plates, setPlates] = createSignal(false), [bar, setBar] = createSignal<number>(), [total, setTotal] = createSignal(0), [side, setSide] = createSignal<number[]>([]), [tooMany, setTooMany] = createSignal(false);
  // The weight as typed, or last time's while nothing is typed.
  const load = (el: HTMLInputElement) => { const b = el.dataset.load === undefined ? undefined : Number(el.dataset.load), t = Number(el.value || el.placeholder) || 0, count = b === undefined ? undefined : platesFor(t, b, rows.get(el)?.yours());
    setBar(b); setTotal(t); setSide(count?.side ?? []); setTooMany(!!count?.tooMany); };
  // Tapped, a field is picked: the first key replaces what was there. Delete takes its last digit off instead, to change it.
  let fresh = false, dirty = false, counted = false;
  const settled = (el: HTMLElement) => { fresh = false; el.removeAttribute("data-fresh"); };
  const pick = (el: HTMLInputElement) => { fresh = true; if (el.value) el.setAttribute("data-fresh", ""); };
  const others = (el: HTMLElement) => [...(el.closest(".full, .screen") ?? document).querySelectorAll<HTMLInputElement>(FIELD)].filter(x => x.offsetParent && !x.disabled);
  const after = () => { const el = on(); if (!el) return undefined; const all = others(el); return all[all.indexOf(el) + 1]; };
  const key = (k: string) => {
    const el = on(); if (!el) return; haptic("select");
    const v = typedInto(el.dataset.keys!, fresh && /^[\d.]$/.test(k) ? "" : el.value, k); settled(el); dirty = true; counted = false;
    el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); load(el);
  };
  // The field's owner hears which plates are on, and which they were in the end, so what's passed on the way isn't kept.
  const told = (el: HTMLInputElement, kept: boolean) => el.dispatchEvent(new CustomEvent<Counted>("counted", { detail: { kg: total(), plates: side(), kept } }));
  const onSide = (s: number[]) => { const el = on(), b = bar(); if (!el || b === undefined) return;
    const t = loaded(s, b); setSide(s); setTotal(t); settled(el); dirty = counted = true; el.value = String(t); el.dispatchEvent(new Event("input", { bubbles: true })); told(el, false); };
  // Another bar under the same plates: what changes is the weight. The field's owner keeps the choice.
  const onBar = (kg: number) => { const el = on(); if (!el) return; el.dataset.load = String(kg); setBar(kg); el.dispatchEvent(new CustomEvent("barchange", { detail: kg }));
    if (el.value || side().length) onSide(side()); };
  const next = () => { haptic("select"); const n = after(); if (n) n.focus({ preventScroll: true }); else on()?.blur(); };
  onMount(() => {
    const into = (e: FocusEvent) => { const el = e.target; if (el instanceof HTMLInputElement && el.matches(FIELD)) { dirty = counted = false; pick(el); setOn(el); load(el); } };
    // Left for another app with a field still in focus, Android brings its own keyboard up on the way back. So it's let go of first.
    const leaving = () => { const el = document.activeElement; if (el instanceof HTMLInputElement && el.matches(FIELD) && byTouch()) el.blur(); };
    const hidden = () => { if (document.hidden) leaving(); };
    // A finger picks the whole figure, again if it's already in the field: no caret or handle, as the keys only type at the end.
    const press = (e: MouseEvent) => { const el = e.target; if (el instanceof HTMLInputElement && el.matches(FIELD) && !el.disabled && byTouch()) { e.preventDefault(); el.focus({ preventScroll: true }); } };
    const tapped = (e: MouseEvent) => { const el = on(); if (el && e.target === el) pick(el); };
    const out = (e: FocusEvent) => {
      const el = on(); if (!el || e.target !== el) return; settled(el);
      // A browser only tells a field it changed when it did the typing.
      if (counted) { counted = false; told(el, true); }
      if (dirty) { dirty = false; el.dispatchEvent(new Event("change", { bubbles: true })); }
      if (!(e.relatedTarget instanceof Element && e.relatedTarget.matches(FIELD))) setOn(undefined);
    };
    // A real keyboard types the same characters and no others.
    const guard = (e: InputEvent) => { const el = e.target; if (!(el instanceof HTMLInputElement) || !el.matches(FIELD)) return;
      const text = e.data ?? e.dataTransfer?.getData("text") ?? "", kind = el.dataset.keys;
      if (text && !(kind === "digits" ? /^\d+$/ : kind === "signed" ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/).test(text) || text.includes(".") && el.value.includes(".") && el.selectionStart === el.selectionEnd) e.preventDefault(); else settled(el); };
    // Typed or pasted by a real keyboard: the plates are counted again. Our own keys have done it already.
    const typed = (e: Event) => { const el = on(); if (el && e.target === el && el.dataset.load !== undefined && e.isTrusted) { counted = false; load(el); } };
    const counting = () => setPlates(true);
    document.addEventListener("input", typed); document.addEventListener("mousedown", press); document.addEventListener("click", tapped); document.addEventListener("visibilitychange", hidden); window.addEventListener("blur", leaving);
    document.addEventListener("plates", counting); document.addEventListener("focusin", into); document.addEventListener("focusout", out); document.addEventListener("beforeinput", guard);
    onCleanup(() => { document.removeEventListener("input", typed); document.removeEventListener("mousedown", press); document.removeEventListener("click", tapped); document.removeEventListener("visibilitychange", hidden); window.removeEventListener("blur", leaving); document.removeEventListener("plates", counting); document.removeEventListener("focusin", into); document.removeEventListener("focusout", out); document.removeEventListener("beforeinput", guard); });
  });
  // Made again only when plates become possible or are switched to, not at every change of bar, so the view stays put.
  const loads = createMemo(() => bar() !== undefined);
  const tool = createMemo(() => !loads() ? undefined : { label: plates() ? "Number keys" : "Plates", icon: <Dumbbell />, on: plates(), toggle: () => setPlates(!plates()),
    head: <PlateTotal total={total()} bar={bar()!} side={side()} tooMany={tooMany()} />, panel: <PlateKeys bar={bar()!} side={side()} tooMany={tooMany()} onSide={onSide} onBar={onBar} /> });
  // Finishing puts the keys away: what's next is a rest, not another figure.
  const finish = createMemo(() => { const el = on(), f = el && rows.get(el)?.finish(); return f ? { ...f, run: () => { el.blur(); f.run(); } } : undefined; });
  return <KeySheet finish={finish()} tool={tool()} open={!!on()} at={on()} lit={on} keep={FIELD} signed={on()?.dataset.keys === "signed"} label="Number keys" onKey={key} onClose={() => on()?.blur()} onNext={next} nextLabel={after() ? "Next" : "Done"} />;
}
