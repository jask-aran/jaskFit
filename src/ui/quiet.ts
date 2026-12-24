/* Quiet (library): work done ahead of time (tabs made before they're visited, the food search's index) waits for the
   phone to be idle and for the finger to be away. It comes in blocks too long to fit inside a frame, so one landing in
   a tap or a scroll is a stutter. */
const AWAY = 600;
let last = -Infinity, down = false;
if (typeof addEventListener === "function") {
  addEventListener("touchstart", () => { down = true; last = performance.now(); }, { capture: true, passive: true });
  for (const type of ["touchend", "touchcancel"]) addEventListener(type, () => { down = false; last = performance.now(); }, { capture: true, passive: true });
  addEventListener("scroll", () => { last = performance.now(); }, { capture: true, passive: true });
}

/** Runs it at the next quiet moment. Returns what calls it off. */
export function whenQuiet(run: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined, id: number | undefined;
  const wait = () => {
    const left = down ? AWAY : last + AWAY - performance.now();
    if (left > 0) timer = setTimeout(wait, left);
    else if (typeof requestIdleCallback === "function") id = requestIdleCallback(() => down || performance.now() - last < AWAY ? wait() : run(), { timeout: 3000 });
    else timer = setTimeout(run, 200);
  };
  wait();
  return () => { clearTimeout(timer); if (id !== undefined) cancelIdleCallback(id); };
}
