// Store times as milliseconds. Index days in local civil time, including the
// 23 and 25 hour days on either side of a daylight saving change.
export function dateKey(value: number | Date) {
  const d = new Date(value);
  return [String(d.getFullYear()).padStart(4, "0"), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}
export function parseKey(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function isDateKey(key: unknown): key is string {
  return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(parseKey(key)) === key;
}
export function addDays(key: string, n: number) {
  const date = parseKey(key);
  date.setDate(date.getDate() + n);
  return dateKey(date);
}
export function dayNumber(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}
export const daysBetween = (a: string, b: string) => dayNumber(b) - dayNumber(a);
export const weekStart = (key: string) => addDays(key, -((parseKey(key).getDay() + 6) % 7));
export function atHour(key: string, hour: number) {
  const d = parseKey(key);
  return d.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0, 0);
}
