import { Capacitor } from "@capacitor/core";
import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { WORKOUT_ID, type LiveCard, type Planned } from "../domain/notify";

// The phone's notifications, through Capacitor's local notifications plugin. An app installed before the plugin was
// added (or the web) doesn't have it, so every call checks first and quietly does nothing.
export const available = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("LocalNotifications");
let granted: boolean | undefined;
async function allowed() {
  if (!available()) return false;
  if (granted !== undefined) return granted;
  try { const p = await LocalNotifications.checkPermissions(); granted = p.display === "granted" || (await LocalNotifications.requestPermissions()).display === "granted"; }
  catch { granted = false; }
  return granted;
}
const NUDGE_IDS = (ids: number[]) => ids.filter(id => id !== WORKOUT_ID);
// Inexact on purpose: asking for exact alarms opens Android's "Alarms & reminders" settings on every schedule until
// it's allowed, and a reminder a few minutes late is fine.
const EASY = { isExactNotification: false } as const;
// Replace every scheduled nudge with this plan.
export async function scheduleNudges(plan: Planned[]) {
  if (!(await allowed())) return;
  try {
    const pending = await LocalNotifications.getPending();
    const old = NUDGE_IDS(pending.notifications.map(n => n.id));
    if (old.length) await LocalNotifications.cancel({ notifications: old.map(id => ({ id })) });
    if (plan.length) await LocalNotifications.schedule({ notifications: plan.map(p => ({ ...EASY, id: p.id, title: p.title, body: p.body, schedule: { at: new Date(p.at), allowWhileIdle: true }, extra: { kind: p.kind } })) });
  } catch { /* a refused schedule leaves the in-app nudges */ }
}
export async function notifyNow(n: { id: number; title: string; body: string; kind: string }) {
  if (!(await allowed())) return;
  try { await LocalNotifications.schedule({ notifications: [{ ...EASY, id: n.id, title: n.title, body: n.body, extra: { kind: n.kind } }] }); } catch { /* best effort */ }
}
// The live workout (JaskFitLivePlugin): silent, its clocks run by Android, with buttons for the rest.
const Live = registerPlugin<{
  show(o: LiveCard): Promise<void>; clear(): Promise<void>; take(): Promise<{ rest?: { until: number; total: number }; open?: boolean }>;
  addListener(event: "changed", f: () => void): Promise<PluginListenerHandle>;
}>("JaskFitLive");
export const hasLive = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("JaskFitLive");
export async function showLive(card: LiveCard) { if (await allowed()) await Live.show(card).catch(() => {}); }
export async function clearLive() { if (hasLive()) await Live.clear().catch(() => {}); }
/** Tells you what was done from the notification, now and whenever something is. */
export function onLive(run: (did: { rest?: { until: number; total: number }; open?: boolean }) => void) {
  if (!hasLive()) return;
  const ask = () => void Live.take().then(run).catch(() => {});
  void Live.addListener("changed", ask); document.addEventListener("visibilitychange", () => { if (!document.hidden) ask(); }); ask();
}
// For an app without that plugin, the ongoing workout notification: posted again with the same id to update it, cancelled when the workout ends.
// Android keeps it until cancelled (ongoing). A ticking clock while the app is closed needs a native foreground
// service, which this doesn't add: the text updates whenever the app does.
export async function showOngoing(n: { id: number; title: string; body: string }) {
  if (!(await allowed())) return;
  // A channel of its own that never sounds or buzzes: it's posted again at every change.
  try { await LocalNotifications.createChannel({ id: "workout-quiet", name: "Workout in progress", importance: 2, vibration: false });
    await LocalNotifications.schedule({ notifications: [{ ...EASY, id: n.id, channelId: "workout-quiet", title: n.title, body: n.body, ongoing: true, autoCancel: false, extra: { kind: "workout" } }] }); } catch { /* best effort */ }
}
export async function clearOngoing(id: number) {
  if (!available()) return;
  try { await LocalNotifications.cancel({ notifications: [{ id }] }); await LocalNotifications.removeDeliveredNotifications({ notifications: [{ id, title: "", body: "" }] }); } catch { /* best effort */ }
}
export function onTap(run: (kind: string | undefined) => void) {
  if (!available()) return;
  LocalNotifications.addListener("localNotificationActionPerformed", (a) => run(a.notification.extra?.kind)).catch(() => {});
}
