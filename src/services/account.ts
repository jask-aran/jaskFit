import { createSignal } from "solid-js";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { b64, unb64, type Asking } from "./accountCrypto.js";
import { isDev } from "./build";
import { crypt, syncOnce, type Ask, type Files } from "./sync";
import { dropMeta } from "./syncStore";
import { retrying } from "./catalog";

/* The jaskFit account (~/jask-accounts), which nobody has to have. It keeps the log on every phone someone signs in on,
   and carries jaskFit Pro with it. Signing in is Google or a code by email. The key that opens the data is made on the first
   phone and never sent: another phone gets it from that one, or from the recovery code. */
// Where the account server is. None yet for the Play copy: with no address there's nothing about accounts in the app.
const LIVE = "https://jaskfit-account.jask-aran.com", TEST = "https://jaskfit-account-test.jask-aran.com";
declare global { var jfAccount: string | undefined }
export const server = () => globalThis.jfAccount ?? (isDev() ? TEST : LIVE);

type Kept = { email: string; token: string; deviceId: string; vault: string | null; key: string | null; asking: Asking | null };
export type Device = { id: string; name: string; lastSeen: number };
export type Waiting = { deviceId: string; name: string; pub: string; digits: string };
const KEY = "jf.account";
const read = (): Kept | null => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); return v && typeof v.token === "string" ? v : null; } catch { return null; } };
const [me, setMe] = createSignal<Kept | null>(null), [devices, setDevices] = createSignal<Device[]>([]), [waiting, setWaiting] = createSignal<Waiting[]>([]);
const [pro, setPro] = createSignal<{ until: number } | null>(null), [digits, setDigits] = createSignal<string | null>(null), [code, setCode] = createSignal<string | null>(null), [synced, setSynced] = createSignal<number | null>(null), [google, setGoogle] = createSignal<string | null>(null);
export { devices, digits, google, pro, synced, waiting };
/** A new recovery code, until it's been saved. */
export { code as recoveryCode };
export const email = () => me()?.email ?? null, deviceId = () => me()?.deviceId ?? null;
/** out; new: signed in and the first here, so the key is about to be made; locked: signed in, without the key; in. */
export const accountIs = (): "out" | "new" | "locked" | "in" => { const m = me(); return !m ? "out" : m.key ? "in" : m.vault ? "locked" : "new"; };
function keep(m: Kept | null) { setMe(m); try { if (m) localStorage.setItem(KEY, JSON.stringify(m)); else localStorage.removeItem(KEY); } catch { /* it lasts as long as the app is open */ } }

export class Refused extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
async function http(method: string, path: string, body?: BodyInit, type?: string, token = me()?.token) {
  const r = await fetch(server() + path, { method, body, headers: { ...(type ? { "content-type": type } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(path.startsWith("/v1/blobs") ? 120000 : 20000) }).catch(() => { throw new Error("The account server can't be reached"); });
  if (r.ok) return r;
  const said = await r.json().catch(() => ({})) as { error?: string; message?: string };
  // Signed out from another phone, or the account is gone. The log here stays.
  if (r.status === 401 && said.error === "signed_out" && token && token === me()?.token) await forget();
  throw new Refused(r.status, said.message ?? `The account server said ${r.status}`);
}
const ask: Ask = async <T,>(method: string, path: string, body?: unknown) => await (await http(method, path, body === undefined ? undefined : JSON.stringify(body), body === undefined ? undefined : "application/json")).json() as T;
const files: Files = {
  put: async (name, bytes) => { await http("PUT", "/v1/blobs/" + name, new Blob([bytes])); },
  get: async name => { try { return new Uint8Array(await (await http("GET", "/v1/blobs/" + name)).arrayBuffer()); } catch (e) { if (e instanceof Refused && e.status === 404) return null; throw e; } },
};
async function forget() { live?.close(); live = undefined; keep(null); setDevices([]); setWaiting([]); setPro(null); setCode(null); setDigits(null); setSynced(null); await dropMeta(); }

// ---- Signing in
const device = () => ({ name: phoneName(), kind: Capacitor.isNativePlatform() ? "phone" : "web" });
function phoneName() { const model = /Android [\d.]+; ([^;)]+?)(?: Build|\))/.exec(globalThis.navigator?.userAgent ?? "")?.[1]; return `${model && model !== "K" ? model : Capacitor.isNativePlatform() ? "Android phone" : "Browser"}${isDev() ? " (dev)" : ""}`; }
type Session = { token: string; deviceId: string; user: { email: string } };
async function enter(s: Session) { keep({ email: s.user.email, token: s.token, deviceId: s.deviceId, vault: null, key: null, asking: null }); await dropMeta(); await refresh(); connect(); void sync(); }
export const askCode = async (to: string) => { await ask("POST", "/v1/auth/code-request", { email: to }); };
export const useCode = async (to: string, six: string) => enter(await ask<Session>("POST", "/v1/auth/code", { email: to, code: six, device: device() }));
const Google = { plugin: registerPlugin<{ idToken(o: { client: string }): Promise<{ token: string | null }> }>("JaskFitGoogle") };
export const canGoogle = () => !!google() && Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("JaskFitGoogle");
/** False when the person closed Google's sheet. */
export async function useGoogle() { const { token } = await Google.plugin.idToken({ client: google()! }); if (!token) return false; await enter(await ask<Session>("POST", "/v1/auth/google", { idToken: token, device: device() })); return true; }

// ---- The key
/** What the server keeps: the key, locked with the recovery code, and a mark that says which key it is without giving it. */
const markOf = (key: Uint8Array) => crypt.fileName(key, "which key");
const vaultOf = async (key: Uint8Array, c: string) => `|${await crypt.wrapRecovery(key, c)}|${await markOf(key)}`;
async function makeKey() {
  const key = crypto.getRandomValues(new Uint8Array(32)), c = crypt.newRecoveryCode(), vault = await vaultOf(key, c), r = await ask<{ stored: boolean; vault: string }>("PUT", "/v1/vault", { wrapped: vault });
  // Another phone got there first: it has the key.
  if (!r.stored) return keep({ ...me()!, vault: r.vault, key: null });
  keep({ ...me()!, vault, key: b64(key) }); setCode(c);
}
export const savedCode = () => { setCode(null); void sync(); };
/** A new recovery code in place of the old one, which stops working. */
export async function newCode() { const m = me(); if (!m?.key) return; const c = crypt.newRecoveryCode(), vault = await vaultOf(unb64(m.key), c); await ask("PUT", "/v1/vault", { wrapped: vault, replace: true }); keep({ ...me()!, vault }); setCode(c); }
export async function openWithCode(typed: string) { const m = me(); if (!m?.vault) return false; const key = await crypt.unwrapRecovery(m.vault.split("|")[1], typed); if (!key) return false; await opened(key); return true; }
async function opened(key: Uint8Array) { const m = me()!; keep({ ...m, key: b64(key), asking: null }); setDigits(null); await ask("DELETE", "/v1/keys/" + m.deviceId).catch(() => {}); void sync(); }
/** Asks the phones that are in to let this one in. Both show the same digits. */
export async function askToBeLetIn() { const m = me(); if (!m) return; const asking = m.asking ?? await crypt.askingKeys(); keep({ ...m, asking }); await ask("POST", "/v1/keys/request", { pub: asking.pub }); setDigits(await crypt.digitsOf(asking.pub)); }
export async function letIn(id: string) { const w = waiting().find(x => x.deviceId === id), m = me(); if (!w || !m?.key) return; await ask("POST", "/v1/keys/" + id, { pub: w.pub, sealed: await crypt.sealKeyTo(w.pub, unb64(m.key)) }); await refresh(); }
/** Not known, or not wanted: it's signed out as well as refused. */
export async function turnAway(id: string) { await ask("DELETE", "/v1/devices/" + id); await refresh(); }
/** Without the code or another phone nobody can open what's there. It's emptied, and this phone's log starts it again. */
export async function startAgain() { starting = true; try { await ask("DELETE", "/v1/data"); await dropMeta(); keep({ ...me()!, vault: null, key: null, asking: null }); setDigits(null); await makeKey(); } finally { setTimeout(() => { starting = false; }, 3000); } }

// ---- Keeping up
type Me = { deviceId: string; vault: string | null; devices: Device[]; pro?: { until: number } | null };
export async function refresh() {
  const got = await ask<Me>("GET", "/v1/me"), m = me(); if (!m) return;
  setDevices(got.devices.map(({ id, name, lastSeen }) => ({ id, name, lastSeen }))); setPro(got.pro ?? null);
  // The data may have been started again on another phone: then this key opens nothing now.
  if (got.vault !== m.vault) { const same = !!m.key && !!got.vault && got.vault.split("|")[2] === await markOf(unb64(m.key)); if (m.key && !same) await dropMeta(); keep({ ...m, vault: got.vault, key: same ? m.key : null }); }
  if (!got.vault) await makeKey();
  if (me()!.key) { const { requests } = await ask<{ requests: Omit<Waiting, "digits">[] }>("GET", "/v1/keys/requests"); setWaiting(await Promise.all(requests.map(async r => ({ deviceId: r.deviceId, name: r.name, pub: r.pub, digits: await crypt.digitsOf(r.pub) })))); }
  else if (me()!.asking) { const { sealed } = await ask<{ sealed: string | null }>("GET", "/v1/keys/mine"), key = sealed && await crypt.openKeyFrom(sealed, me()!.asking!); if (key) await opened(key); else setDigits(await crypt.digitsOf(me()!.asking!.pub)); }
}
const round = retrying(async () => {
  const m = me(); if (!m?.key || code()) return;
  try { await syncOnce(unb64(m.key), ask, files); setSynced(Date.now()); } catch (e) { if (e instanceof Refused && e.status === 401) return; throw e; }
}, () => !!me()?.key);
export const sync = () => server() ? round() : Promise.resolve();
/** The other side emptied the data: this phone's key is no good, and what it holds stays only here until it's let in again. */
let starting = false;
async function cleared() { const m = me(); if (!m || starting) return; await dropMeta(); keep({ ...m, vault: null, key: null, asking: null }); await new Promise(r => setTimeout(r, 1500)); await refresh(); }
/** Counts what was bought on this phone for the account. */
export async function linkPurchase(token: string) { const store = token.startsWith("dev:") ? "dev" : "play", r = await ask<{ pro: { until: number } | null }>("POST", "/v1/purchases", { store, package: isDev() ? "app.jaskfit" : "com.jaskfit.app", token }); setPro(r.pro); }

let live: WebSocket | undefined;
function connect() {
  const m = me(); if (!m || !globalThis.WebSocket || globalThis.document?.hidden || live && live.readyState <= 1) return;
  const ws = live = new WebSocket(server().replace(/^http/, "ws") + "/v1/live", ["jaskfit", m.token]);
  ws.onmessage = e => { let t: string | undefined; try { t = JSON.parse(String(e.data)).t; } catch { return; } if (t === "records" || t === "hello") void sync(); if (t === "keys" || t === "me") void refresh().catch(() => {}); if (t === "cleared") void cleared().catch(() => {}); };
  ws.onclose = () => { if (live === ws) { live = undefined; setTimeout(connect, 15000); } };
}

export const signOut = async () => { await ask("POST", "/v1/auth/signout", {}).catch(() => {}); await forget(); };
export const removeDevice = async (id: string) => { await ask("DELETE", "/v1/devices/" + id); await refresh(); };
export const deleteAccount = async () => { await ask("DELETE", "/v1/account"); await forget(); };
export const findMethods = async () => { setGoogle((await ask<{ google: string | null }>("GET", "/v1/auth/methods")).google); };

/** Call once the log has loaded. */
export function startAccount() {
  if (!server()) return;
  keep(read()); const again = () => { if (me() && !globalThis.document?.hidden) { void refresh().then(() => sync()).catch(() => { /* offline: what's kept stands */ }); connect(); } };
  again(); globalThis.document?.addEventListener("visibilitychange", () => { if (document.hidden) live?.close(); else again(); });
  // Reception is back. The old connection may not know yet that it's dead.
  globalThis.window?.addEventListener?.("online", () => { const old = live; live = undefined; old?.close(); again(); });
}
