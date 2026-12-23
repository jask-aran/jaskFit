import { createSignal } from "solid-js";

/** What the camera last read on a pack for How much, which is still open under it: whose, and how much is in one. */
export const [packRead, setPackRead] = createSignal<{ food: string; amt: number }>();
