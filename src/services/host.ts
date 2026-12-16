// The hosted app injects these capabilities. The installed app has none.
declare global {
  interface Window { claude?: { use(name: string): Promise<unknown> } }
}
export function member(target: unknown, name: string): unknown {
  if (typeof target !== "object" || target === null) throw new Error("Missing host capability: " + name);
  return Reflect.get(target, name);
}
export function method(target: unknown, name: string) {
  const fn = member(target, name);
  if (typeof fn !== "function") throw new Error("Missing host method: " + name);
  return (...args: unknown[]): unknown => Reflect.apply(fn, target, args);
}
export const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);
