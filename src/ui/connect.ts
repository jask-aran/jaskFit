import { confirmDialog } from "@/components/ui/decision-dialog";
import { haptic } from "@/components/ui/haptics";
import { connectUi } from "../port";
import { showMark } from "./mark";
import { say } from "./Notice";

/** This UI's answer to the app's logic: a notice, Conduit's question card and the phone's haptics. */
export const connect = () => connectUi({
  say,
  ask: (question, yes) => confirmDialog(question, { confirmLabel: yes, destructive: true }),
  // What's saved whole is also drawn (mark.ts); a finished workout lands a thud after the rise.
  feel: (kind) => {
    if (kind !== "saved" && kind !== "finish") return haptic(kind);
    haptic("confirm"); showMark();
    if (kind === "finish") setTimeout(() => haptic("hold"), 200);
  },
});
