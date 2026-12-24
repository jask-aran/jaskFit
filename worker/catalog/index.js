import { addLabel } from "./labels.js";
import { choose, plausible, readFood } from "./foods.js";

// jaskFit catalog Worker. It collects what people add, for everyone's benefit:
//   POST /v1/submissions  { install, app, items: [exercise] }  custom exercises, for review in chat
//   POST /v1/foods        { install, app, items: [food] }      foods people typed in; with a barcode they are shared
//   POST /v1/labels       photos of nutrition labels (labels.js)
// The first two answer 202 with the ids that were kept and the ones that can't be, so a phone never resends either.
// Nothing can be read back: phones get the results as files in the update bucket (exercises.json after review,
// foods.json once a day from the cron below), so a scan never waits on this Worker.
const PARTS = ["chest", "back", "legs", "shoulders", "arms", "core", "cardio", "other"];
const EQUIPS = ["barbell", "dumbbell", "machine", "cable", "body", "kettlebell", "other"];
const TRACKS = ["load", "bodyweight", "assisted", "reps", "time", "distance"];
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" };
const reply = (status, body) => new Response(body ? JSON.stringify(body) : null, { status, headers: { ...CORS, ...(body ? { "content-type": "application/json" } : {}) } });
const text = (v, max) => typeof v === "string" && v.trim() && v.length <= max ? v.trim().replace(/\s+/g, " ") : undefined;
const DAY = 864e5, PER_INSTALL = 200, PER_DAY = 5000, PAGE = 2000;

function readExercise(x) {
  const customId = text(x?.customId, 100), name = text(x?.name, 80);
  if (!customId || !name || !PARTS.includes(x.part) || !EQUIPS.includes(x.equip)) return undefined;
  // Everything past the first four came later and is optional; typed marks a name only ever typed into a workout.
  const extra = { ...(TRACKS.includes(x.tracks) ? { tracks: x.tracks } : {}), ...(x.unilateral === true ? { unilateral: true } : {}),
    ...(Array.isArray(x.muscles) ? { muscles: x.muscles.flatMap(m => text(m, 40) ?? []).slice(0, 8) } : {}),
    ...(text(x.gear, 40) ? { gear: text(x.gear, 40) } : {}), ...(text(x.grip, 40) ? { grip: text(x.grip, 40) } : {}), ...(x.typed === true ? { typed: true } : {}) };
  return { customId, name, part: x.part, equip: x.equip, cardio: x.cardio === true ? 1 : 0, extra: JSON.stringify(extra) };
}

async function addExercises(env, install, app, items, now) {
  const kept = [], refused = [];
  for (const x of items) { const e = readExercise(x); if (e) kept.push(e); else refused.push(String(x?.customId ?? "")); }
  if (kept.length) await env.DB.batch(kept.map(i => env.DB.prepare(
    "INSERT INTO submissions (install, custom_id, name, part, equip, cardio, extra, app, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (install, custom_id) DO NOTHING",
  ).bind(install, i.customId, i.name, i.part, i.equip, i.cardio, i.extra, app, now)));
  return { kept: kept.map(k => k.customId), refused };
}

async function addFoods(env, install, app, items, now) {
  const kept = [], refused = [], codes = new Set();
  const rows = [], own = [];
  for (const x of items) { const f = readFood(x), id = String(x?.id ?? "").slice(0, 100); if (!f || !id) { refused.push(id); continue; } kept.push(id); if (f.barcode) { codes.add(f.barcode); rows.push(f); } else own.push({ id, ...f }); }
  // With no barcode nothing says whose else it could be: the newest of each phone's is kept, and is never published.
  if (own.length) await env.DB.batch(own.map(f => env.DB.prepare(
    `INSERT INTO own_foods (install, food_id, name, brand, base, kcal, p, c, f, units, app, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (install, food_id) DO UPDATE SET
      name = excluded.name, brand = excluded.brand, base = excluded.base, kcal = excluded.kcal, p = excluded.p, c = excluded.c, f = excluded.f, units = excluded.units, app = excluded.app, received_at = excluded.received_at`,
  ).bind(install, f.id, f.name, f.brand ?? null, f.base, f.kcal, f.p, f.c, f.f, JSON.stringify(f.units), app, now)));
  // Every entry is kept for good; a phone's newest for a barcode is its vote.
  if (rows.length) await env.DB.batch(rows.map(f => env.DB.prepare(
    "INSERT INTO food_entries (install, barcode, name, brand, base, kcal, p, c, f, units, plausible, app, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(install, f.barcode, f.name, f.brand ?? null, f.base, f.kcal, f.p, f.c, f.f, JSON.stringify(f.units), plausible(f) ? 1 : 0, app, now)));
  for (const code of codes) await settle(env, code, now);
  return { kept, refused };
}

/** Decides one barcode again from its votes. A product reviewed by hand (locked) stays as it is. */
export async function settle(env, code, now) {
  const shown = await env.DB.prepare("SELECT * FROM products WHERE barcode = ?").bind(code).first();
  if (shown?.locked) return;
  const { results } = await env.DB.prepare("SELECT * FROM food_entries WHERE barcode = ? AND rejected = 0 ORDER BY id DESC LIMIT 200").bind(code).all();
  const seen = new Set(), votes = results.filter(r => !seen.has(r.install) && seen.add(r.install)).filter(r => r.plausible).reverse();
  const c = choose(votes, shown); if (!c) return;
  const w = c.win, same = shown && ["name", "brand", "base", "kcal", "p", "c", "f", "units"].every(k => shown[k] === w[k]) && !!shown.confirmed === c.confirmed && !!shown.contested === c.contested;
  if (same) return;
  await env.DB.prepare(`INSERT INTO products (barcode, name, brand, base, kcal, p, c, f, units, confirmed, contested, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (barcode) DO UPDATE SET name = excluded.name, brand = excluded.brand, base = excluded.base, kcal = excluded.kcal, p = excluded.p, c = excluded.c, f = excluded.f,
      units = excluded.units, confirmed = excluded.confirmed, contested = excluded.contested, updated_at = excluded.updated_at`)
    .bind(code, w.name, w.brand, w.base, w.kcal, w.p, w.c, w.f, w.units, c.confirmed ? 1 : 0, c.contested ? 1 : 0, now).run();
}

/** Writes the food list phones download, when anything has changed since the last one. The database builds the JSON, a
    page at a time, so this stays within a free plan's CPU time. The small manifest goes last, so it never names a file
    that isn't there. */
export async function publishFoods(env, now) {
  const { at, count } = await env.DB.prepare("SELECT MAX(updated_at) AS at, COUNT(*) AS count FROM products").first();
  if (!count) return { count: 0 };
  const last = await env.B.get("jaskfit/foods.json").then(o => o?.json()).catch(() => undefined);
  if (last && last.changed === at && last.count === count) return { version: last.version, count, unchanged: true };
  const pages = []; let after = "";
  for (;;) {
    const { page, end } = await env.DB.prepare(`SELECT json_group_array(json_array(barcode, name, brand, base, kcal, p, c, f, json(units), confirmed)) AS page, MAX(barcode) AS end
      FROM (SELECT * FROM products WHERE barcode > ? ORDER BY barcode LIMIT ${PAGE})`).bind(after).first();
    if (!end) break;
    pages.push(page.slice(1, -1)); after = end;
  }
  const version = Math.max(now, (last?.version ?? 0) + 1), url = `foods/${version}.json`;
  await env.B.put("jaskfit/" + url, `{"version":${version},"foods":[${pages.join(",")}]}`, { httpMetadata: { contentType: "application/json" } });
  await env.B.put("jaskfit/foods.json", JSON.stringify({ version, url, count, changed: at }), { httpMetadata: { contentType: "application/json" } });
  // The one before stays for phones part-way through it.
  if (last?.previous) await env.B.delete("jaskfit/" + last.previous).catch(() => {});
  if (last?.url) await env.B.put("jaskfit/foods.json", JSON.stringify({ version, url, count, changed: at, previous: last.url }), { httpMetadata: { contentType: "application/json" } });
  return { version, count };
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url), add = { "/v1/submissions": addExercises, "/v1/foods": addFoods }[pathname];
    if (request.method === "OPTIONS") return reply(204);
    const count = async (who, n = 1) => (await env.DB.prepare("INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT (day, who) DO UPDATE SET n = n + excluded.n RETURNING n").bind(Math.floor(Date.now() / DAY), who, n).first()).n;
    if (pathname === "/v1/labels" && request.method === "POST") {
      if (env.LIMIT && !(await env.LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "" })).success) return reply(429, { error: "slow down" });
      return reply(...await addLabel(request, env, async (who, limit) => await count(who) <= limit, Date.now()));
    }
    if (!add) return reply(404, { error: "not found" });
    if (request.method !== "POST") return reply(405, { error: "POST only" });
    if (env.LIMIT && !(await env.LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "" })).success) return reply(429, { error: "slow down" });
    const raw = await request.text(); if (raw.length > 32768) return reply(413, { error: "too large" });
    let body; try { body = JSON.parse(raw); } catch { return reply(400, { error: "bad json" }); }
    const install = text(body?.install, 64), app = text(body?.app, 40) ?? null, now = Date.now();
    if (!install || !Array.isArray(body.items) || !body.items.length || body.items.length > 50) return reply(400, { error: "bad request" });
    // Limits a phone, then everyone together: the free plan's daily writes are shared with the account's other apps.
    const used = await env.DB.batch([install, "all"].map(who => env.DB.prepare(
      "INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT (day, who) DO UPDATE SET n = n + excluded.n RETURNING n").bind(Math.floor(now / DAY), who, body.items.length)));
    if (used[0].results[0].n > PER_INSTALL || used[1].results[0].n > PER_DAY) return reply(429, { error: "slow down" });
    return reply(202, await add(env, install, app, body.items, now));
  },
  async scheduled(event, env) {
    await env.DB.prepare("DELETE FROM usage WHERE day < ?").bind(Math.floor(event.scheduledTime / DAY) - 2).run();
    console.log("foods", JSON.stringify(await publishFoods(env, event.scheduledTime)));
  },
};
