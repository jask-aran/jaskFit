import { atHour, dateKey, isDateKey } from "../domain/calendar";
import { readEvent, readGoal, readSettings } from "../domain/codec";
import { uid } from "../domain/id";
import { sameJson } from "../domain/parse";
import { reviseProfile } from "../domain/profile";
import type { GoalPeriod, Settings, WeighIn } from "../domain/types";
import { goalSource, type GoalSource } from "../machines/goal";
import { transact } from "./session";

// Compare the unedited snapshot with the latest reading at commit time.
// A draft from a second tab must not silently replace a newer measurement.
export async function saveWeighIn(value: WeighIn, original?: WeighIn) {
  const next = readEvent(value);
  if (next.kind !== "weigh") throw new Error("Expected a weigh-in");
  const day = dateKey(next.at);
  await transact(current => {
    const saved = current.events.filter(e => e.kind === "weigh" && dateKey(e.at) === day).at(-1);
    if (!sameJson(saved, original)) {
      throw new Error("This weigh-in has changed. Reopen it before saving.");
    }
    if (saved && next.id !== saved.id) throw new Error("Weigh-in id changed");
    return { changes: { events: [next] }, result: undefined };
  });
}

export async function saveGoal(input: { goal: GoalPeriod; reading?: WeighIn; original: GoalSource }) {
  const goal = readGoal(input.goal);
  const reading = input.reading && readEvent(input.reading);
  if (reading && (reading.kind !== "weigh" || dateKey(reading.at) !== goal.from)) {
    throw new Error("Invalid goal measurement");
  }
  const { original } = input;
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

export function saveSettings(patch: Partial<Omit<Settings, "profileHistory">>, at = Date.now()) {
  const day = dateKey(at);
  return transact(current => {
    const next = readSettings(patch, current.settings);
    const hasPast = current.events.some(e => dateKey(e.at) < day);
    const settings = reviseProfile(current.settings, next, day, hasPast);
    return { changes: { settings }, result: undefined };
  });
}
// Save the first actual measurement and onboarding state together locally.
// A retry after a partial hosted write must not create a second observation.
export function completeOnboarding(kg?: number, at = Date.now()) {
  return transact(current => {
    const observed = current.events.some(e => e.kind === "weigh" && dateKey(e.at) <= dateKey(at));
    const events = kg === undefined || observed ? undefined
      : [readEvent({ kind: "weigh", id: uid(), at, kg, photos: [] })];
    return { changes: { settings: { ...current.settings, onboarded: true }, events }, result: undefined };
  });
}
export function setIntakeStatus(day: string, status: "complete" | "partial" | "auto") {
  return transact(current => {
    if (!isDateKey(day)) throw new Error("Invalid intake date");
    const existing = current.events.find(e => e.kind === "intakeStatus" && dateKey(e.at) === day);
    const id = existing?.id ?? "intake-" + day;
    const changes = status === "auto" ? { deleteEvents: existing ? [existing.id] : [] }
      : { events: [readEvent({ kind: "intakeStatus", id, at: atHour(day, 12), status })] };
    return { changes, result: undefined };
  });
}
