import { Pause, Play, SkipForward, Timer, Soup, BookOpen, Refrigerator, CalendarDays, TrendingUp, Plus, CookingPot, Apple, Dumbbell } from "lucide-solid";
import { DropMenu } from "./food";
import { PillBar, PillTabs, PillButton } from "./pill";
import { send, open, view, sheets } from "../ctx";
import { Show, createSignal, onCleanup } from "solid-js";
import { current } from "../workout/start";
import { planOf, rest, setRest } from "../workout/plan";
import { nextSet } from "../sheets/Workout";
import { activeDuration } from "../domain/workout";
import { exerciseOrder, fmtClock, rowsFor } from "../domain/training";
import { haptic } from "@/components/ui/haptics";
import { updateWorkout } from "../store/store";
import { reportSaveError } from "./kit";

// The dock is a PillBar (ui/pill.tsx): Conduit's frosted page switcher and the plus as a pill button beside it.
// The plus is each page's own menu: on Home it opens the add overlay; elsewhere a short list of that page's actions.
const PAGES = [
  { v: "workouts", label: "Workouts", icon: Dumbbell },
  { v: "day", label: "Day", icon: CalendarDays },
  { v: "trends", label: "Trends", icon: TrendingUp },
  { v: "fridge", label: "Kitchen", icon: Refrigerator },
] as const;
type Page = (typeof PAGES)[number]["v"];

const cook = () => open({ name: "cook" });
// Add food is the fastest way to log one thing: a meal in the band closest to now, with Add food already open on it.
const ADD = [
  { label: "Add food", icon: Apple, run: () => { open({ name: "meal", at: Date.now() }); open({ name: "add", target: "meal" }); } },
  { label: "Add meal", icon: Soup, run: () => open({ name: "meal", at: Date.now() }) },
  { label: "Add cook", icon: CookingPot, run: cook },
  { label: "Add recipe", icon: BookOpen, run: () => open({ name: "recipe" }) },
];
export default function Dock() {
  const page = (): Page | "settings" => { const v = view(); return v === "week" || v === "month" ? "day" : v === "recipes" || v === "foods" ? "fridge" : v; };
  // The dock stays under a pushed screen (it moves with the tab page as the screen slides over), inert while covered.
  return <div class="dk-layer" inert={sheets().length ? true : undefined}>
    <PillBar label="Pages">
      <PillTabs label="Page" value={page()} onChange={(v) => send({ type: "VIEW", view: v })} onReselect={(v) => send({ type: "VIEW", view: v })} options={PAGES.map((p) => ({ value: p.v, label: p.label, icon: <p.icon /> }))} />
      <DropMenu label="Add" up items={() => ADD.map(m => ({ label: m.label, icon: <m.icon />, run: m.run }))}
        trigger={(toggle, isOpen) => <PillButton label="Add" icon={<Plus stroke-width={2.4} />} open={isOpen} button={{ "aria-expanded": isOpen, onClick: toggle }} />} />
      <ActiveBar />
    </PillBar>
  </div>;
}

// The workout in progress, under the nav on every tab: a pill as wide as the dock. It leads with what you're on, in a
// ring that fills as sets are done; a rest takes it over, the ring running down. Tap it to go back to the workout; the
// button at its end pauses, or skips the rest.
function ActiveBar() {
  const [now, setNow] = createSignal(Date.now());
  const t = setInterval(() => setNow(Date.now()), 1000); onCleanup(() => clearInterval(t));
  const resting = () => { const r = rest(), w = current(); return r && w && r.workoutId === w.id && r.until > now() ? r : undefined; };
  const R = 15, round = 2 * Math.PI * R;
  return <Show when={current()}>{(w) => {
    const plan = () => planOf(w().id), next = () => nextSet(w(), plan()), paused = () => w().status === "paused";
    const all = () => exerciseOrder(w(), plan()).reduce((n, k) => n + rowsFor(w(), plan(), k).length, 0), done = () => w().sets.length;
    const part = () => { const r = resting(); return r ? Math.min(1, (r.until - now()) / (r.total * 1000)) : all() ? Math.min(1, done() / all()) : 0; };
    const setOf = () => { const n = next(); return n && (n.set === "W" ? "Warm-up" : `Set ${n.set} of ${n.of}`); };
    const title = () => resting() ? `Rest ${fmtClock(resting()!.until - now())}` : next()?.move ?? (all() ? "All sets done" : w().name);
    const under = () => resting() ? next() ? `${next()!.move} · ${setOf()!.toLowerCase()}` : "Last set done" : [paused() ? "Paused" : setOf() ?? (all() ? w().name : "No exercises yet"), fmtClock(activeDuration(w(), now()))].join(" · ");
    const act = () => { haptic("press"); if (resting()) return setRest(undefined); updateWorkout(w().id, { type: paused() ? "resume" : "pause", at: Date.now() }).catch(reportSaveError); };
    return <div class="wo-bar ui-frost" data-paused={paused() ? "" : undefined} data-rest={resting() ? "" : undefined}>
      <button class="wo-bar-go" onClick={() => open({ name: "workout", workoutId: w().id })} aria-label={`Back to ${w().name}`}>
        <span class="wo-bar-ring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx={18} cy={18} r={R} /><circle cx={18} cy={18} r={R} data-part="" stroke-dasharray={`${round}`} stroke-dashoffset={round * (1 - part())} /></svg>
          <Show when={resting()} fallback={<span class="mono">{done()}</span>}><Timer /></Show></span>
        <span class="wo-bar-n"><b>{title()}</b><small>{under()}</small></span></button>
      <button class="wo-bar-act" onClick={act} aria-label={resting() ? "Skip rest" : paused() ? "Resume workout" : "Pause workout"}>
        <Show when={resting()} fallback={paused() ? <Play fill="currentColor" stroke-width={0} /> : <Pause fill="currentColor" stroke-width={0} />}><SkipForward fill="currentColor" /></Show></button>
    </div>; }}</Show>;
}
