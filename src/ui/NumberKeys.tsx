import { createSignal, onCleanup, onMount } from "solid-js";
import { haptic } from "@/components/ui/haptics";
import { typeKey } from "../domain/amount";
import { KeySheet } from "./KeySheet";

/** Spread on an input that only takes a number: the app's own keys come up for it in place of the phone's keyboard.
    signed: it can go below nought. digits: a code, whose leading noughts count. */
export const numberField = (kind: "" | "signed" | "digits" = "") => ({ "data-keys": kind, inputmode: "none" as const, autocomplete: "off" });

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
  // The first key replaces what was there; delete takes its last digit off.
  let fresh = false, dirty = false;
  const settled = (el: HTMLElement) => { fresh = false; el.removeAttribute("data-fresh"); };
  const others = (el: HTMLElement) => [...(el.closest(".full, .screen") ?? document).querySelectorAll<HTMLInputElement>(FIELD)].filter(x => x.offsetParent && !x.disabled);
  const after = () => { const el = on(); if (!el) return undefined; const all = others(el); return all[all.indexOf(el) + 1]; };
  const key = (k: string) => {
    const el = on(); if (!el) return; haptic("select");
    const v = typedInto(el.dataset.keys!, fresh && /^[\d.]$/.test(k) ? "" : el.value, k); settled(el); dirty = true;
    el.value = v; el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const next = () => { haptic("select"); const n = after(); if (n) n.focus({ preventScroll: true }); else on()?.blur(); };
  onMount(() => {
    const into = (e: FocusEvent) => { const el = e.target; if (el instanceof HTMLInputElement && el.matches(FIELD)) { fresh = true; dirty = false; if (el.value) el.setAttribute("data-fresh", ""); setOn(el); } };
    const out = (e: FocusEvent) => {
      const el = on(); if (!el || e.target !== el) return; settled(el);
      // A browser only tells a field it changed when it did the typing.
      if (dirty) { dirty = false; el.dispatchEvent(new Event("change", { bubbles: true })); }
      if (!(e.relatedTarget instanceof Element && e.relatedTarget.matches(FIELD))) setOn(undefined);
    };
    // A real keyboard types the same characters and no others.
    const guard = (e: InputEvent) => { const el = e.target; if (!(el instanceof HTMLInputElement) || !el.matches(FIELD)) return;
      const text = e.data ?? e.dataTransfer?.getData("text") ?? "", kind = el.dataset.keys;
      if (text && !(kind === "digits" ? /^\d+$/ : kind === "signed" ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/).test(text) || text.includes(".") && el.value.includes(".") && el.selectionStart === el.selectionEnd) e.preventDefault(); else settled(el); };
    document.addEventListener("focusin", into); document.addEventListener("focusout", out); document.addEventListener("beforeinput", guard);
    onCleanup(() => { document.removeEventListener("focusin", into); document.removeEventListener("focusout", out); document.removeEventListener("beforeinput", guard); });
  });
  return <KeySheet open={!!on()} at={on()} lit={on} keep={FIELD} signed={on()?.dataset.keys === "signed"} label="Number keys" onKey={key} onClose={() => on()?.blur()} onNext={next} nextLabel={after() ? "Next" : "Done"} />;
}
