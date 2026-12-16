// Web Crypto's UUID API is available in secure contexts. A LAN preview may
// only have getRandomValues, which gives us the same size random identifier.
export function uid() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, x => x.toString(16).padStart(2, "0")).join("");
}
