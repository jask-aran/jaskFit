import { createMemo, createRoot, createSignal } from "solid-js";
import { haptic, toast } from "../port";
import { accessOf, daysLeft, type Access } from "../domain/access";
import { pro } from "../services/account";
import { buy, kept, manageSubscription, pending, plans, refreshShop } from "../services/billing";
import { today } from "./nav";

export const access = createRoot(() => createMemo<Access>(() => { today(); return accessOf({ ...kept(), owned: kept().owned || (pro()?.until ?? 0) > Date.now(), now: Date.now() }); }));
/** What the badge on Trends says: the days still free, or Pro. Nothing where it isn't sold. */
export const badge = () => { const a = access(); return a.is === "trial" ? { pro: false, days: daysLeft(a.until, Date.now()) } : a.is === "subscribed" ? { pro: true, days: null } : null; };
export const locked = () => access().is === "ended";
export { manageSubscription, pending, plans };

const [busy, setBusy] = createSignal(false);
export { busy };
const once = async (run: () => Promise<unknown>) => { if (busy()) return; setBusy(true); try { await run(); } finally { setBusy(false); } };
export const subscribe = (plan: string) => once(async () => { if (await buy(plan)) haptic("confirm"); });
export const restore = () => once(async () => { await refreshShop(); if (access().is === "subscribed") haptic("confirm"); else if (access().is !== "free") toast("No subscription on this Google account"); });
