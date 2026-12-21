// The decisions behind a row's swipe, kept free of the DOM so they can be tested: when a drag counts as sideways,
// and where a released row goes. The row in sheets/Workout.tsx feeds it pointer positions and times.
export const SWIPE = {
  lockPx: 12,      // movement before the direction is decided
  maxAngle: 30,    // degrees from horizontal that still count as sideways
  openPx: 84,      // a short swipe snaps open to show Delete
  flick: 0.5,      // px/ms: a fast flick left deletes straight away
  flickMinPx: 24,  // even a flick has to travel this far
  deleteShare: 0.5 // or drag past half the row
} as const;

export type Lock = "sideways" | "scroll" | undefined;
export function lockDirection(dx: number, dy: number): Lock {
  if (Math.hypot(dx, dy) < SWIPE.lockPx) return undefined;
  const angle = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI;
  return angle <= SWIPE.maxAngle ? "sideways" : "scroll";
}

export type Release = "delete" | "open" | "close";
// offset: how far left the row sits (negative), velocity: px/ms at release (negative is leftwards), width of the row.
export function release(offset: number, velocity: number, width: number): Release {
  if (offset <= -width * SWIPE.deleteShare) return "delete";
  if (velocity <= -SWIPE.flick && offset <= -SWIPE.flickMinPx) return "delete";
  if (offset <= -SWIPE.openPx / 2 && velocity < SWIPE.flick) return "open";
  return "close";
}

// Long press to pick up: held this long without moving more than slopPx.
export const HOLD = { ms: 350, slopPx: 8 } as const;
// Which slot a dragged item lands in: how many of the other items' centres sit above the pointer.
export function slotFor(pointerY: number, otherCentres: readonly number[]) {
  return otherCentres.filter(c => c < pointerY).length;
}
