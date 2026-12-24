import { confirmDialog } from "@/components/ui/decision-dialog";
import { haptic } from "@/components/ui/haptics";
import { toast } from "@/components/ui/notifications";
import { connectUi } from "../port";
import { showMark } from "./mark";

/** This UI's answer to the app's logic: Conduit's toast, its question card and the phone's haptics. */
export const connect = () => connectUi({
  say: ({ text, action, ms }) => { toast(text, { duration: ms, ...(action ? { action: { label: action.label, onClick: () => { void action.run(); } } } : {}) }); },
  ask: (question, yes) => confirmDialog(question, { confirmLabel: yes, destructive: true }),
  // What's saved whole is also drawn (mark.ts); a finished workout lands a thud after the rise.
  feel: (kind) => {
    if (kind !== "saved" && kind !== "finish") return haptic(kind);
    haptic("confirm"); showMark();
    if (kind === "finish") setTimeout(() => haptic("hold"), 200);
  },
});
