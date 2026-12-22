import { createSignal } from "solid-js";
import { dateKey } from "../domain/calendar";
import { readSettings } from "../domain/codec";
import { uid } from "../domain/id";
import { positive } from "../domain/parse";
import type { Event, Settings, WeighIn } from "../domain/types";
import { lastWeighIn } from "../domain/weight";

export const editableSettings = ["unit", "age", "sex", "heightCm", "activity", "bodyFat", "groupFoods", "bodyFatSource", "waistCm", "bodyFatReadings", "wakeTime", "weighNudge", "notify", "rest"] as const;
export type SettingsPatch = Partial<Pick<Settings, typeof editableSettings[number]>>;
export type ProfileChange = {
  at: number;
  original: Settings;
  patch: SettingsPatch;
  first: boolean;
  measurement?: { original?: WeighIn; reading: WeighIn };
};

// First run and the Settings sheet have a Done button. Keep intermediate
// keystrokes here. A field the user didn't edit is never written back.
export function openProfile(events: Event[], original: Settings, first: boolean, at = Date.now()) {
  const day = dateKey(at);
  const previous = lastWeighIn(events, day);
  const today = previous && dateKey(previous.at) === day ? previous : undefined;
  const id = today?.id ?? uid();
  const [patch, setPatch] = createSignal<SettingsPatch>({});
  const [weight, setWeight] = createSignal<{ edited: boolean; kg?: number }>({ edited: false, kg: previous?.kg });
  const kg = () => weight().kg;
  const measure = (value?: number) => setWeight({ edited: true, kg: value });
  const settings = () => ({ ...original, ...patch() });
  function change(fields: SettingsPatch) {
    const next = { ...patch(), ...fields };
    for (const k of editableSettings) {
      if (next[k] === original[k]) delete next[k];
    }
    setPatch(next);
  }
  function invalid() {
    try {
      readSettings(patch(), original);
      if (kg() !== undefined) positive(kg(), "weight");
      return false;
    } catch { return true; }
  }
  function build(action: "save" | "skip" = "save"): ProfileChange {
    const command = { at, original, first, patch: patch() };
    // Closing the welcome sheet skips the unconfirmed reading and fields.
    if (action === "skip") return { ...command, patch: {} };
    if (invalid()) throw new Error("Check the profile values");
    const value = kg();
    if (!weight().edited || value === undefined || value === today?.kg) return command;
    const reading: WeighIn = { kind: "weigh", id, at: today?.at ?? at, kg: value, photos: today?.photos ?? [] };
    return { ...command, measurement: { original: previous, reading } };
  }
  return { kg, measure, settings, change, invalid, build };
}

export type NumericSetting = "age" | "heightCm" | "bodyFat";
type Edit = { original: Settings; at: number; value?: number };
type FieldState =
  | { phase: "idle" }
  | { phase: "editing"; edit: Edit }
  | { phase: "saving"; edit: Edit; done: Promise<void> };

// The Settings tab has no Done button. Finish an edit on blur, Enter or
// suspension. A repeated finish shares the in-flight save. Its completion
// may only clear that edit, never later typing in the same field.
export function createSettingField(key: NumericSetting, source: () => Settings, save: (change: ProfileChange) => Promise<void>) {
  const [state, setState] = createSignal<FieldState>({ phase: "idle" });
  function value() {
    const s = state();
    return s.phase === "idle" ? source()[key] : s.edit.value;
  }
  function input(value: number | undefined, at = Date.now()) {
    const s = state();
    const original = s.phase === "idle" ? source() : s.phase === "editing" ? s.edit.original
      : { ...source(), [key]: s.edit.value };
    setState({ phase: "editing", edit: { original, at: s.phase === "editing" ? s.edit.at : at, value } });
  }
  function commit() {
    const s = state();
    if (s.phase === "saving") return s.done;
    if (s.phase === "idle") return Promise.resolve();
    const { original, at, value } = s.edit;
    if (original[key] === value) {
      setState({ phase: "idle" });
      return Promise.resolve();
    }
    const done = save({ at, original, first: false, patch: { [key]: value } }).finally(() => {
      setState(current => current.phase === "saving" && current.edit === s.edit ? { phase: "idle" } : current);
    });
    setState({ phase: "saving", edit: s.edit, done });
    return done;
  }
  return { input, value, commit };
}
