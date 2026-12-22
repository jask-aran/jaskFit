import { ChevronUp, Soup, BookOpen, Refrigerator, CalendarDays, TrendingUp, Plus, CookingPot, Apple, Dumbbell } from "lucide-solid";
import { DropMenu } from "./food";
import { PillBar, PillTabs, PillButton } from "./pill";
import { send, open, view, sheets } from "../ctx";
import { Show, createSignal, onCleanup } from "solid-js";
import { current } from "../workout/start";
import { planOf, rest } from "../workout/plan";
import { nextSet } from "../sheets/Workout";
import { activeDuration } from "../domain/workout";
import { fmtClock } from "../domain/training";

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
    </PillBar>
    <ActiveBar />
  </div>;
}

// The workout in progress, on every tab, under the nav: its name, the clock, and a running rest. Tap to go back to it.
function ActiveBar() {
  const [now, setNow] = createSignal(Date.now());
  const t = setInterval(() => setNow(Date.now()), 1000); onCleanup(() => clearInterval(t));
  const restLeft = () => { const r = rest(), w = current(); return r && w && r.workoutId === w.id ? Math.max(0, r.until - now()) : 0; };
  return <Show when={current()}>{(w) => <button class="wo-bar" data-paused={w().status === "paused" ? "" : undefined} onClick={() => open({ name: "workout", workoutId: w().id })} aria-label={`Back to ${w().name}`}>
    <i class="wo-bar-dot" /><span class="wo-bar-n"><span><b>{w().name}</b><span class="mono">{fmtClock(activeDuration(w(), now()))}</span></span>
      <small>{(n => n ? `${n.move} · set ${n.set}` : w().status === "paused" ? "Paused" : "All sets done")(nextSet(w(), planOf(w().id)))}</small></span>
    <Show when={restLeft() > 0}><span class="wo-bar-rest mono">Rest {fmtClock(restLeft())}</span></Show>
    <ChevronUp />
  </button>}</Show>;
}
