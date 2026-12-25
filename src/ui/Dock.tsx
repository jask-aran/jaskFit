import { bar } from "../core/bar";
import { screen } from "./screen";
import { haptic } from "../port";
import { reducedMotion } from "@/components/ui/motion";
import { ArrowDownToLine, TriangleAlert, Pause, Play, SkipForward, Timer, Refrigerator, CalendarDays, TrendingUp, Plus, Dumbbell } from "lucide-solid";
import { DropMenu } from "./food";
import { PillBar, PillTabs, PillButton } from "./pill";
import { plusItems } from "./plus";
import { send, open, view, sheets } from "../app/nav";
import { Show, createSignal, onCleanup } from "solid-js";
import { clearMark, mark } from "./mark";
import { fmtClock } from "../domain/training";

// The dock is a PillBar (ui/pill.tsx): Conduit's frosted page switcher and the plus as a pill button beside it.
// The plus is each page's own menu (ui/plus.tsx).
const PAGES = [
  { v: "workouts", label: "Workouts", icon: Dumbbell },
  { v: "day", label: "Day", icon: CalendarDays },
  { v: "fridge", label: "Kitchen", icon: Refrigerator },
  // Last: it's the one that's paid for.
  { v: "trends", label: "Trends", icon: TrendingUp },
] as const;
type Page = (typeof PAGES)[number]["v"];

// Tapping the page you're on takes it back to its top.
const toTop = () => { for (const e of document.querySelectorAll(".tab-slot:not([data-off]) :is(.page, .dayscroll, .full-pane)")) if (e.scrollTop > 0) e.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" }); };

type Bar = ReturnType<typeof openBar>;
const openBar = () => screen(bar());

export default function Dock() {
  const s = openBar();
  const page = (): Page | "settings" => { const v = view(); return v === "week" || v === "month" ? "day" : v === "recipes" ? "fridge" : v; };
  // The dock stays under a pushed screen (it moves with the tab page as the screen slides over), inert while covered.
  return <div class="dk-layer" inert={sheets().length ? true : undefined}>
    <PillBar label="Pages" roomy={!!s.data.update || !!mark()}>
      <PillTabs label="Page" value={page()} onChange={(v) => send({ type: "VIEW", view: v })} onReselect={(v) => { if (view() === v) toTop(); else send({ type: "VIEW", view: v }); }} options={PAGES.map((p) => ({ value: p.v, label: p.label, icon: <p.icon /> }))} />
      <DropMenu label="Add" up items={() => plusItems(s.data.plus, (label) => s.act("plus", { label }))}
        trigger={(toggle, isOpen) => <PillButton label="Add" icon={<Plus stroke-width={2.4} />} open={isOpen} button={{ "aria-expanded": isOpen, onClick: () => { if (!isOpen) s.act("openPlus"); toggle(); } }} />} />
      <UpdateBubble s={s} />
      <Show when={mark()} keyed>{(_shown) => <Done label="Saved" onGone={clearMark} />}</Show>
      <ActiveBar s={s} />
    </PillBar>
  </div>;
}

// An update waits here, not in a message over the page: a bubble beside the plus, which the bar moves over to fit. A tap
// says what's new and offers the restart, so a stray one does nothing.
const LOOK = { ready: { icon: ArrowDownToLine, label: "Update ready" }, failed: { icon: TriangleAlert, label: "Update problem" } } as const;
function UpdateBubble(p: { s: Bar }) {
  const n = () => p.s.data.update;
  return <Show when={n()?.kind} keyed>{(kind) => { if (kind === "done") { haptic("confirm"); return <Done label="Updated" onGone={() => p.s.act("dismissUpdate")} />; }
    const look = LOOK[kind];
    return <span class="up" data-kind={kind}><DropMenu label={look.label} up head={() => <div class="up-new"><b>{n()?.title}</b><Show when={n()?.notes}><p>{n()!.notes}</p></Show></div>}
      items={() => n()?.action ? [{ label: n()!.action!, run: () => p.s.act("update") }] : [{ label: "OK", run: () => p.s.act("dismissUpdate") }]}
      trigger={(toggle, isOpen) => <PillButton label={look.label} icon={<look.icon stroke-width={2.4} />} open={isOpen} button={{ "aria-expanded": isOpen, onClick: toggle }} />} /></span>; }}</Show>;
}

// An update just installed, or something just saved: the ring closes, the tick draws itself, and it goes. There's nothing to tap.
function Done(p: { label: string; onGone: () => void }) {
  // The last of its animations is the leaving; with motion off there are none, so a clock sees it out.
  const t = setTimeout(() => p.onGone(), SHOWN_MS); onCleanup(() => clearTimeout(t));
  return <span class="up" data-kind="done" role="status" aria-label={p.label} onAnimationEnd={(e) => { if (e.animationName === "jf-gone") p.onGone(); }}><span class="up-done ui-frost">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx={12} cy={12} r={10.5} pathLength={1} /><path d="M7 12.5l3.5 3.5 6.5-7.5" pathLength={1} /></svg></span></span>;
}
const SHOWN_MS = 4000;

// The workout in progress, under the nav on every tab: a pill as wide as the dock. It leads with what you're on, in a
// ring that fills as sets are done; a rest takes it over, the ring running down. Tap it to go back to the workout; the
// button at its end pauses, or skips the rest.
function ActiveBar(p: { s: Bar }) {
  const R = 15, round = 2 * Math.PI * R;
  return <Show when={p.s.data.workout}>{(w) => {
    // The clock only runs while there's a workout to time.
    const [now, setNow] = createSignal(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000); onCleanup(() => clearInterval(t));
    const resting = () => { const r = w().rest; return r && r.until > now() ? r : undefined; }, next = () => w().next, paused = () => w().status === "paused", all = () => w().sets.all, done = () => w().sets.done;
    const ran = () => w().since !== null ? Math.max(0, now() - w().since!) : w().activeMs!;
    const part = () => { const r = resting(); return r ? Math.min(1, (r.until - now()) / (r.total * 1000)) : all() ? Math.min(1, done() / all()) : 0; };
    const setOf = () => { const n = next(); return n && (n.set === "W" ? "Warm-up" : `Set ${n.set} of ${n.of}`); };
    const title = () => resting() ? `Rest ${fmtClock(resting()!.until - now())}` : next()?.move ?? (all() ? "All sets done" : w().name);
    const under = () => resting() ? next() ? `${next()!.move} · ${setOf()!.toLowerCase()}` : "Last set done" : [paused() ? "Paused" : setOf() ?? (all() ? w().name : "No exercises yet"), fmtClock(ran())].join(" · ");
    const act = () => { haptic("press"); p.s.act(resting() ? "skipRest" : "pauseWorkout"); };
    return <div class="wo-bar ui-frost" data-paused={paused() ? "" : undefined} data-rest={resting() ? "" : undefined}>
      <button class="wo-bar-go" onClick={() => open({ name: "workout", workoutId: w().id })} aria-label={`Back to ${w().name}`}>
        <span class="wo-bar-ring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx={18} cy={18} r={R} /><circle cx={18} cy={18} r={R} data-part="" stroke-dasharray={`${round}`} stroke-dashoffset={round * (1 - part())} /></svg>
          <Show when={resting()} fallback={<span class="mono">{done()}</span>}><Timer /></Show></span>
        <span class="wo-bar-n"><b>{title()}</b><small>{under()}</small></span></button>
      <button class="wo-bar-act" onClick={act} aria-label={resting() ? "Skip rest" : paused() ? "Resume workout" : "Pause workout"}>
        <Show when={resting()} fallback={paused() ? <Play fill="currentColor" stroke-width={0} /> : <Pause fill="currentColor" stroke-width={0} />}><SkipForward fill="currentColor" /></Show></button>
    </div>; }}</Show>;
}
