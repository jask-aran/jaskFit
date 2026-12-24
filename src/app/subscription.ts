import { createMemo, createRoot, createSignal } from "solid-js";
import { haptic, toast } from "../port";
import { accessOf, type Access } from "../domain/access";
import { buy, kept, manageSubscription, pending, plans, refreshShop } from "../services/billing";
import { today } from "./nav";

export const access = createRoot(() => createMemo<Access>(() => { today(); return accessOf({ ...kept(), now: Date.now() }); }));
export const locked = () => access().is === "ended";
export { manageSubscription, pending, plans };

const [busy, setBusy] = createSignal(false);
export { busy };
const once = async (run: () => Promise<unknown>) => { if (busy()) return; setBusy(true); try { await run(); } finally { setBusy(false); } };
export const subscribe = (plan: string) => once(async () => { if (await buy(plan)) haptic("confirm"); });
export const restore = () => once(async () => { await refreshShop(); if (access().is === "subscribed") haptic("confirm"); else if (access().is !== "free") toast("No subscription on this Google account"); });
