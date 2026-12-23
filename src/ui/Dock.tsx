import { dismissUpdate, updateNotice } from "../app/device";
import { nextSet } from "../app/nextSet";
import { haptic } from "../port";
import { reducedMotion } from "@/components/ui/motion";
import { ArrowDownToLine, Check, TriangleAlert, Pause, Play, SkipForward, Timer, Refrigerator, CalendarDays, TrendingUp, Plus, Dumbbell } from "lucide-solid";
import { DropMenu } from "./food";
import { PillBar, PillTabs, PillButton } from "./pill";
import { plusItems } from "./plus";
import { send, open, view, sheets } from "../app/nav";
import { Show, createSignal, onCleanup } from "solid-js";
import { current, pauseOrResume } from "../app/start";
import { planOf, rest, setRest } from "../app/plan";
import { activeDuration } from "../domain/workout";
import { exerciseOrder, fmtClock, rowsFor } from "../domain/training";

// The dock is a PillBar (ui/pill.tsx): Conduit's frosted page switcher and the plus as a pill button beside it.
// The plus is each page's own menu (ui/plus.tsx).
const PAGES = [
  { v: "workouts", label: "Workouts", icon: Dumbbell },
  { v: "day", label: "Day", icon: CalendarDays },
  { v: "trends", label: "Trends", icon: TrendingUp },
  { v: "fridge", label: "Kitchen", icon: Refrigerator },
] as const;
type Page = (typeof PAGES)[number]["v"];

// Tapping the page you're on takes it back to its top.
const toTop = () => { for (const e of document.querySelectorAll(".tab-slot:not([data-off]) :is(.page, .dayscroll, .full-pane)")) if (e.scrollTop > 0) e.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" }); };

export default function Dock() {
  const page = (): Page | "settings" => { const v = view(); return v === "week" || v === "month" ? "day" : v === "recipes" ? "fridge" : v; };
  // The dock stays under a pushed screen (it moves with the tab page as the screen slides over), inert while covered.
  return <div class="dk-layer" inert={sheets().length ? true : undefined}>
    <PillBar label="Pages" roomy={!!updateNotice()}>
      <PillTabs label="Page" value={page()} onChange={(v) => send({ type: "VIEW", view: v })} onReselect={(v) => { if (view() === v) toTop(); else send({ type: "VIEW", view: v }); }} options={PAGES.map((p) => ({ value: p.v, label: p.label, icon: <p.icon /> }))} />
      <DropMenu label="Add" up items={plusItems}
        trigger={(toggle, isOpen) => <PillButton label="Add" icon={<Plus stroke-width={2.4} />} open={isOpen} button={{ "aria-expanded": isOpen, onClick: toggle }} />} />
      <UpdateBubble />
      <ActiveBar />
    </PillBar>
  </div>;
}

// An update waits here, not in a message over the page: a bubble beside the plus, which the bar moves over to fit. A tap
// says what's new and offers the restart, so a stray one does nothing. One that's just been installed shows for a moment.
const LOOK = { ready: { icon: ArrowDownToLine, label: "Update ready" }, done: { icon: Check, label: "Updated" }, failed: { icon: TriangleAlert, label: "Update problem" } } as const;
function UpdateBubble() {
  return <Show when={updateNotice()?.kind} keyed>{(kind) => { const look = LOOK[kind];
    return <span class="up" data-kind={kind}><DropMenu label={look.label} up head={() => <div class="up-new"><b>{updateNotice()?.title}</b><Show when={updateNotice()?.notes}><p>{updateNotice()!.notes}</p></Show></div>}
      items={() => { const n = updateNotice(); return n?.action ? [{ label: n.action.label, run: () => { void n.action!.run(); } }] : [{ label: "OK", run: dismissUpdate }]; }}
      trigger={(toggle, isOpen) => <PillButton label={look.label} icon={<look.icon stroke-width={2.4} />} open={isOpen} button={{ "aria-expanded": isOpen, onClick: toggle }} />} /></span>; }}</Show>;
}

// The workout in progress, under the nav on every tab: a pill as wide as the dock. It leads with what you're on, in a
// ring that fills as sets are done; a rest takes it over, the ring running down. Tap it to go back to the workout; the
// button at its end pauses, or skips the rest.
function ActiveBar() {
  const R = 15, round = 2 * Math.PI * R;
  return <Show when={current()}>{(w) => {
    // The clock only runs while there's a workout to time.
    const [now, setNow] = createSignal(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000); onCleanup(() => clearInterval(t));
    const resting = () => { const r = rest(); return r && r.workoutId === w().id && r.until > now() ? r : undefined; };
    const plan = () => planOf(w().id), next = () => nextSet(w(), plan()), paused = () => w().status === "paused";
    const all = () => exerciseOrder(w(), plan()).reduce((n, k) => n + rowsFor(w(), plan(), k).length, 0), done = () => w().sets.length;
    const part = () => { const r = resting(); return r ? Math.min(1, (r.until - now()) / (r.total * 1000)) : all() ? Math.min(1, done() / all()) : 0; };
    const setOf = () => { const n = next(); return n && (n.set === "W" ? "Warm-up" : `Set ${n.set} of ${n.of}`); };
    const title = () => resting() ? `Rest ${fmtClock(resting()!.until - now())}` : next()?.move ?? (all() ? "All sets done" : w().name);
    const under = () => resting() ? next() ? `${next()!.move} · ${setOf()!.toLowerCase()}` : "Last set done" : [paused() ? "Paused" : setOf() ?? (all() ? w().name : "No exercises yet"), fmtClock(activeDuration(w(), now()))].join(" · ");
    const act = () => { haptic("press"); if (resting()) return setRest(undefined); pauseOrResume(w()); };
    return <div class="wo-bar ui-frost" data-paused={paused() ? "" : undefined} data-rest={resting() ? "" : undefined}>
      <button class="wo-bar-go" onClick={() => open({ name: "workout", workoutId: w().id })} aria-label={`Back to ${w().name}`}>
        <span class="wo-bar-ring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx={18} cy={18} r={R} /><circle cx={18} cy={18} r={R} data-part="" stroke-dasharray={`${round}`} stroke-dashoffset={round * (1 - part())} /></svg>
          <Show when={resting()} fallback={<span class="mono">{done()}</span>}><Timer /></Show></span>
        <span class="wo-bar-n"><b>{title()}</b><small>{under()}</small></span></button>
      <button class="wo-bar-act" onClick={act} aria-label={resting() ? "Skip rest" : paused() ? "Resume workout" : "Pause workout"}>
        <Show when={resting()} fallback={paused() ? <Play fill="currentColor" stroke-width={0} /> : <Pause fill="currentColor" stroke-width={0} />}><SkipForward fill="currentColor" /></Show></button>
    </div>; }}</Show>;
}
