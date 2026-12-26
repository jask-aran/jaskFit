import { activeGoal, burnOn, diary, state, storeStatus, weightTrend } from "../app/log";
import { today } from "../app/nav";
import { BUNDLE, canUpdateApp, setLabelsOn } from "../app/device";
import { exportData } from "../store/store";
import { equipLabel, partLabel } from "../domain/exercises";
import { MEAL_TIMES, on } from "../domain/notify";
import type { Activity, BodyFatMethod, Settings } from "../domain/types";
import type { Sheet, SettingsPart } from "../machines/app";
import { appUpdateRowModel, backUp, restoreFile, bodyFatModel, dataModel, exercisesModel, importData, notificationsModel, restore, save, settingsModel, settingsPageModel } from "../app/models/settings";
import { ingredients } from "./food";
import { subscription } from "./subscription";
import { access } from "../app/subscription";
import { account } from "./account";
import { accountState } from "../app/account";
import { isDev } from "../services/build";
import { FONTS, font, setFont, type Font } from "../services/font";
import { devShopIs, setDevShop, type DevPayment, type DevPlan } from "../services/devShop";
import { ACTIVITY, act, blobOf, bool, check, file, gives, maybe, num, one, orUndefined, str, type Contract } from "./contract";

const M = maybe(num), TIME = check<string>({ type: "string", pattern: "^\\d\\d:\\d\\d$" }, v => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
const METHOD = one<Exclude<BodyFatMethod, "guide" | "formula">>("dexa", "scale", "tape");
const you = (s: Settings) => ({ sex: s.sex, age: s.age ?? null, heightCm: s.heightCm ?? null, activity: s.activity, unit: s.unit });
type Change = (patch: Partial<Settings>) => unknown;
const youActs = (change: Change) => ({ you: act({ sex: maybe(one("m", "f")), age: M, heightCm: M, activity: maybe(ACTIVITY), unit: maybe(one("kcal", "kJ")) }, ({ age, heightCm, ...v }) => change({ ...(age === undefined ? {} : { age: age ?? undefined }), ...(heightCm === undefined ? {} : { heightCm: heightCm ?? undefined }), ...Object.fromEntries(Object.entries(v).filter(([, x]) => x != null)) } as Partial<Settings>)) });
const fat = (s: () => Settings, change: Change) => { const m = bodyFatModel({ get s() { return s(); }, change });
  return { show: () => ({ about: m.est().pct, give: m.est().sd, from: s().bodyFatSource ?? null, pct: s().bodyFat ?? null, waistCm: s().waistCm ?? null, readings: s().bodyFatReadings ?? [] }),
    acts: { bodyFat: act({ pct: num }, ({ pct }) => change({ bodyFat: pct, bodyFatSource: "guide" })), waist: act({ cm: M }, ({ cm }) => change({ waistCm: orUndefined(cm) })), reading: act({ pct: num, method: METHOD }, ({ pct, method }) => m.addReading(pct, method)) } }; };

/** The first run: about you, kept together until Next. */
export const settings = (s: Extract<Sheet, { name: "settings" }>) => {
  const m = settingsModel(s), f = fat(m.s, m.change);
  return { show: () => ({ first: !!s.first, busy: m.busy(), ...you(m.s()), weightKg: m.editor.kg() ?? null, needsWeight: !!s.first && !(m.editor.kg()! > 0), bodyFat: f.show(), canGoOn: !m.busy() && !m.editor.invalid() && (!s.first || m.editor.kg()! > 0) }),
    acts: { ...youActs(m.change), bodyFat: f.acts.bodyFat, waist: f.acts.waist, weight: act({ kg: M }, ({ kg }) => m.editor.measure(orUndefined(kg))), done: act(() => m.done()), leave: act(() => m.exit()) } };
};
/** Each part of Settings. */
export const settingsParts = {
  you: () => { const f = bodyFatModel({ get s() { return state.settings; }, change: save }); return { show: () => ({ ...you(state.settings), burn: burnOn()(today()), weightKg: weightTrend().at(-1)?.trend ?? null, bodyFat: f.est().pct }), acts: youActs(save) }; },
  body: () => fat(() => state.settings, save),
  weighing: () => ({ show: () => ({ wakeTime: state.settings.wakeTime ?? "07:00", reminder: on(state.settings.weighNudge?.on) }), acts: { wake: act({ at: TIME }, ({ at }) => save({ wakeTime: at })), reminder: act({ on: bool }, v => save({ weighNudge: { ...state.settings.weighNudge, on: v.on } })) } }),
  notifications: () => { const m = notificationsModel(), KIND = one("meals", "workout", "budget"), MEAL = one("Breakfast", "Lunch", "Dinner");
    return { show: () => ({ meals: on(m.n().meals), workout: on(m.n().workout), budget: on(m.n().budget), weighIn: on(m.s().weighNudge?.on), mealTimes: (Object.keys(MEAL_TIMES) as (keyof typeof MEAL_TIMES)[]).map(meal => ({ meal, at: m.time(meal) })) }),
      acts: { notify: act({ of: KIND, on: bool }, v => m.set({ [v.of]: v.on })), reminder: act({ on: bool }, v => save({ weighNudge: { ...m.s().weighNudge, on: v.on } })), mealTime: act({ meal: MEAL, at: TIME }, ({ meal, at }) => m.set({ mealTimes: { ...m.n().mealTimes, [meal]: at } })) } }; },
  display: () => ({ show: () => ({ energy: state.settings.unit, font: font(), fonts: FONTS.map(f => ({ ...f })) }), acts: { unit: act({ is: one("kcal", "kJ") }, ({ is }) => save({ unit: is })), font: act({ is: one<Font>(...FONTS.map(f => f.v)) }, ({ is }) => setFont(is)) } }),
  exercises: () => { const m = exercisesModel(); return { show: () => ({ exercises: m.list().map(e => ({ name: e.name, part: partLabel(e.part), gear: e.gear ?? equipLabel(e.equip), sent: !!e.submittedAt })) }), acts: {} }; },
  foods: ingredients,
  subscription: () => subscription(true),
  account,
  /** Only in the development copy: puts the pretend subscription where you want it. */
  testing: () => ({ show: () => { const s = devShopIs(); return { on: isDev(), plan: s.plan, payment: s.payment, waiting: s.pending }; }, acts: { plan: act({ is: one<DevPlan>("first", "last", "ended", "pro") }, ({ is }) => isDev() && setDevShop({ plan: is, pending: false })), payment: act({ is: one<DevPayment>("works", "fails", "waits") }, ({ is }) => isDev() && setDevShop({ payment: is })) } }),
  data: () => { const m = dataModel(); return { show: () => ({ kept: storeStatus().backend, note: storeStatus().note ?? null, sendsLabels: m.send(), earlier: m.backups()[0] ? { at: m.backups()[0].at } : null }),
    acts: { sendLabels: act({ on: bool }, v => { setLabelsOn(v.on); m.setSend(v.on); }), export: gives(act(() => ({ json: exportData() }))), import: act({ json: str }, ({ json }) => importData({ text: async () => json })),
      backup: gives(act(async () => { const { name, file: made, photos, missing } = await backUp(); return { name, photos, missing, file: made }; })), restoreFile: act({ file }, async ({ file: f }) => restoreFile(blobOf(f))), exportEarlier: gives(act(() => ({ json: m.backups()[0]?.raw ?? null }))), restoreEarlier: act(() => m.backups()[0] && restore(m.backups()[0])) } }; },
} satisfies Record<SettingsPart, () => Contract>;
export const SETTINGS_PARTS = Object.keys(settingsParts) as SettingsPart[];
export const settingsPart = (s: { part: SettingsPart }) => { const c = settingsParts[s.part](); return { show: () => ({ part: s.part, ...c.show() }), acts: c.acts as Contract["acts"] }; };
export const settingsTab = () => { const m = settingsPageModel(), up = appUpdateRowModel();
  return { show: () => ({ goal: m.cur() ? { name: m.name(m.cur()!), today: diary().budget(m.cur()!, today()), split: m.cur()!.split } : null, goals: m.all().length, you: you(m.s()), bodyFat: m.bf().pct, bodyFatFrom: m.s().bodyFatReadings?.length ? "reading" as const : m.s().bodyFatSource === "guide" ? "guide" as const : null, wakeTime: m.s().wakeTime ?? "07:00", weighReminder: on(m.s().weighNudge?.on), notifications: m.notes(), exercises: m.mine(), foods: state.foods.length, kept: storeStatus().backend, version: BUNDLE, canUpdate: canUpdateApp(), update: { busy: up.busy(), offers: up.word(), notes: up.release() ? up.release()!.notes || up.release()!.version : null }, hasGoal: !!activeGoal(today()), trends: access(), account: accountState(), testing: isDev() }),
    acts: { update: act(() => up.go()) } }; };
