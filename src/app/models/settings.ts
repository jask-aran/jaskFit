import { createSheetSubmission } from "../submit";
import { openProfile } from "../../machines/profile";
import { activeGoal, state, weightTrend } from "../log";
import { exportData, importData as mergeBackup, saveProfile, saveSettings } from "../../store/store";
import { E, back, close, open, replace, today, unit } from "../nav";
import { messageOf, reportSaveError, sure, toast } from "../../port";
import { createSignal } from "solid-js";
import { type BodyFatMethod, type GoalPeriod, type Settings } from "../../domain/types";
import { startingBodyFat } from "../../domain/expenditure";
import { MEAL_TIMES, on, type Meal } from "../../domain/notify";
import { labelsOn } from "../../services/labelScans";
import { listBackups, restoreBackup, type Backup } from "../../services/backups";
import { appUpdate, installApp, updateApp } from "../../services/apkUpdates";
import { applyUpdate, checkWeb, webUpdate } from "../../services/updates";
import { goals, parseKey } from "../../domain/calc";
import { type SettingsPart } from "../../machines/app";

export const save = (patch: Partial<Settings>) => { saveSettings(patch).catch(reportSaveError); };
export const day = (at: number, year = false) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
// Validate the entire backup before the first write.
export const importData = async (file: { text(): Promise<string> }) => {
  try {
    const result = await mergeBackup(JSON.parse(await file.text()));
    toast(`Imported ${result.events} entries, ${result.foods} foods`);
  } catch (error) { toast("Import failed: " + messageOf(error)); }
};
// The copy kept before this update, as the exact saved text.
export const restore = async (b: Backup) => {
  if (await sure(`Replace everything saved since ${day(b.at)} with the copy from before the update?`, "Replace")) restoreBackup(b);
};
export const copyData = async () => {
  try { await navigator.clipboard.writeText(exportData()); toast("Copied all data as JSON"); }
  catch (error) { toast("Copy failed: " + messageOf(error)); }
};

export function settingsModel(p: { first?: boolean }) {
  const { busy, submit } = createSheetSubmission();
  const editor = openProfile(state.events, state.settings, !!p.first);
  const done = () => submit(() => saveProfile(editor.build()), () => {
    if (p.first) replace({ name: "goals" });
    else { back(); toast("Saved"); }
  });
  const exit = () => p.first ? submit(() => saveProfile(editor.build("skip")), close) : back();
  const s = editor.settings, change = editor.change;
  return { busy, editor, done, exit, s, change };
}

export function aboutYouModel() {
  const s = () => state.settings;
  return { s };
}

export function bodyFatModel(p: { s: Settings; change: (patch: Partial<Settings>) => unknown; live?: boolean }) {
  const [adding, setAdding] = createSignal<{ pct?: number; method: BodyFatMethod }>();
  const est = () => startingBodyFat(p.s, weightTrend().at(-1)?.trend ?? 75);
  const addReading = () => { const a = adding(); if (!a?.pct) return;
    saveSettings({ bodyFatReadings: [...(p.s.bodyFatReadings ?? []), { at: Date.now(), pct: a.pct, method: a.method }] }).then(() => { setAdding(undefined); toast("Reading saved"); }).catch(reportSaveError); };
  return { adding, setAdding, est, addReading };
}

export function weighingModel() {
  const s = () => state.settings;
  return { s };
}

export function notificationsModel() {
  const s = () => state.settings, n = () => s().notify ?? {};
  const set = (patch: NonNullable<Settings["notify"]>) => save({ notify: { ...n(), ...patch } });
  const time = (m: Meal) => n().mealTimes?.[m] ?? MEAL_TIMES[m];
  return { s, n, set, time };
}

export function displayModel() {
  const s = () => state.settings;
  return { s };
}

export function exercisesModel() {
  const list = () => state.exercises.slice().sort((a, b) => b.createdAt - a.createdAt);
  return { list };
}

export function dataModel() {
  const [send, setSend] = createSignal(labelsOn());
  const [backups, setBackups] = createSignal<Backup[]>([]);
  listBackups().then(setBackups);
  return { send, setSend, backups };
}

export function appUpdateRowModel() {
  const app = appUpdate, release = () => { const x = app(); return "release" in x ? x.release : undefined; };
  const busy = () => ["checking", "downloading"].includes(app().phase) || webUpdate() === "checking";
  const word = () => release() ? { waiting: "Download", downloading: "Downloading…", ready: "Install" }[app().phase as "waiting" | "downloading" | "ready"]
    : busy() ? "Checking…" : webUpdate() === "ready" ? "Restart" : app().phase === "failed" || webUpdate() === "failed" ? "Try again" : webUpdate() === "current" ? "Up to date" : "Check";
  const go = async () => {
    if (app().phase === "ready") return installApp();
    if (!release() && webUpdate() === "ready") return applyUpdate();
    await updateApp(); if (!release()) await checkWeb(true);
  };
  return { release, busy, word, go };
}

export function settingsPageModel() {
  const all = () => goals(state.events).slice().reverse();
  const cur = () => activeGoal(today());
  const s = () => state.settings;
  const name = (g: GoalPeriod) => g.targetKg ? `${g.targetKg} kg${g.targetDate ? " by " + parseKey(g.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `${E(g.kcal)} ${unit()} a day`;
  const go = (part: SettingsPart) => () => open({ name: "settingsPart", part });
  const bf = () => startingBodyFat(s(), weightTrend().at(-1)?.trend ?? 75);
  const notes = () => { const n = s().notify ?? {}; const k = [on(n.meals), on(n.workout), on(s().weighNudge?.on), on(n.budget)].filter(Boolean).length; return k === 4 ? "All on" : k ? `${k} of 4 on` : "All off"; };
  const mine = () => state.exercises.length;
  return { all, cur, s, name, go, bf, notes, mine };
}
