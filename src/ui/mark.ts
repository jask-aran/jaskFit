import { createSignal } from "solid-js";

/* The ring and tick beside the plus: the one "that's done" drawing, first an update's, now also what's saved. Each
   showing has its own number, so one straight after another draws again. */
const [mark, set] = createSignal<number>();
let n = 0;
export { mark };
export const showMark = () => set(++n);
export const clearMark = () => set(undefined);
