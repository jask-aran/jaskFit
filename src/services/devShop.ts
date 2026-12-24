import { createSignal } from "solid-js";
import { TRIAL_DAYS } from "../domain/access";
import { sure } from "../port";
import type { Shop } from "./billing";
import { install } from "./catalog";

/* A pretend Google Play for the development copy, so every state of the subscription can be tried. Settings, Testing sets it.
   Left alone, it's always the first of the free days. */
export type DevPlan = "first" | "last" | "ended" | "pro"; export type DevPayment = "works" | "fails" | "waits";
const KEY = "jf.dev.shop", DAY = 864e5, PLANS = ["first", "last", "ended", "pro"], PAYMENTS = ["works", "fails", "waits"];
type Set = { plan: DevPlan; payment: DevPayment; pending: boolean };
const read = (): Set => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (v && PLANS.includes(v.plan) && PAYMENTS.includes(v.payment)) return { plan: v.plan, payment: v.payment, pending: v.pending === true }; } catch { /* as new */ } return { plan: "first", payment: "works", pending: false }; };
const [now, setNow] = createSignal<Set>(); const get = () => now() ?? read();
const heard = new Set<() => void>();
export const devShopIs = get;
export function setDevShop(to: Partial<Set>) { const next = { ...get(), ...to }; setNow(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* for now only */ } heard.forEach(f => f()); }

export const devShop: Shop = {
  async state() { const s = get(), owned = s.plan === "pro";
    return { sells: true, known: true, owned, pending: s.pending && !owned, token: owned ? "dev:" + install() : null, since: Date.now() - (s.plan === "ended" ? TRIAL_DAYS + 1 : s.plan === "last" ? TRIAL_DAYS - 1 : 0) * DAY,
      plans: [{ id: "monthly", price: "$2.00", period: "P1M" }] }; },
  async subscribe({ plan }) {
    if (!await sure(`Pretend to pay $2.00? No money moves in the development app.`, "Pay")) return { done: false };
    const { payment } = get(); if (payment === "fails") throw new Error("Google Play couldn't take the payment");
    setDevShop(payment === "waits" ? { pending: true } : { plan: "pro", pending: false }); return { done: payment === "works" };
  },
  async manage() { if (await sure("Pretend to cancel? In the real app this opens Google Play.", "Cancel it")) setDevShop({ plan: "ended", pending: false }); },
  async addListener(_, f) { heard.add(f); return { remove: async () => { heard.delete(f); } }; },
};
