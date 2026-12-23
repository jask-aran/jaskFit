import { createSignal } from "solid-js";

/* What there is to say about updates, one thing at a time, for as long as it's true: a new version ready to start, the
   one just started, or one that didn't. A UI keeps it somewhere out of the way (ours is the bubble on the dock). */
export type UpdateNotice = { kind: "ready" | "done" | "failed"; title: string; notes?: string; action?: { label: string; run: () => unknown } };
const [updateNotice, setNotice] = createSignal<UpdateNotice>();
export { updateNotice };
export const noticeUpdate = (n: UpdateNotice) => setNotice(n);
export const dismissUpdate = () => setNotice(undefined);
