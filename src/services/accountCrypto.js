// Account crypto (WebCrypto), the same for every app, its pages and its phone: the password gives a login key (sent) and
// a wrap key (never sent) that opens the account key; records are sealed with the account key, so the server only ever
// holds what it can't read. Each app's keys are made with its own name, so one password used in two apps gives neither
// server anything about the other. accountCrypto("jasktv") is byte for byte what jaskTV's apps do.

const te = new TextEncoder();
const td = new TextDecoder();
const subtle = globalThis.crypto.subtle;

export const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const b64url = (bytes) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function accountCrypto(app) {
  async function hmac(keyBytes, data) {
    const key = await subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await subtle.sign("HMAC", key, typeof data === "string" ? te.encode(data) : data));
  }

  /** { loginKey: base64 text, wrapKey: bytes } from email and password (300,000 rounds: about a second). */
  async function passwordKeys(email, password) {
    const base = await subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
    const salt = te.encode(`${app}-account:` + email.trim().toLowerCase());
    const master = new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 300000 }, base, 256));
    return { loginKey: b64(await hmac(master, `${app}-login`)), wrapKey: await hmac(master, `${app}-wrap`) };
  }

  async function aesOpen(keyBytes, bytes, aad) {
    if (bytes.length <= 28) throw new Error("truncated");
    const key = await subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
    return new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: te.encode(aad) }, key, bytes.slice(12)));
  }

  async function aesSeal(keyBytes, plain, aad) {
    const key = await subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(aad) }, key, plain));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv); out.set(ct, 12);
    return out;
  }

  /** The account key from the vault ("<jk1 password copy>|<recovery copy>"), or null when the password doesn't open it. */
  async function unwrapVault(vault, wrapKey) {
    const part = (vault || "").split("|")[0];
    if (!part.startsWith("jk1:")) return null;
    try { const k = await aesOpen(wrapKey, unb64(part.slice(4)), `${app}-vault-pw`); return k.length === 32 ? k : null; }
    catch { return null; }
  }

  /** The vault's password copy for [accountKey] (what a new account stores; used by the local test). */
  async function wrapAccountKey(accountKey, wrapKey) { return "jk1:" + b64(await aesSeal(wrapKey, accountKey, `${app}-vault-pw`)); }

  /** Crockford-style alphabet (no I, L, O, U), as the apps' recovery codes. */
  const REC_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

  /** "7K3M-Q9TB-…" (five groups of four), 20 characters = 100 bits. */
  function newRecoveryCode() {
    const b = crypto.getRandomValues(new Uint8Array(20));
    const chars = [...b].map((x) => REC_ALPHABET[x % 32]);
    return [0, 1, 2, 3, 4].map((g) => chars.slice(g * 4, g * 4 + 4).join("")).join("-");
  }

  /** What was typed, as the code's 20 characters (case/spaces/dashes ignored, O→0, I/L→1), or null. */
  function normaliseRecovery(typed) {
    const clean = String(typed).toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
    return clean.length === 20 && [...clean].every((ch) => REC_ALPHABET.includes(ch)) ? clean : null;
  }

  async function pbkdf2Key(text, salt, iterations) {
    const base = await subtle.importKey("raw", te.encode(text), "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, 256));
  }

  /** The vault's recovery copy ("jv1:<iterations>:<salt>:<nonce>:<sealed key>"), as the apps write it. */
  async function wrapRecovery(accountKey, code) {
    const clean = normaliseRecovery(code);
    if (!clean) throw new Error("Not a recovery code");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const key = await pbkdf2Key(clean, salt, 210000);
    const enc = await subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
    const sealed = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: te.encode(`${app}-vault`) }, enc, accountKey));
    return `jv1:210000:${b64(salt)}:${b64(nonce)}:${b64(sealed)}`;
  }

  /** The account key from a vault recovery copy, or null when the code is wrong. */
  async function unwrapRecovery(part, code) {
    try {
      const clean = normaliseRecovery(code);
      if (!clean) return null;
      const f = String(part || "").split(":");
      if (f.length !== 5 || f[0] !== "jv1") return null;
      const iterations = Number(f[1]);
      if (!(iterations >= 100000 && iterations <= 5000000)) return null;
      const key = await pbkdf2Key(clean, unb64(f[2]), iterations);
      const dec = await subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
      const opened = new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv: unb64(f[3]), additionalData: te.encode(`${app}-vault`) }, dec, unb64(f[4])));
      return opened.length === 32 ? opened : null;
    } catch { return null; }
  }

  async function seal(key, kind, id, plain) { return "js1:" + b64(await aesSeal(key, te.encode(plain), `${kind}/${id}`)); }
  async function open(key, kind, id, sealed) {
    if (!sealed.startsWith("js1:")) throw new Error("unsupported item");
    return td.decode(await aesOpen(key, unb64(sealed.slice(4)), `${kind}/${id}`));
  }

  /** A record's id: base64url(HMAC(account key, coll \0 key)[:18]). */
  async function recordId(key, coll, k) { return b64url((await hmac(key, `${coll}\u0000${k}`)).slice(0, 18)); }

  /** Opens a wire record {id, stamp, data}: {coll, key, stamp, value} (value null: removed), or null when it isn't genuine. */
  async function openRecord(key, w) {
    try {
      const s = JSON.parse(await open(key, "r2", w.id, w.data));
      if (s.s !== w.stamp || (await recordId(key, s.c, s.k)) !== w.id) return null;
      return { coll: s.c, key: s.k, stamp: s.s, value: s.v ?? null, seq: w.seq };
    } catch { return null; }
  }

  async function sealRecord(key, coll, k, stamp, value) {
    const id = await recordId(key, coll, k);
    return { id, stamp, data: await seal(key, "r2", id, JSON.stringify({ c: coll, k, s: stamp, v: value ?? null })) };
  }

  /** Stamps like the app's: "<13-digit ms>-<4 hex counter>-<8 char tag>", never going backwards, on the server's clock. */
  function stampClock(tag) {
    let offset = 0, last = 0, n = 0;
    return {
      observe(serverNow) { offset = serverNow - Date.now(); },
      now() { return Date.now() + offset; },
      next(after) {
        let now = Date.now() + offset;
        if (after) now = Math.max(now, Number(after.slice(0, 13)));
        if (now > last) { last = now; n = 0; } else n += 1;
        return `${String(last).padStart(13, "0")}-${n.toString(16).padStart(4, "0")}-${tag}`;
      },
    };
  }
  /** A file (a photo), sealed under its name; and the name it has on the server, which says nothing about it. */
  async function sealFile(key, name, bytes) { return aesSeal(key, bytes, `file/${name}`); }
  async function openFile(key, name, bytes) { try { return await aesOpen(key, bytes, `file/${name}`); } catch { return null; } }
  async function fileName(key, name) { return [...(await hmac(key, `file\u0000${name}`)).slice(0, 20)].map((x) => x.toString(16).padStart(2, "0")).join(""); }

  // ---- Letting a new device in ----
  const P256 = { name: "ECDH", namedCurve: "P-256" };
  /** A new device's own key pair: pub is sent, priv (a JWK) stays on it. */
  async function askingKeys() { const k = await subtle.generateKey(P256, true, ["deriveBits"]); return { pub: b64(await subtle.exportKey("spki", k.publicKey)), priv: await subtle.exportKey("jwk", k.privateKey) }; }
  async function shared(priv, pub, both) {
    const secret = await subtle.importKey("raw", await subtle.deriveBits({ name: "ECDH", public: pub }, priv, 256), "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: te.encode(`${app}-let-in:${both}`) }, secret, 256));
  }
  const spki = (pub) => subtle.importKey("spki", unb64(pub), P256, false, []);
  /** The account key, sealed so only the device that made [pub] can open it. */
  async function sealKeyTo(pub, accountKey) {
    const mine = await subtle.generateKey(P256, true, ["deriveBits"]), from = b64(await subtle.exportKey("spki", mine.publicKey));
    return `jl1:${from}:${b64(await aesSeal(await shared(mine.privateKey, await spki(pub), `${from}|${pub}`), accountKey, `${app}-let-in`))}`;
  }
  async function openKeyFrom(sealed, { pub, priv }) {
    try {
      const [v, from, data] = String(sealed).split(":"); if (v !== "jl1") return null;
      const k = await aesOpen(await shared(await subtle.importKey("jwk", priv, P256, false, ["deriveBits"]), await spki(from), `${from}|${pub}`), unb64(data), `${app}-let-in`); return k.length === 32 ? k : null;
    } catch { return null; }
  }
  /** What both devices show for [pub], to be compared by eye. Slow to make on purpose: a server that wanted to put its own key
      in between would need one with the same twelve digits. */
  async function digitsOf(pub) {
    const n = new DataView((await pbkdf2Key(pub, te.encode(`${app}-digits`), 200000)).buffer).getBigUint64(0) % 1000000000000n;
    return String(n).padStart(12, "0").replace(/(\d{4})(?=\d)/g, "$1 ");
  }
  return { passwordKeys, unwrapVault, wrapAccountKey, newRecoveryCode, normaliseRecovery, wrapRecovery, unwrapRecovery, seal, open, recordId, openRecord, sealRecord, stampClock, sealFile, openFile, fileName, askingKeys, sealKeyTo, openKeyFrom, digitsOf };
}
