import { createMemo } from "solid-js";
import { createDiary, createEnergyEstimator, trend, weighIns } from "../domain/calc";
import { sameProfiles } from "../domain/profile";
import { state } from "./session";

// Unit and onboarding changes don't affect the model. Share one pass over
// the weight trend and one set of fits across all dates and charts.
const profiles = createMemo(() => state.settings, undefined, { equals: sameProfiles });
const estimate = createEnergyEstimator();
export const weightTrend = createMemo(() => trend(weighIns(state.events)));
export const energyOn = createMemo(() => estimate(state.events, profiles(), weightTrend()));
export const diary = createMemo(() => createDiary(state.events, profiles(), energyOn()));
