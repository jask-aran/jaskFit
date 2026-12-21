// jaskFit catalog Worker. One public route takes custom exercise submissions from the app:
//   POST /v1/submissions  { install, app, items: [{ customId, name, part, equip, cardio? }] }  -> 202
// It stores them for review and nothing else; there is no read route, so nobody can list what others sent.
// The published catalog is a static file (jaskfit/exercises.json in the update bucket), written after review.
const PARTS = ["chest", "back", "legs", "shoulders", "arms", "core", "cardio", "other"];
const EQUIPS = ["barbell", "dumbbell", "machine", "cable", "body", "kettlebell", "other"];
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" };
const reply = (status, body) => new Response(body ? JSON.stringify(body) : null, { status, headers: { ...CORS, ...(body ? { "content-type": "application/json" } : {}) } });
const text = (v, max) => typeof v === "string" && v.trim() && v.length <= max ? v.trim().replace(/\s+/g, " ") : undefined;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return reply(204);
    if (url.pathname !== "/v1/submissions") return reply(404, { error: "not found" });
    if (request.method !== "POST") return reply(405, { error: "POST only" });
    if (Number(request.headers.get("content-length") ?? 0) > 16384) return reply(413, { error: "too large" });
    let body;
    try { body = await request.json(); } catch { return reply(400, { error: "bad json" }); }
    const install = text(body?.install, 64), app = text(body?.app, 40) ?? null;
    if (!install || !Array.isArray(body.items) || !body.items.length || body.items.length > 50) return reply(400, { error: "bad request" });
    const items = body.items.flatMap(x => {
      const customId = text(x?.customId, 64), name = text(x?.name, 80);
      if (!customId || !name || !PARTS.includes(x.part) || !EQUIPS.includes(x.equip)) return [];
      return [{ customId, name, part: x.part, equip: x.equip, cardio: x.cardio === true ? 1 : 0 }];
    });
    if (!items.length) return reply(400, { error: "no valid items" });
    // A crude per-install limit, so one phone can't fill the table.
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE install = ? AND received_at > ?").bind(install, Date.now() - 864e5).first();
    if (n > 200) return reply(429, { error: "slow down" });
    const now = Date.now();
    await env.DB.batch(items.map(i => env.DB.prepare(
      "INSERT INTO submissions (install, custom_id, name, part, equip, cardio, app, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (install, custom_id) DO NOTHING",
    ).bind(install, i.customId, i.name, i.part, i.equip, i.cardio, app, now)));
    return reply(202, { received: items.length });
  },
};
