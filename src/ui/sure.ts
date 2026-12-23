import { confirmDialog } from "@/components/ui/decision-dialog";

let asking = false;
/** Asks before something whole goes: a meal, a workout, a recipe, food in the bin. One question at a time. */
export async function sure(question: string, yes: string) {
  if (asking) return false;
  asking = true;
  try { return await confirmDialog(question, { confirmLabel: yes, destructive: true }); } finally { asking = false; }
}
