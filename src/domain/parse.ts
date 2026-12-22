// JSON boundary readers shared by the store, imports and service adapters.
export function record(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid " + field);
  return Object.fromEntries(Object.entries(value));
}
export function list(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw new Error("Invalid " + field);
  return value;
}
export function text(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error("Invalid " + field);
  return value.trim();
}
export function identifier(value: unknown) {
  const id = text(value, "id");
  if (id === "__proto__" || id === "." || id === ".." || /[\/\0]/.test(id)) throw new Error("Invalid id");
  return id;
}
export function numberIn(value: unknown, field: string, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new Error("Invalid " + field);
  return value;
}
export const positive = (value: unknown, field: string) => numberIn(value, field, Number.MIN_VALUE);
export function timestamp(value: unknown) {
  const ms = numberIn(value, "timestamp", 0, 253402214399999);
  if (!Number.isSafeInteger(ms)) throw new Error("Invalid timestamp");
  return ms;
}
export function uniqueIds<T extends { id: string }>(values: T[], field: string) {
  if (new Set(values.map(v => v.id)).size !== values.length) throw new Error("Duplicate " + field + " id");
  return values;
}

// Object field order is not significant in JSON. The host may reorder
// nested fields and omit optional undefined values when echoing a write.
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameJson(v, b[i]));
  }
  const keys = (v: object) => Object.keys(v).filter(k => Reflect.get(v, k) !== undefined);
  const fields = keys(a);
  return fields.length === keys(b).length &&
    fields.every(k => Object.hasOwn(b, k) && sameJson(Reflect.get(a, k), Reflect.get(b, k)));
}

// A field this version doesn't know was written by a newer one: carry it through, so editing something else in the same
// document (or going back to an older app) never strips it. `keys` are the fields the reader handles, old names included.
export function keepUnknown<T extends object>(known: T, raw: Record<string, unknown>, keys: string): T {
  const names = new Set(keys.split(" ")), extra = Object.entries(raw).filter(([k, v]) => !names.has(k) && v !== undefined && k !== "__proto__");
  return extra.length ? { ...Object.fromEntries(extra), ...known } : known;
}
