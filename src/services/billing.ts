import { createSignal } from "solid-js";
import { App } from "@capacitor/app";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { Plan } from "../domain/access";

/* The Trends subscription, sold by Google Play (JaskFitBillingPlugin). Google holds who has paid, against their Play
   account: there's no jaskFit account and nothing about it leaves the phone. */
type Told = { sells: boolean; known: boolean; owned: boolean; pending: boolean; plans: Plan[] };
export type Shop = {
  state(): Promise<Told>;
  subscribe(o: { plan: string }): Promise<{ done: boolean }>;
  manage(): Promise<void>;
  addListener(event: "changed", f: () => void): Promise<PluginListenerHandle>;
};
declare global { var jfShop: Shop | undefined }
// Held in an object: a plugin has a `then`, so a promise resolving to one never settles.
const native = { plugin: registerPlugin<Shop>("JaskFitBilling") };
// A test stands in for Google Play with jfShop.
const shop = (): { plugin: Shop } | undefined => globalThis.jfShop ? { plugin: globalThis.jfShop } : Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("JaskFitBilling") ? native : undefined;

// What Google last said is kept, so being offline neither locks out someone who has paid nor opens what's ended.
const KEY = "jf.trends";
type Kept = { sells: boolean; owned: boolean; since: number };
const read = (): Kept => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (v && Number.isFinite(v.since)) return { sells: v.sells === true, owned: v.owned === true, since: v.since }; } catch { /* starts again */ } return { sells: false, owned: false, since: 0 }; };
const [kept, setKept] = createSignal<Kept>({ sells: false, owned: false, since: 0 }), [plans, setPlans] = createSignal<Plan[]>([]), [pending, setPending] = createSignal(false);
export { kept, plans, pending };

export async function refreshShop() {
  const s = shop(); if (!s) return;
  const told = await s.plugin.state(), was = kept().since ? kept() : read();
  // The free days start the first time a copy that can sell it is opened, and never again on this phone.
  const next = { sells: told.sells, owned: told.known ? told.owned : was.owned, since: was.since || (told.sells ? Date.now() : 0) };
  setKept(next); setPending(told.pending); if (told.plans.length || !told.sells) setPlans(told.plans);
  if (next.since) try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* full: it's asked again next time */ }
}
export async function buy(plan: string) { const s = shop(); if (!s) return false; const { done } = await s.plugin.subscribe({ plan }); await refreshShop(); return done; }
export const manageSubscription = async () => { await shop()?.plugin.manage(); };

export function startBilling() {
  if (shop()) setKept(read());
  const again = () => { void refreshShop().catch(() => { /* offline: what was last known stands */ }); };
  again(); void shop()?.plugin.addListener("changed", again);
  // It may have been cancelled, paid or run out in Google Play meanwhile.
  void App.addListener("resume", again);
}
