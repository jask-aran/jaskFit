import { addDays, isDateKey } from "./calendar";
import { list, numberIn, record } from "./parse";
import type { Profile, Settings } from "./types";

export function readProfile(value: unknown): Profile {
  const v = record(value, "profile");
  if (v.sex !== "m" && v.sex !== "f") throw new Error("Invalid sex");
  const activity = v.activity;
  if (activity !== 1.2 && activity !== 1.375 && activity !== 1.55 && activity !== 1.725 && activity !== 1.9) {
    throw new Error("Invalid activity multiplier");
  }
  return {
    sex: v.sex, activity, age: numberIn(v.age, "age", 1, 150), heightCm: numberIn(v.heightCm, "height", 1, 300),
    bodyFat: v.bodyFat === undefined ? undefined : numberIn(v.bodyFat, "body fat", 0, 100),
  };
}

export function readProfileHistory(raw: unknown): Settings["profileHistory"] {
  if (raw === undefined) return;
  let prior = "";
  const history = list(raw, "profile history").map(row => {
    const { before, profile } = record(row, "previous profile");
    if (!isDateKey(before) || before <= prior) throw new Error("Invalid profile history date");
    prior = before;
    return { before, profile: readProfile(profile) };
  });
  return history.length ? history : undefined;
}

export function profileOn(settings: Settings, date: string): Profile {
  const history = settings.profileHistory;
  if (!history?.length) return settings;
  let lo = 0, hi = history.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (date < history[mid].before) hi = mid; else lo = mid + 1;
  }
  return history[lo]?.profile ?? settings;
}

const equal = (a: Profile, b: Profile) => a.activity === b.activity && a.sex === b.sex && a.age === b.age &&
  a.heightCm === b.heightCm && a.bodyFat === b.bodyFat;

export function sameProfiles(a: Settings, b: Settings) {
  if (!equal(a, b)) return false;
  const left = a.profileHistory ?? [], right = b.profileHistory ?? [];
  return left.length === right.length &&
    left.every((v, i) => v.before === right[i].before && equal(v.profile, right[i].profile));
}

// Only changes to formula inputs affect earlier estimates. Consecutive
// keystrokes on one day coalesce, including a return to yesterday's values.
export function reviseProfile(current: Settings, next: Settings, day: string, hasPast: boolean): Settings {
  if (!hasPast || equal(current, next)) return next;
  if (!isDateKey(day)) throw new Error("Invalid profile date");
  const previous = profileOn(current, addDays(day, -1));
  const history = current.profileHistory?.filter(item => item.before < day) ?? [];
  if (!equal(previous, next)) history.push({ before: day, profile: readProfile(previous) });
  const { profileHistory: _, ...settings } = next;
  return history.length ? { ...settings, profileHistory: history } : settings;
}
