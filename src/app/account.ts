import { createEffect, createRoot, createSignal, on, untrack } from "solid-js";
import { haptic, messageOf, sure, toast } from "../port";
import * as service from "../services/account";
import { kept, token } from "../services/billing";
import { state } from "../store/session";

export { canGoogle, devices, deviceId, digits, email, links, othersLog, recoveryCode, waiting } from "../services/account";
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
const [sentAt, setSentAt] = createSignal(0);
/** When the last code was sent. Another can go half a minute later. */
export { sentAt };
export const sendCode = (to: string) => once(async () => { const at = to.trim().toLowerCase(); await service.askCode(at); setSentTo(at); setSentAt(Date.now()); });
export const resend = () => { const what = confirming(), to = sentTo(); return what ? once(async () => { await service.askConfirm(what); setSentAt(Date.now()); }) : to ? sendCode(to) : undefined; };
export const backToEmail = () => { setSentTo(null); setWrong(null); };
export const enterCode = (six: string) => once(async () => { await service.useCode(sentTo()!, six.replace(/\D/g, "")); setSentTo(null); setToConfirm(null); haptic("confirm"); });
export const google = () => once(async () => { if (await service.useGoogle()) { setToConfirm(null); haptic("confirm"); } });
export const openWithCode = (typed: string) => once(async () => { if (!await service.openWithCode(typed)) throw new Error("That code doesn't open this account"); haptic("confirm"); });
export const askToBeLetIn = () => once(service.askToBeLetIn), letIn = (id: string) => once(async () => { await service.letIn(id); haptic("confirm"); }), turnAway = (id: string) => once(() => service.turnAway(id));
export const savedCode = service.savedCode, takeLog = () => once(async () => { await service.takeLog(); haptic("confirm"); });
export const newCode = () => once(async () => { if (await sure("Make a new recovery code? The old one stops working.", "New code")) await service.newCode(); });
// Both of these can't be undone, so each is asked about, then takes a code from the account's own email.
const [toConfirm, setToConfirm] = createSignal<service.Confirms | null>(null);
/** What the emailed code will do, while it's waited for: only where it can still be done. */
export const confirming = () => { const what = toConfirm(), is = accountIs(); return what === "data" && is === "locked" || what === "account" && is === "in" ? what : null; };
const askConfirm = (what: service.Confirms, question: string, yes: string) => once(async () => { if (!await sure(question, yes)) return; await service.askConfirm(what); setToConfirm(what); setSentAt(Date.now()); });
export const cancelConfirm = () => { setToConfirm(null); setWrong(null); };
export const confirm = (typed: string) => once(async () => {
  const what = confirming(), six = typed.replace(/\D/g, ""); if (!what) return;
  if (what === "data") await service.startAgain(six); else { await service.deleteAccount(six); toast("Account deleted"); }
  setToConfirm(null);
});
export const startAgain = () => askConfirm("data", "Start the account's data again? What's synced is deleted for good. This phone's log is kept, and goes up in its place.", "Start again");
export const signOut = () => once(async () => { if (await sure("Sign out? Your log stays on this phone and stops syncing.", "Sign out")) await service.signOut(); });
export const removeDevice = (id: string) => once(async () => { if (await sure(`Sign out ${service.devices().find(d => d.id === id)?.name ?? "that phone"}? Getting back in takes another phone or your recovery code.`, "Sign out")) await service.removeDevice(id); });
export const deleteAccount = () => askConfirm("account", `Delete your account and everything synced to it? Your log stays on this phone.${kept().owned ? " This doesn't cancel your subscription: do that in Google Play." : ""}`, "Delete account");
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
