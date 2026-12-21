import { atHour, dateKey, isDateKey } from "../domain/calendar";
import { readEvent, readGoal, readSettings } from "../domain/codec";
import { uid } from "../domain/id";
import { sameJson, timestamp } from "../domain/parse";
import { reviseProfile } from "../domain/profile";
import { lastWeighIn } from "../domain/weight";
import { editableSettings, type ProfileChange, type SettingsPatch } from "../machines/profile";
import type { GoalPeriod, WeighIn } from "../domain/types";
import { goalSource, type GoalSource } from "../machines/goal";
import { transact } from "./session";

// Compare the unedited snapshot with the latest reading at commit time.
// A draft from a second tab must not silently replace a newer measurement.
export async function saveWeighIn(value: WeighIn, original?: WeighIn) {
  const next = readEvent(value);
  if (next.kind !== "weigh") throw new Error("Expected a weigh-in");
  const day = dateKey(next.at);
  const expected = original && readEvent(original);
  await transact(current => {
    // One reading per day for each context (morning, day, bed); readings saved before contexts count as morning.
    const ctx = next.context ?? "wake";
    const saved = current.events.filter(e => e.kind === "weigh" && dateKey(e.at) === day && (e.context ?? "wake") === ctx).at(-1);
    if (!sameJson(saved, expected)) {
      throw new Error("This weigh-in has changed. Reopen it before saving.");
    }
    if (saved ? next.id !== saved.id : current.events.some(e => e.id === next.id)) throw new Error("Weigh-in id changed");
    return { changes: { events: [next] }, result: undefined };
  });
}

export async function saveGoal(input: { goal: GoalPeriod; reading?: WeighIn; original: GoalSource }) {
  const goal = readGoal(input.goal);
  const reading = input.reading && readEvent(input.reading);
  if (reading && (reading.kind !== "weigh" || dateKey(reading.at) !== goal.from)) {
    throw new Error("Invalid goal measurement");
  }
  const original = structuredClone(input.original);
  await transact(current => {
    const latest = goalSource(current.events, goal.from);
    if (!sameJson(latest.goal, original.goal) && !sameJson(latest.goal, goal)) {
      throw new Error("This goal has changed. Reopen it before saving.");
    }
    // A single-document host can save the measurement before the goal.
    // Recognise that identical reading on retry, preserving its photos.
    if (!sameJson(latest.weight, original.weight) && !(reading && sameJson(latest.weight, reading))) {
      throw new Error("This weigh-in has changed. Reopen the goal before saving.");
    }
    return { changes: { events: reading ? [reading, goal] : [goal] }, result: undefined };
  });
}

export async function saveSettings(patch: SettingsPatch, at = Date.now()) {
  const day = dateKey(timestamp(at));
  const captured = { ...patch };
  return transact(current => {
    const next = readSettings(captured, current.settings);
    const hasPast = current.events.some(e => dateKey(e.at) < day);
    const settings = reviseProfile(current.settings, next, day, hasPast);
    return { changes: { settings }, result: undefined };
  });
}

// One transaction for a confirmed profile. Compare only the fields being
// changed. A hosted retry can observe its own prior measurement already
// committed, with the original timestamp and photo references intact.
export async function saveProfile(input: ProfileChange) {
  const { at, first, original, patch, measurement } = structuredClone(input);
  const day = dateKey(timestamp(at));
  const reading = measurement && readEvent(measurement.reading);
  if (reading && (reading.kind !== "weigh" || dateKey(reading.at) !== day)) throw new Error("Invalid profile measurement");
  await transact(current => {
    for (const k of editableSettings) {
      if (Object.hasOwn(patch, k) && current.settings[k] !== original[k] && current.settings[k] !== patch[k]) {
        throw new Error("This profile has changed. Reopen it before saving.");
      }
    }
    const next = readSettings({ ...patch, onboarded: first || current.settings.onboarded }, current.settings);
    const settings = reviseProfile(current.settings, next, day, current.events.some(e => dateKey(e.at) < day));
    if (reading) {
      const latest = lastWeighIn(current.events, day);
      if (!sameJson(latest, reading)) {
        if (!sameJson(latest, measurement?.original)) throw new Error("This weigh-in has changed. Reopen the profile before saving.");
        const sameDay = latest && dateKey(latest.at) === day ? latest : undefined;
        if (sameDay ? sameDay.id !== reading.id || sameDay.at !== reading.at || !sameJson(sameDay.photos, reading.photos)
          : current.events.some(e => e.id === reading.id) || reading.photos.length) throw new Error("Invalid profile measurement");
      }
    }
    return { changes: { settings, events: reading ? [reading] : undefined }, result: undefined };
  });
}

export function setIntakeStatus(day: string, status: "complete" | "partial" | "auto") {
  return transact(current => {
    if (!isDateKey(day)) throw new Error("Invalid intake date");
    const existing = current.events.find(e => e.kind === "intakeStatus" && dateKey(e.at) === day);
    const id = existing?.id ?? uid();
    const changes = status === "auto" ? { deleteEvents: existing ? [existing.id] : [] }
      : { events: [readEvent({ kind: "intakeStatus", id, at: atHour(day, 12), status })] };
    return { changes, result: undefined };
  });
}
