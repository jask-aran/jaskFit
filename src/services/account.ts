import { createSignal } from "solid-js";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { b64, unb64, type Asking } from "./accountCrypto.js";
import { isDev } from "./build";
import { crypt, syncOnce, type Ask, type Files } from "./sync";
import { dropMeta } from "./syncStore";
import { retrying } from "./catalog";
import { messageOf } from "./host";

/* The jaskFit account (~/jask-accounts), which nobody has to have. It keeps the log on every phone someone signs in on,
   and carries jaskFit Pro with it. Signing in is Google or a code by email. The key that opens the data is made on the first
   phone and never sent: another phone gets it from that one, or from the recovery code. */
// Where the account server is. None yet for the Play copy: with no address there's nothing about accounts in the app.
const LIVE = "https://jaskfit-account.jask-aran.com", TEST = "https://jaskfit-account-test.jask-aran.com";
declare global { var jfAccount: string | undefined }
export const server = () => globalThis.jfAccount ?? (isDev() ? TEST : LIVE);

type Kept = { email: string; token: string; deviceId: string; vault: string | null; key: string | null; asking: Asking | null; code?: string | null };
export type Device = { id: string; name: string; lastSeen: number };
export type Waiting = { deviceId: string; name: string; pub: string; digits: string };
const KEY = "jf.account";
const parsed = (raw: string | null): Kept | null => { try { const v = JSON.parse(raw ?? "null"); return v && typeof v.token === "string" ? v : null; } catch { return null; } };
const text = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* it lasts as long as the app is open */ } };
/* In the app this is sealed by the phone's Keystore (JaskFitSafePlugin), so a backup of the phone doesn't carry the way into
   the account. localStorage has it in a browser, in an app from before that, and if the Keystore fails. */
const Safe = { plugin: registerPlugin<{ get(): Promise<{ value: string | null }>; set(o: { value?: string }): Promise<void> }>("JaskFitSafe") };
const hasSafe = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("JaskFitSafe");
let storing: Promise<void> = Promise.resolve();
function store(m: Kept | null) {
  const v = m && JSON.stringify(m);
  if (!hasSafe()) return write(KEY, v);
  storing = storing.then(() => Safe.plugin.set(v ? { value: v } : {})).then(() => write(KEY, null), () => write(KEY, v));
}
const [me, setMe] = createSignal<Kept | null>(null), [devices, setDevices] = createSignal<Device[]>([]), [waiting, setWaiting] = createSignal<Waiting[]>([]);
const [pro, setPro] = createSignal<{ until: number } | null>(null), [digits, setDigits] = createSignal<string | null>(null), [google, setGoogle] = createSignal<string | null>(null);
export { devices, digits, google, pro, waiting };
/** A new recovery code, until it's been saved: it's kept, so closing the app doesn't lose the only sight of it. */
export const recoveryCode = () => me()?.code ?? null;

// ---- How sync is going
const SYNCED = "jf.account.synced";
const [synced, showSynced] = createSignal<number | null>(null), [unsynced, setUnsynced] = createSignal(0), [photosMissing, setPhotosMissing] = createSignal(0), [stuck, setStuck] = createSignal<string | null>(null);
/** synced: when everything last went. unsynced: how many changes the last round couldn't settle. photosMissing: photos neither this phone nor
    the account has. stuck: why the last round didn't finish. */
export { photosMissing, stuck, synced, unsynced };
const setSynced = (at: number | null) => { showSynced(at); write(SYNCED, at === null ? null : String(at)); };

// ---- Whose log this is
/* The account this phone's log belongs to, by its email, which the server never changes. It outlasts signing out, so the
   next person to sign in here isn't sent the last one's log. A log no account has had yet goes to the first that syncs it. */
const OWNER = "jf.log.owner", [owner, showOwner] = createSignal<string | null>(null);
const own = (to: string) => { if (owner() !== to) { showOwner(to); write(OWNER, to); } };
/** Whose log is on this phone, when it isn't this account's. Nothing is synced until takeLog. */
export const othersLog = () => { const m = me(), whose = owner(); return m && whose && whose !== m.email ? whose : null; };
/** This phone's log is this account's from now on. */
export const takeLog = () => { const m = me(); if (m) own(m.email); return sync(); };
export const email = () => me()?.email ?? null, deviceId = () => me()?.deviceId ?? null;
/** out; new: signed in and the first here, so the key is about to be made; locked: signed in, without the key; in. */
export const accountIs = (): "out" | "new" | "locked" | "in" => { const m = me(); return !m ? "out" : m.key ? "in" : m.vault ? "locked" : "new"; };
// A sync round belongs to one token and one key, even while a response is in flight.
let session = new AbortController();
function keep(m: Kept | null) {
  if (m?.token !== me()?.token || m?.key !== me()?.key) {
    session.abort();
    session = new AbortController();
  }
  setMe(m);
  store(m);
}

export class Refused extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
async function http(method: string, path: string, body?: BodyInit, type?: string, token = me()?.token, signal?: AbortSignal) {
  signal?.throwIfAborted();
  // An older phone can't join the two signals. It waits for the answer, and requests() drops it.
  const timeout = AbortSignal.timeout(path.startsWith("/v1/blobs") ? 120000 : 20000);
  const r = await fetch(server() + path, { method, body, headers: { ...(type ? { "content-type": type } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: signal ? AbortSignal.any?.([signal, timeout]) ?? timeout : timeout }).catch(() => { throw new Error("The account server can't be reached"); });
  if (r.ok) return r;
  const said = await r.json().catch(() => ({})) as { error?: string; message?: string };
  // Signed out from another phone, or the account is gone. The log here stays.
  if (r.status === 401 && said.error === "signed_out" && token && token === me()?.token) await forget();
  throw new Refused(r.status, said.message ?? `The account server said ${r.status}`);
}
function requests(token?: string, signal?: AbortSignal): Ask {
  return async <T,>(method: string, path: string, body?: unknown) => {
    const r = await http(method, path, body === undefined ? undefined : JSON.stringify(body), body === undefined ? undefined : "application/json", token, signal);
    const data = await r.json() as T;
    signal?.throwIfAborted();
    return data;
  };
}
const ask = requests();
function files(token: string, signal: AbortSignal): Files {
  return {
    put: async (name, bytes) => {
      try { await http("PUT", "/v1/blobs/" + name, new Blob([bytes]), undefined, token, signal); return true; }
      // Too big, or no room for more: the other photos still go.
      catch (e) { if (e instanceof Refused && (e.status === 400 || e.status === 413)) return false; throw e; }
    },
    get: async name => {
      try { return new Uint8Array(await (await http("GET", "/v1/blobs/" + name, undefined, undefined, token, signal)).arrayBuffer()); }
      catch (e) { if (e instanceof Refused && e.status === 404) return null; throw e; }
    },
  };
}
async function forget() { live?.close(); live = undefined; keep(null); setDevices([]); setWaiting([]); setPro(null); setDigits(null); setSynced(null); setUnsynced(0); setPhotosMissing(0); setStuck(null); await dropMeta(); }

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
  const m = me(); if (!m) return;
  const { signal } = session;
  const key = crypto.getRandomValues(new Uint8Array(32)), c = crypt.newRecoveryCode(), vault = await vaultOf(key, c);
  const r = await requests(m.token, signal)<{ stored: boolean; vault: string }>("PUT", "/v1/vault", { wrapped: vault });
  // Another phone got there first: it has the key.
  if (!r.stored) return keep({ ...me()!, vault: r.vault, key: null });
  keep({ ...me()!, vault, key: b64(key), code: c });
}
export const savedCode = () => { const m = me(); if (m) keep({ ...m, code: null }); void sync(); };
/** A new recovery code in place of the old one, which stops working. */
export async function newCode() {
  const m = me(); if (!m?.key) return;
  const { signal } = session, c = crypt.newRecoveryCode(), vault = await vaultOf(unb64(m.key), c);
  const r = await requests(m.token, signal)<{ stored: boolean }>("PUT", "/v1/vault", { wrapped: vault, replace: true });
  // The data was started again on another phone in the meantime: this key opens nothing there now.
  if (!r.stored) { await refresh(); throw new Error("Couldn't make a new code. Try again."); }
  keep({ ...m, vault, code: c });
}
export async function openWithCode(typed: string) {
  const m = me(); if (!m?.vault) return false;
  const { signal } = session, key = await crypt.unwrapRecovery(m.vault.split("|")[1], typed);
  if (!key || signal.aborted) return false;
  await opened(key); return true;
}
async function opened(key: Uint8Array) { const m = me()!; keep({ ...m, key: b64(key), asking: null }); setDigits(null); await ask("DELETE", "/v1/keys/" + m.deviceId).catch(() => {}); void sync(); }
/** Asks the phones that are in to let this one in. Both show the same digits. */
export async function askToBeLetIn() {
  const m = me(); if (!m) return;
  const { signal } = session, asking = m.asking ?? await crypt.askingKeys();
  signal.throwIfAborted();
  keep({ ...m, asking });
  await requests(m.token, signal)("POST", "/v1/keys/request", { pub: asking.pub });
  const value = await crypt.digitsOf(asking.pub);
  // A refresh in the meantime may have found nothing asked yet, and dropped it.
  if (!signal.aborted) { keep({ ...me()!, asking }); setDigits(value); }
}
export async function letIn(id: string) {
  const w = waiting().find(x => x.deviceId === id), m = me(); if (!w || !m?.key) return;
  const { signal } = session, sealed = await crypt.sealKeyTo(w.pub, unb64(m.key));
  await requests(m.token, signal)("POST", "/v1/keys/" + id, { pub: w.pub, sealed }); await refresh();
}
/** Not known, or not wanted: it's signed out as well as refused. */
export async function turnAway(id: string) { await ask("DELETE", "/v1/devices/" + id); await refresh(); }
/** Emails a code that does one thing: "data" starts the account's data again, "account" deletes it. Being signed in isn't
    enough for either, since a lost phone is signed in too. */
export type Confirms = "data" | "account";
export const askConfirm = (what: Confirms) => ask("POST", "/v1/auth/confirm-request", { what });
/** Without the code or another phone nobody can open what's there. It's emptied, and this phone's log starts it again. */
export async function startAgain(confirm: string) {
  const m = me(); if (!m) return;
  starting = true;
  try {
    await requests(m.token, session.signal)("DELETE", "/v1/data", { code: confirm });
    keep({ ...m, vault: null, key: null, asking: null, code: null }); setDigits(null);
    await dropMeta();
    if (me()?.token === m.token) await makeKey();
  } finally { setTimeout(() => { starting = false; }, 3000); }
}

// ---- Keeping up
type Me = { deviceId: string; vault: string | null; devices: Device[]; pro?: { until: number } | null };
export async function refresh() {
  const m = me(); if (!m) return;
  const { signal } = session;
  const got = await requests(m.token, signal)<Me>("GET", "/v1/me");
  setDevices(got.devices.map(({ id, name, lastSeen }) => ({ id, name, lastSeen }))); setPro(got.pro ?? null);
  // The data may have been started again on another phone: then this key opens nothing now.
  if (got.vault !== m.vault) {
    const same = !!m.key && !!got.vault && got.vault.split("|")[2] === await markOf(unb64(m.key));
    signal.throwIfAborted();
    keep({ ...m, vault: got.vault, key: same ? m.key : null, code: same ? m.code : null });
    if (m.key && !same) await dropMeta();
  }
  if (me()?.token !== m.token) return;
  if (!got.vault) await makeKey();
  const current = me(); if (!current || current.token !== m.token) return;
  const active = session.signal, get = requests(current.token, active);
  if (current.key) {
    const { requests: pending } = await get<{ requests: Omit<Waiting, "digits">[] }>("GET", "/v1/keys/requests");
    const list = await Promise.all(pending.map(async r => ({ deviceId: r.deviceId, name: r.name, pub: r.pub, digits: await crypt.digitsOf(r.pub) })));
    if (!active.aborted) setWaiting(list);
  } else if (current.asking) {
    const { sealed, asking } = await get<{ sealed: string | null; asking?: boolean }>("GET", "/v1/keys/mine");
    const key = sealed && await crypt.openKeyFrom(sealed, current.asking);
    if (active.aborted) return;
    if (key) await opened(key);
    // Nobody can see its digits now: a day has gone by, or it was turned away. It can ask again.
    else if (asking === false) { keep({ ...me()!, asking: null }); setDigits(null); }
    else { const value = await crypt.digitsOf(current.asking.pub); if (!active.aborted) setDigits(value); }
  }
}
const round = retrying(async () => {
  const m = me(); if (!m?.key || m.code || othersLog()) return;
  const { signal } = session; own(m.email);
  try {
    const left = await syncOnce(unb64(m.key), requests(m.token, signal), files(m.token, signal), signal);
    if (signal.aborted) return;
    setStuck(null); setUnsynced(left.changes); setPhotosMissing(left.photos); if (!left.changes) setSynced(Date.now());
  } catch (e) {
    if (signal.aborted || e instanceof Refused && e.status === 401) return;
    setStuck(messageOf(e)); throw e;
  }
}, () => !!me()?.key);
export const sync = () => server() ? round() : Promise.resolve();
/** The other side emptied the data: this phone's key is no good, and what it holds stays only here until it's let in again. */
let starting = false;
async function cleared() {
  const m = me(); if (!m || starting) return;
  keep({ ...m, vault: null, key: null, asking: null, code: null });
  await dropMeta();
  await new Promise(r => setTimeout(r, 1500));
  if (me()?.token === m.token) await refresh();
}
/** Counts what was bought on this phone for the account. */
export async function linkPurchase(token: string) {
  const m = me(); if (!m) return;
  const store = token.startsWith("dev:") ? "dev" : "play", r = await requests(m.token)<{ pro: { until: number } | null }>("POST", "/v1/purchases", { store, package: isDev() ? "app.jaskfit" : "com.jaskfit.app", token });
  if (me()?.token === m.token) setPro(r.pro);
}

let live: WebSocket | undefined;
function connect() {
  const m = me(); if (!m || !globalThis.WebSocket || globalThis.document?.hidden || live && live.readyState <= 1) return;
  const ws = live = new WebSocket(server().replace(/^http/, "ws") + "/v1/live", ["jaskfit", m.token]);
  ws.onmessage = e => { let t: string | undefined; try { t = JSON.parse(String(e.data)).t; } catch { return; } if (t === "records" || t === "hello") void sync(); if (t === "keys" || t === "me") void refresh().catch(() => {}); if (t === "cleared") void cleared().catch(() => {}); };
  ws.onclose = () => { if (live === ws) { live = undefined; setTimeout(connect, 15000); } };
}

/* Signing out with no reception still leaves this phone on the account's list, and signed in as far as the server knows, so
   it's told later. */
const LEFT = "jf.account.left", left = (): string[] => { try { const v = JSON.parse(text(LEFT) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
async function tellLeft() {
  for (const token of left()) {
    const told = await http("POST", "/v1/auth/signout", "{}", "application/json", token).then(() => true, e => e instanceof Refused && e.status === 401);
    if (told) { const rest = left().filter(t => t !== token); write(LEFT, rest.length ? JSON.stringify(rest) : null); }
  }
}
export const signOut = async () => { const m = me(); if (m) write(LEFT, JSON.stringify([...left(), m.token])); await forget(); await tellLeft(); };
export const removeDevice = async (id: string) => { await ask("DELETE", "/v1/devices/" + id); await refresh(); };
export const deleteAccount = async (confirm: string) => { await ask("DELETE", "/v1/account", { code: confirm }); await forget(); };
export const findMethods = async () => { setGoogle((await ask<{ google: string | null }>("GET", "/v1/auth/methods")).google); };

/** Where the account is seen to in a browser, and what's kept about anyone who has one. */
export const links = () => ({ web: server() + "/panel/", privacy: "https://jaskfit.jask-aran.com/privacy" });

/** Call once the log has loaded. */
export function startAccount() {
  if (!server()) return;
  // What's in localStorage was put there because the Keystore couldn't take it, or before there was one: it's the newer.
  const here = parsed(text(KEY));
  if (here || !hasSafe()) begin(here); else void Safe.plugin.get().then(r => r.value, () => null).then(v => { if (!me()) begin(parsed(v)); });
}
function begin(m: Kept | null) {
  keep(m); showOwner(text(OWNER)); showSynced(Number(text(SYNCED)) || null);
  // Signed in with the key since before logs had an owner: it's this account's that's been syncing.
  if (m?.key && !owner()) own(m.email);
  const again = () => { void tellLeft(); if (me() && !globalThis.document?.hidden) { void refresh().then(() => sync()).catch(() => { /* offline: what's kept stands */ }); connect(); } };
  again(); globalThis.document?.addEventListener("visibilitychange", () => { if (document.hidden) live?.close(); else again(); });
  // Reception is back. The old connection may not know yet that it's dead.
  globalThis.window?.addEventListener?.("online", () => { const old = live; live = undefined; old?.close(); again(); });
}
