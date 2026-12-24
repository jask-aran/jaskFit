import { createSignal } from "solid-js";
import { App } from "@capacitor/app";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { Plan } from "../domain/access";
import { isDev } from "./build";
import { devShop } from "./devShop";

/* jaskFit Pro, the subscription that has Trends, sold by Google Play (JaskFitBillingPlugin). Google holds who has paid, against their Play
   account, so it needs no jaskFit account. Someone who has one can have it count there too (services/account.ts). */
/** token: what proves the purchase to the account server. since: only the pretend shop says when the free days began. */
type Told = { sells: boolean; known: boolean; owned: boolean; pending: boolean; plans: Plan[]; token?: string | null; since?: number };
export type Shop = {
  state(): Promise<Told>;
  subscribe(o: { plan: string }): Promise<{ done: boolean }>;
  manage(): Promise<void>;
  addListener(event: "changed", f: () => void): Promise<PluginListenerHandle>;
};
declare global { var jfShop: Shop | undefined }
// Held in an object: a plugin has a `then`, so a promise resolving to one never settles.
const native = { plugin: registerPlugin<Shop>("JaskFitBilling") };
// A test stands in for Google Play with jfShop, and the development copy has a pretend one.
const shop = (): { plugin: Shop } | undefined => globalThis.jfShop ? { plugin: globalThis.jfShop } : Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("JaskFitBilling") && !isDev() ? native : isDev() ? { plugin: devShop } : undefined;

// What Google last said is kept, so being offline neither locks out someone who has paid nor opens what's ended.
const KEY = "jf.trends";
type Kept = { sells: boolean; owned: boolean; since: number };
const read = (): Kept => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (v && Number.isFinite(v.since)) return { sells: v.sells === true, owned: v.owned === true, since: v.since }; } catch { /* starts again */ } return { sells: false, owned: false, since: 0 }; };
const [kept, setKept] = createSignal<Kept>({ sells: false, owned: false, since: 0 }), [plans, setPlans] = createSignal<Plan[]>([]), [pending, setPending] = createSignal(false), [token, setToken] = createSignal<string | null>(null);
export { kept, plans, pending, token };

export async function refreshShop() {
  const s = shop(); if (!s) return;
  const told = await s.plugin.state(), was = kept().since ? kept() : read();
  // The free days start the first time a copy that can sell it is opened, and never again on this phone.
  const next = { sells: told.sells, owned: told.known ? told.owned : was.owned, since: told.since ?? (was.since || (told.sells ? Date.now() : 0)) };
  setKept(next); setPending(told.pending); if (told.known) setToken(told.token ?? null); if (told.plans.length || !told.sells) setPlans(told.plans);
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
