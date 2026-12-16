import { createMemo } from "solid-js";
import { createDiary, createEnergyEstimator, trend, weighIns } from "../domain/calc";
import { state } from "./store";

// Build once per log revision. Every date on a chart consults the same
// immutable history, and dragging the cursor doesn't refit the estimator.
const estimate = createEnergyEstimator();
export const energyOn = createMemo(() => estimate(state.events, state.settings));
export const diary = createMemo(() => createDiary(state.events, state.settings, energyOn()));
export const weightTrend = createMemo(() => trend(weighIns(state.events)));
