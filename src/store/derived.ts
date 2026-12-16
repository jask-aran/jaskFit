import { createMemo } from "solid-js";
import { energyHistory, trend, weighIns } from "../domain/calc";
import { state } from "./store";

// Build once per log revision. Every date on a chart consults the same
// immutable history, and dragging the cursor doesn't refit the estimator.
export const energyOn = createMemo(() => energyHistory(state.events, state.settings));
export const weightTrend = createMemo(() => trend(weighIns(state.events)));
