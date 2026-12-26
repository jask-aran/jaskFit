import { For, createEffect, createSignal, onCleanup, onMount, untrack, type JSX } from "solid-js";
import { arrive } from "./Paced";
import { duration, easing, reducedMotion } from "@/components/ui/motion";
import { beginEdgeSwipe, swipeBlocked, type EdgeSwipe } from "@/components/ui/edge-swipe";

/* The screen stack (library): pushed screens slide in from the right across the whole width, the screen beneath moves
   a little way left and dims (--stack-under, --dim), and leaving runs the same way back. A sideways swipe on the top
   screen pulls it back under the finger and lands it on release (Conduit's edge-swipe rules: lock, flick, commit), so
   there is no separate animation to wait for.

   Positions are declared, not animated by hand: after every change sync() works out where each layer belongs (the top
   screen in place, everything beneath shifted, leaving screens off to the right) and moves each from wherever it is
   now, so a swipe let go halfway, a second push or Back mid-move all carry on without a jump. Moves are Web
   Animations on transform and opacity only, which run on the compositor. */

// One entry per screen for its whole life: closing flips its leaving flag, so a screen is never remounted (a remount
// would rerun its camera, draft resets and other setup while it moves out). create() makes what a screen keeps for its
// lifetime (its editors), given the screen beneath's.
type Shown<S, D> = { s: S; d: D; leaving: () => boolean; leave: () => void; host?: HTMLElement };

const xOf = (el: HTMLElement) => new DOMMatrix(getComputedStyle(el).transform).m41;
const opacityOf = (el: HTMLElement) => Number(getComputedStyle(el).opacity);
type Move = { el: HTMLElement | null | undefined; x: number; opacity?: number; how: { ms: number; ease: string }; done?: () => void };
// Where every layer is now is read first, then all of them are set off: a read after a write makes the browser restyle
// the page once per layer, in the very frame the move starts.
function run(moves: Move[]) {
  const from = moves.map(({ el, opacity }) => el && { x: xOf(el), o: opacity === undefined ? undefined : opacityOf(el), playing: el.getAnimations() });
  moves.forEach(({ el, x, opacity, how, done }, i) => {
    const was = from[i]; if (!el || !was) return done?.();
    const still = Math.abs(was.x - x) < 0.5 && (was.o === undefined || Math.abs(was.o - (opacity ?? 0)) < 0.01);
    was.playing.forEach((a) => a.cancel());
    el.style.transform = x === 0 ? "" : `translateX(${x}px)`;
    if (opacity !== undefined) el.style.opacity = String(opacity);
    if (how.ms <= 0 || still) return done?.();
    const frames: Keyframe[] = [{ transform: `translateX(${was.x}px)` }, { transform: `translateX(${x}px)` }];
    if (opacity !== undefined) { frames[0].opacity = was.o; frames[1].opacity = opacity; }
    const go = el.animate(frames, { duration: how.ms, easing: how.ease }).finished;
    void go.catch(() => {}).then(() => done?.());
  });
}
function place(el: HTMLElement | null | undefined, x: number, opacity?: number) {
  if (!el) return;
  el.getAnimations().forEach((a) => a.cancel());
  el.style.transform = x === 0 ? "" : `translateX(${x}px)`;
  if (opacity !== undefined) el.style.opacity = String(opacity);
}

/* A screen that names something on the tab page (data-folds) goes down into it and comes back out of it, instead of
   sliding: the live workout and its pill. The page travels whole, narrowing to the pill's width as its head reaches the
   pill's place; what's on it goes first, then the page itself, leaving the pill. Moved, scaled and faded only, which the
   compositor does alone, however busy the page is. Landing softly either way, and from wherever it is if it's turned back. */
const FOLD = () => ({ duration: duration("--duration-travel"), easing: easing("--ease-fold") });
const parts = (screen: HTMLElement) => screen.querySelectorAll<HTMLElement>(":scope > .pg-head, :scope > .body, :scope > .foot");
function fold(screen: HTMLElement, base: HTMLElement | undefined, opening: boolean, done?: () => void) {
  const to = screen.dataset.folds && base?.querySelector<HTMLElement>(screen.dataset.folds);
  if (!to || !to.offsetWidth || reducedMotion() || xOf(screen)) return false;
  const how = FOLD(), now = getComputedStyle(screen), was = { transform: now.transform === "none" ? "translateY(0) scale(1)" : now.transform, opacity: now.opacity }, rest = [...parts(screen)].map((el) => getComputedStyle(el).opacity);
  screen.getAnimations().forEach((a) => a.cancel()); parts(screen).forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  // The pill is where it'll be once the tab page is back in place.
  const r = to.getBoundingClientRect(), f = screen.getBoundingClientRect();
  screen.style.transformOrigin = `${r.left - xOf(base!) - f.left + r.width / 2}px 0`; screen.dataset.folding = "";
  const small = `translateY(${r.top - f.top}px) scale(${r.width / f.width})`, full = "translateY(0) scale(1)", fill = opening ? "none" as const : "forwards" as const;
  const move = screen.animate([{ transform: opening ? small : was.transform }, { transform: opening ? full : small }], { ...how, fill });
  // Faded by the clock, not the curve: the move is mostly over by halfway.
  const fade = (el: HTMLElement, frames: Keyframe[]) => el.animate(frames, { duration: how.duration, easing: "linear", fill });
  fade(screen, opening ? [{ opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1 }] : [{ opacity: was.opacity }, { opacity: was.opacity, offset: .4 }, { opacity: 0, offset: .7 }, { opacity: 0 }]);
  // Its head is last to go and first to come, so there's something to follow, and is never read over the pill.
  parts(screen).forEach((el, i) => fade(el, opening ? [{ opacity: 0 }, { opacity: 0, offset: .1 }, { opacity: 1, offset: i ? .5 : .35 }, { opacity: 1 }] : [{ opacity: rest[i] }, { opacity: 0, offset: i ? .3 : .42 }, { opacity: 0 }]));
  void move.finished.then(() => { delete screen.dataset.folding; done?.(); }, () => {});
  return true;
}

export function Stack<S, D = undefined>(p: {
  items: () => S[];
  /** The layer under the first screen: the tab page and dock. */
  base: () => HTMLElement | undefined;
  /** A swipe landed: go back as the top screen's own Back would (a screen with a step inside steps back first). */
  onSwipeBack: (top: HTMLElement) => void;
  create?: (s: S, beneath: D | undefined) => D;
  children: (s: S, d: D) => JSX.Element;
}) {
  const [shown, setShown] = createSignal<Shown<S, D>[]>([]);
  const entry = (s: S, beneath?: Shown<S, D>): Shown<S, D> => {
    const [l, setL] = createSignal(false);
    return { s, d: p.create ? p.create(s, beneath?.d) : (undefined as D), leaving: l, leave: () => setL(true) };
  };
  const live = () => shown().filter((x) => !x.leaving() && x.host);
  const screenOf = (x: Shown<S, D>) => x.host?.querySelector<HTMLElement>(":scope > :not(.stack-scrim)");
  const scrimOf = (x: Shown<S, D>) => x.host?.querySelector<HTMLElement>(":scope > .stack-scrim");
  const under = () => Number(getComputedStyle(document.documentElement).getPropertyValue("--stack-under")) || 0;
  // The tab page stands still under a screen that folds into something on it.
  const beneathFirst = (first: Shown<S, D> | undefined) => first && screenOf(first)?.dataset.folds ? 0 : under();
  const timing = (leaving: boolean) => ({ ms: reducedMotion() ? 0 : duration("--duration-gentle"), ease: easing(leaving ? "--ease-leave" : "--ease-arrive") });

  function sync() {
    const W = document.documentElement.clientWidth, u = under() * W, on = live(), come = timing(false), go = timing(true);
    const drop = (x: Shown<S, D>) => () => setShown((l) => l.filter((y) => y !== x));
    // Only the last screen off the tab page can fold into something on it.
    const folded = new Set(on.length ? [] : shown().filter((x) => x.leaving() && x.host && screenOf(x) && fold(screenOf(x)!, p.base(), false, drop(x))));
    run([{ el: p.base(), x: on.length ? beneathFirst(on[0]) * W : 0, how: on.length ? come : go },
      ...on.flatMap((x, i): Move[] => [{ el: screenOf(x), x: i === on.length - 1 ? 0 : u, how: come }, { el: scrimOf(x), x: 0, opacity: 1, how: come }]),
      ...shown().filter((y) => y.leaving() && y.host).flatMap((x): Move[] => [{ el: scrimOf(x), x: 0, opacity: 0, how: go },
        ...(folded.has(x) ? [] : [{ el: screenOf(x), x: W, how: go, done: drop(x) }])])]);
  }

  createEffect(() => {
    const now = p.items();
    untrack(() => {
      const prev = shown(), stack: Shown<S, D>[] = [];
      for (const s of now) stack.push(prev.find((x) => x.s === s && !x.leaving()) ?? entry(s, stack.at(-1)));
      const gone = prev.filter((x) => !x.leaving() && !now.includes(x.s)); gone.forEach((x) => x.leave());
      setShown([...stack, ...prev.filter((x) => x.leaving())]);
      if (gone.length) queueMicrotask(sync);
    });
  });

  // A new screen starts off to the right with its scrim clear, then sync() brings it in.
  const mounted = (x: Shown<S, D>, host: HTMLElement) => {
    x.host = host;
    queueMicrotask(() => {
      place(screenOf(x), document.documentElement.clientWidth); place(scrimOf(x), 0, 0);
      requestAnimationFrame(() => {
        // Out of the pill it folds into, where there is one.
        const el = screenOf(x);
        const out = el && live().length === 1 && el.dataset.folds && p.base()?.querySelector<HTMLElement>(el.dataset.folds)?.offsetWidth && !reducedMotion();
        if (out) place(el, 0);
        // After sync(), which stops whatever is moving a layer it places.
        sync();
        if (out) fold(el, p.base(), true);
      });
    });
  };

  // Swipe back: on the top screen, sideways from anywhere it can't scroll or type.
  onMount(() => {
    let swipe: EdgeSwipe | null = null, top: Shown<S, D> | undefined, beneath: HTMLElement | null | undefined, rest = 0, dragging = false, id = -1;
    const W = () => document.documentElement.clientWidth;
    const down = (e: PointerEvent) => {
      const on = live(); top = on.at(-1);
      if (!top?.host || !e.isPrimary || e.button > 0 || !top.host.contains(e.target as Node) || swipeBlocked(e.target)) return;
      beneath = on.length > 1 ? screenOf(on[on.length - 2]) : p.base();
      rest = on.length > 1 ? under() : beneathFirst(top);
      swipe = beginEdgeSwipe({ x: e.clientX, y: e.clientY, t: e.timeStamp, width: W(), sidebarOpen: false, workspaceOpen: false, from: 0, travel: W() });
      dragging = false; id = e.pointerId;
    };
    const drag = (e: PointerEvent) => {
      if (!swipe || e.pointerId !== id || !top) return;
      const pt = { x: e.clientX, y: e.clientY, t: e.timeStamp }, state = swipe.move(pt);
      if (state === "abandoned") { swipe = null; return; }
      if (state !== "swiping") return;
      dragging = true;
      const b = swipe.progress(pt);
      place(screenOf(top), b * W()); place(scrimOf(top), 0, 1 - b); place(beneath, rest * W() * (1 - b));
    };
    const up = (e: PointerEvent) => {
      if (!swipe || e.pointerId !== id || !top) return;
      const landed = e.type === "pointerup" && swipe.end({ x: e.clientX, y: e.clientY, t: e.timeStamp });
      const was = dragging, host = top.host!;
      swipe = null; dragging = false;
      if (!was) return;
      if (landed) p.onSwipeBack(host);
      // The finger lifting off a button after a swipe is not a tap on it. The click, if one comes, follows the pointerup
      // straight away; past a quick beat the guard is gone either way. (Installed after going back, whose own click on
      // the Back button must land.)
      const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
      addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", eat, { capture: true }), duration("--duration-quick"));
      queueMicrotask(sync);
    };
    // A screen on its way out can't be tapped. (Said in CSS, pointer-events would restyle everything on it as it starts to move.)
    const gone = (e: Event) => { if (e.isTrusted && e.target instanceof Element && e.target.closest(".sheet-host[data-leaving]")) { e.stopPropagation(); e.preventDefault(); } };
    for (const type of ["pointerdown", "click"]) addEventListener(type, gone, true);
    onCleanup(() => { for (const type of ["pointerdown", "click"]) removeEventListener(type, gone, true); });
    addEventListener("pointerdown", down, { passive: true });
    addEventListener("pointermove", drag, { passive: true });
    addEventListener("pointerup", up, { passive: true });
    addEventListener("pointercancel", up, { passive: true });
    onCleanup(() => { removeEventListener("pointerdown", down); removeEventListener("pointermove", drag); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); });
  });

  // In a box of their own: a page put on or taken off has the browser recheck everything beside it, and beside it
  // would be the whole app.
  return <div class="stack"><For each={shown()}>{(x) =>
    <div class="sheet-host" data-leaving={x.leaving() ? "" : undefined} ref={(el) => mounted(x, el)}>
      <div class="stack-scrim" />
      {arrive(() => p.children(x.s, x.d))}
    </div>}</For></div>;
}
