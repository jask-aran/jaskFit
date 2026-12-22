import { Show, createSignal, onCleanup } from "solid-js";
import { LiveCam } from "./LiveCam";
import { Spinner } from "./kit";
import { state } from "../store/store";
import { lookupProduct } from "../services/products";
import type { Food } from "../domain/types";

// The barcode camera on Add food: it looks for a barcode as long as it's open.
export function BarcodeCam(p: { onFood: (f: Food) => void; onUnknown: (code: string) => void }) {
  const [code, setCode] = createSignal<string>();
  let ask: AbortController | undefined;
  onCleanup(() => ask?.abort());
  const onCode = async (c: string) => {
    ask?.abort(); const mine = ask = new AbortController();
    setCode(c);
    const found = state.foods.find(f => f.barcode === c) ?? await lookupProduct(c, mine.signal).catch(() => null);
    if (mine.signal.aborted) return;
    setCode(undefined);
    if (found) p.onFood(found); else p.onUnknown(c);
  };
  return <div class="bc">
    <LiveCam class="bc-cam" onCode={onCode} />
    <Show when={code()}><div class="kt-wait"><Spinner /><span>Looking up {code()}…</span></div></Show>
  </div>;
}
