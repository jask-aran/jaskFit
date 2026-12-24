import { access, badge, busy, manageSubscription, pending, plans, restore, subscribe } from "../app/subscription";
import { act, str } from "./contract";

/** jaskFit Pro, the subscription with Trends in it: whether that's open and until when (ms), what it costs, and its actions. pending: paid for, but
    Google is still waiting on the money. */
export const subscription = () => ({
  show: () => { const a = access(); return { is: a.is, until: "until" in a ? a.until : null, daysLeft: badge()?.days ?? null, plans: plans().map(p => ({ id: p.id, price: p.price, period: p.period })), pending: pending(), busy: busy() }; },
  acts: { subscribe: act({ plan: str }, ({ plan }) => subscribe(plan)), restore: act(() => restore()), manage: act(() => manageSubscription()) },
});
