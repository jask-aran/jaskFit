import { goalSpans } from "../goals";
import { open, today } from "../nav";
import { type Span } from "../../domain/periods";
import { createSignal } from "solid-js";
import { haptic } from "../../port";
import { createSheetSubmission } from "../submit";
import { activeGoal } from "../log";

export function pastGoalsModel() {
  const from = () => goalSpans()[0]?.g.from ?? today(), pick = (s: Span) => open({ name: "goalReview", goalId: s.g.id });
  return { from, pick };
}

export function goalReviewPageModel(p: { goalId: string }) {
  const [id, setId] = createSignal(p.goalId), at = () => goalSpans().findIndex(s => s.g.id === id()), s = () => goalSpans()[at()];
  const step = (by: number) => { haptic("select"); setId(goalSpans()[at() + by].g.id); };
  return { at, s, step };
}

export function endGoalModel() {
  const { busy, submit } = createSheetSubmission(), g = activeGoal(today()), s = goalSpans().find(q => q.g.id === g?.id);
  return { busy, submit, g, s };
}
