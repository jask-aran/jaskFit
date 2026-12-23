import { reportSaveError } from "../port";
import { dismissUpdate, updateNotice } from "../app/device";
import { createMemo, createSignal } from "solid-js";
import { plusActions } from "../app/models/plus";
import { current, pauseOrResume } from "../app/start";
import { act, str } from "./contract";
import { photo } from "./food";
import { inProgress, skipRest } from "./training";

/** What's there whatever page you're on: the plus's rows, the workout in progress, and an update waiting. */
export const bar = () => {
  // The rows go by the time of day, so they're worked out again as the menu opens, and what a row does is what it said.
  const [opened, setOpened] = createSignal(0), rows = createMemo(() => { opened(); return plusActions(); });
  return {
  show: () => { const n = updateNotice(); return { plus: rows().map(a => ({ label: a.label, icon: a.icon, detail: a.detail ?? null })), workout: inProgress(current()), update: n ? { kind: n.kind, title: n.title, notes: n.notes ?? null, action: n.action?.label ?? null } : null }; },
  acts: { openPlus: act(() => setOpened(n => n + 1)), plus: act({ label: str }, ({ label }) => rows().find(a => a.label === label)?.run()), pauseWorkout: act(() => { const w = current(); return w && pauseOrResume(w); }), skipRest: act(() => skipRest()),
    update: act(() => Promise.resolve(updateNotice()?.action?.run()).catch(reportSaveError)), dismissUpdate: act(() => dismissUpdate()), photo },
}; };
