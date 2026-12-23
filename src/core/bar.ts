import { reportSaveError } from "../port";
import { dismissUpdate, updateNotice } from "../app/device";
import { plusActions } from "../app/models/plus";
import { current, pauseOrResume } from "../app/start";
import { act, str } from "./contract";
import { photo } from "./food";
import { inProgress, skipRest } from "./training";

/** What's there whatever page you're on: the plus's rows, the workout in progress, and an update waiting. */
export const bar = () => ({
  show: () => { const n = updateNotice(); return { plus: plusActions().map(a => ({ label: a.label, icon: a.icon, detail: a.detail ?? null })), workout: inProgress(current()), update: n ? { kind: n.kind, title: n.title, notes: n.notes ?? null, action: n.action?.label ?? null } : null }; },
  acts: { plus: act({ label: str }, ({ label }) => plusActions().find(a => a.label === label)?.run()), pauseWorkout: act(() => { const w = current(); return w && pauseOrResume(w); }), skipRest: act(() => skipRest()),
    update: act(() => Promise.resolve(updateNotice()?.action?.run()).catch(reportSaveError)), dismissUpdate: act(() => dismissUpdate()), photo },
});
