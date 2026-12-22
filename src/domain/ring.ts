// A ring cut into parts whose gaps have parallel edges: each part's ends sit half a gap either side of the line between
// two parts, at the inner rim as at the outer one, rather than fanning out from the centre.
const at = (c: number, r: number, a: number) => `${(c + r * Math.sin(a)).toFixed(3)} ${(c - r * Math.cos(a)).toFixed(3)}`;
/** Paths for the parts, clockwise from the top, about (c, c). One part alone is the whole ring. */
export function ringParts(parts: number[], c: number, r: number, width: number, gap: number): string[] {
  const all = parts.reduce((t, v) => t + v, 0), out = r + width / 2, inn = r - width / 2;
  if (parts.length === 1) return [`M${at(c, out, 0)}A${out} ${out} 0 1 1 ${at(c, out, Math.PI)}A${out} ${out} 0 1 1 ${at(c, out, 0)}ZM${at(c, inn, 0)}A${inn} ${inn} 0 1 0 ${at(c, inn, Math.PI)}A${inn} ${inn} 0 1 0 ${at(c, inn, 0)}Z`];
  const o = Math.asin(gap / 2 / out), i = Math.asin(gap / 2 / inn);
  let from = 0;
  return parts.map(v => {
    const a = from, b = from += v / all * 2 * Math.PI, big = (x: number) => b - a - 2 * x > Math.PI ? 1 : 0;
    return `M${at(c, out, a + o)}A${out} ${out} 0 ${big(o)} 1 ${at(c, out, b - o)}L${at(c, inn, b - i)}A${inn} ${inn} 0 ${big(i)} 0 ${at(c, inn, a + i)}Z`;
  });
}
