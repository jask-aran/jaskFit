// accountCrypto.js is jask-accounts' client/crypto.js, copied as it is (tests/account.test.mjs holds them to each other).
export type WireRecord = { id: string; stamp: string; data: string; seq?: number };
export type Asking = { pub: string; priv: JsonWebKey };
export function b64(bytes: ArrayBuffer | Uint8Array): string;
export function unb64(text: string): Uint8Array<ArrayBuffer>;
export function accountCrypto(app: string): {
  newRecoveryCode(): string;
  normaliseRecovery(typed: string): string | null;
  wrapRecovery(key: Uint8Array, code: string): Promise<string>;
  unwrapRecovery(part: string, code: string): Promise<Uint8Array | null>;
  openRecord(key: Uint8Array, w: WireRecord): Promise<{ coll: string; key: string; stamp: string; value: unknown; seq?: number } | null>;
  sealRecord(key: Uint8Array, coll: string, k: string, stamp: string, value: unknown): Promise<WireRecord>;
  stampClock(tag: string): { observe(serverNow: number): void; now(): number; next(after?: string): string };
  askingKeys(): Promise<Asking>;
  sealKeyTo(pub: string, key: Uint8Array): Promise<string>;
  openKeyFrom(sealed: string, mine: Asking): Promise<Uint8Array | null>;
  digitsOf(pub: string): Promise<string>;
  sealFile(key: Uint8Array, name: string, bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>>;
  openFile(key: Uint8Array, name: string, bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer> | null>;
  fileName(key: Uint8Array, name: string): Promise<string>;
};
