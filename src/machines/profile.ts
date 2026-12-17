import { createSignal } from "solid-js";
import { dateKey } from "../domain/calendar";
import { readSettings } from "../domain/codec";
import { uid } from "../domain/id";
import { positive } from "../domain/parse";
import type { Event, Settings, WeighIn } from "../domain/types";
import { lastWeighIn } from "../domain/weight";

export type SettingsPatch = Partial<Omit<Settings, "profileHistory" | "onboarded">>;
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
    for (const k of Object.keys(fields) as (keyof SettingsPatch)[]) {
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
