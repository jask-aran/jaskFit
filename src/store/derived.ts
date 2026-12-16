import { createMemo } from "solid-js";
import { createDiary, energyHistory, trend, weighIns } from "../domain/calc";
import { state } from "./store";

// Build once per log revision. Every date on a chart consults the same
// immutable history, and dragging the cursor doesn't refit the estimator.
export const energyOn = createMemo(() => energyHistory(state.events, state.settings));
export const diary = createMemo(() => createDiary(state.events, state.settings, energyOn()));
export const weightTrend = createMemo(() => trend(weighIns(state.events)));
