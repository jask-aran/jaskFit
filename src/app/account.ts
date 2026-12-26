import { createEffect, createRoot, createSignal, on, untrack } from "solid-js";
import { haptic, messageOf, sure, toast } from "../port";
import * as service from "../services/account";
import { kept, token } from "../services/billing";
import { state } from "../store/session";

export { canGoogle, devices, deviceId, digits, email, othersLog, recoveryCode, waiting } from "../services/account";
export type AccountIs = "none" | ReturnType<typeof service.accountIs>;
/** none: this copy has no account server, so says nothing about accounts. */
export const accountIs = (): AccountIs => service.server() ? service.accountIs() : "none";
/** at: when everything last went; changes: how many haven't; photos: how many are missing everywhere; stuck: why the last try didn't finish. */
export const syncIs = () => ({ at: service.synced(), changes: service.unsynced(), photos: service.photosMissing(), stuck: service.stuck() });
export const accountState = () => ({ is: accountIs(), email: service.email(), waiting: service.waiting().length, othersLog: service.othersLog(), sync: syncIs() });

const [busy, setBusy] = createSignal(false), [sentTo, setSentTo] = createSignal<string | null>(null), [wrong, setWrong] = createSignal<string | null>(null);
export { busy, sentTo, wrong };
/** One thing at a time; what went wrong is said on the page, beside what was typed. */
const once = async (run: () => Promise<unknown>) => { if (busy()) return; setBusy(true); setWrong(null); try { await run(); } catch (e) { setWrong(messageOf(e)); haptic("destructive"); } finally { setBusy(false); } };
export const look = () => { if (accountIs() === "out") void service.findMethods().catch(() => { /* asked again with the code */ }); else if (accountIs() !== "none") void service.refresh().catch(() => {}); };
export const sendCode = (to: string) => once(async () => { const at = to.trim().toLowerCase(); await service.askCode(at); setSentTo(at); });
export const backToEmail = () => { setSentTo(null); setWrong(null); };
export const enterCode = (six: string) => once(async () => { await service.useCode(sentTo()!, six.replace(/\D/g, "")); setSentTo(null); haptic("confirm"); });
export const google = () => once(async () => { if (await service.useGoogle()) haptic("confirm"); });
export const openWithCode = (typed: string) => once(async () => { if (!await service.openWithCode(typed)) throw new Error("That code doesn't open this account"); haptic("confirm"); });
export const askToBeLetIn = () => once(service.askToBeLetIn), letIn = (id: string) => once(async () => { await service.letIn(id); haptic("confirm"); }), turnAway = (id: string) => once(() => service.turnAway(id));
export const savedCode = service.savedCode, takeLog = () => once(async () => { await service.takeLog(); haptic("confirm"); });
export const newCode = () => once(async () => { if (await sure("Make a new recovery code? The old one stops working.", "New code")) await service.newCode(); });
export const startAgain = () => once(async () => { if (await sure("Start the account's data again? What's synced is deleted for good. This phone's log is kept, and goes up in its place.", "Start again")) await service.startAgain(); });
export const signOut = () => once(async () => { if (await sure("Sign out? Your log stays on this phone and stops syncing.", "Sign out")) await service.signOut(); });
export const removeDevice = (id: string) => once(() => service.removeDevice(id));
export const deleteAccount = () => once(async () => { if (!await sure(`Delete your account and everything synced to it? Your log stays on this phone.${kept().owned ? " This doesn't cancel your subscription: do that in Google Play." : ""}`, "Delete account")) return; await service.deleteAccount(); toast("Account deleted"); });
export const syncNow = () => once(async () => { await service.refresh(); await service.sync(); });

export function startAccounts() {
  if (!service.server()) return;
  createRoot(() => {
    let begun = false, timer: ReturnType<typeof setTimeout> | undefined;
    createEffect(() => { if (state.loaded && !begun) { begun = true; untrack(service.startAccount); } });
    // A few seconds after the last change, so a meal being put together goes once.
    createEffect(on(() => [state.events, state.foods, state.recipes, state.presets, state.exercises, state.settings], () => { clearTimeout(timer); timer = setTimeout(() => { if (service.accountIs() === "in") void service.sync(); }, 3000); }, { defer: true }));
    // Pro bought on this phone counts for the account, whichever came first.
    createEffect(() => { const t = token(), is = service.accountIs(); if (t && is !== "out" && !service.pro()) void service.linkPurchase(t).catch(() => { /* tried again next launch */ }); });
  });
}
