import { Show } from "solid-js";
import { LiveCam } from "./LiveCam";
import { Spinner } from "./kit";

// The barcode camera on Add food: it looks for a barcode as long as it's open, and says which one is being looked up.
export const BarcodeCam = (p: { looking: string | null; onCode: (code: string) => void }) => <div class="bc">
  <LiveCam class="bc-cam" onCode={p.onCode} />
  <Show when={p.looking}><div class="kt-wait"><Spinner /><span>Looking up {p.looking}…</span></div></Show>
</div>;
