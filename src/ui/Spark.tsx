// A small gold line of an exercise's best per day: just the shape, no axes.
export function Spark(p: { values: number[] }) {
  const W = 72, H = 26;
  const pts = () => { const lo = Math.min(...p.values), hi = Math.max(...p.values); return p.values.map((v, i) => `${(i / (p.values.length - 1)) * W},${hi > lo ? H - 3 - ((v - lo) / (hi - lo)) * (H - 6) : H / 2}`).join(" "); };
  return <svg class="wo-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" preserveAspectRatio="none"><polyline points={pts()} /></svg>;
}
