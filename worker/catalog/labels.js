import { Buffer } from "node:buffer";

// Photos of nutrition labels. The phone reads each one itself and also asks here, where a cheap vision model on
// OpenRouter reads it too; the phone compares the two. Every photo is kept in a private bucket with what the phone saw, what the model said and
// what the person saved, to tune the reading with. Each part arrives when it can and fills in the same row.
//   POST /v1/labels  multipart: meta (JSON: id, install, app, barcode, words, phone, sure, ask, final), photo (JPEG)
// Unless LABEL_LIVE is "on" and the OPENROUTER_KEY secret is set, the photo is still kept and the answer is just { label: null }.
export const MODEL = "deepseek/deepseek-v4.1-flash";
const num = { type: ["number", "null"] };
const SCHEMA = { type: "object", additionalProperties: false, required: ["per", "kj", "kcal", "protein", "carbs", "fat", "serving", "serving_unit"],
  properties: { per: { type: "string", enum: ["100g", "100ml", "serving", "none"] }, kj: num, kcal: num, protein: num, carbs: num, fat: num, serving: num, serving_unit: { type: ["string", "null"], enum: ["g", "ml", null] } } };
export const PROMPT = `Read the nutrition information table in this photo. Answer with JSON only.
- Use the column per 100 g or per 100 ml when there is one, never the per serving column beside it. Only if there is no such column, read the serving's and say per "serving".
- per: "100g", "100ml", "serving", or "none" when the photo shows no readable nutrition table.
- kj and kcal: energy as printed (Cal means kcal). protein, carbs, fat: grams. carbs is total carbohydrate and fat is total fat, not the sugars or saturated lines under them.
- For "less than 1 g" or "<0.1" give the number. Give null for a figure that isn't printed or can't be read. Never work one out or guess.
- serving, serving_unit: the size of one serving in g or ml, if printed.`;

const amount = v => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e4 ? v : undefined;
/** The model's answer as the app's own label, or undefined when it saw no table. Nothing it says is trusted to be a number. */
export function toLabel(v) {
  if (!v || typeof v !== "object" || !["100g", "100ml", "serving"].includes(v.per)) return undefined;
  const kj = amount(v.kj), kcal = amount(v.kcal) ?? (kj === undefined ? undefined : Math.round(kj / 4.184)), [p, c, f] = [v.protein, v.carbs, v.fat].map(amount);
  if ([kcal, p, c, f].filter(x => x !== undefined).length < 2) return undefined;
  const unit = v.per === "100ml" || (v.per === "serving" && v.serving_unit === "ml") ? "ml" : "g", size = amount(v.serving);
  return { kcal, p, c, f, perUnit: v.per === "serving" ? "serving" : unit, ...(v.per === "serving" ? {} : { perAmt: 100 }), servingUnit: unit, ...(size ? { serving: size } : {}) };
}
export async function askModel(key, jpeg, model = MODEL, fetcher = fetch) {
  const at = Date.now(), r = await fetcher("https://openrouter.ai/api/v1/chat/completions", { method: "POST", signal: AbortSignal.timeout(15000),
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({ model, temperature: 0, max_tokens: 400, reasoning: { effort: "none" }, provider: { data_collection: "deny" },
      response_format: { type: "json_schema", json_schema: { name: "label", strict: true, schema: SCHEMA } },
      messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, { type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from(jpeg).toString("base64") } }] }] }) });
  if (!r.ok) throw new Error(`OpenRouter ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const body = await r.json(), said = String(body.choices?.[0]?.message?.content ?? ""), json = said.slice(said.indexOf("{"), said.lastIndexOf("}") + 1);
  let raw; try { raw = JSON.parse(json); } catch { throw new Error("Not JSON: " + said.slice(0, 200)); }
  return { raw, label: toLabel(raw), ms: Date.now() - at, cost: body.usage?.cost ?? null };
}

const json = (v, max) => { if (v === undefined || v === null) return null; const s = JSON.stringify(v); return s.length <= max ? s : null; };
/** allow(who, limit): counts one against today's limit. */
export async function addLabel(request, env, allow, now) {
  if (Number(request.headers.get("content-length") ?? 0) > 4e6) return [413, { error: "too large" }];
  let form, meta; try { form = await request.formData(); meta = JSON.parse(String(form.get("meta"))); } catch { return [400, { error: "bad form" }]; }
  const id = meta?.id, install = meta?.install, photo = form.get("photo");
  if (typeof id !== "string" || !/^[\w-]{8,64}$/.test(id) || typeof install !== "string" || !install || install.length > 64) return [400, { error: "bad request" }];
  let jpeg;
  if (photo && typeof photo !== "string") {
    jpeg = new Uint8Array(await photo.arrayBuffer());
    if (jpeg.length > 3.8e6 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return [400, { error: "not a jpeg" }];
  }
  if (!(await allow("labels:" + install, 400)) || !(await allow("labels", 1500))) return [429, { error: "slow down" }];
  const mine = await env.DB.prepare("SELECT install FROM label_scans WHERE id = ?").bind(id).first();
  if (mine && mine.install !== install) return [400, { error: "bad request" }];
  const day = new Date(now).toISOString().slice(0, 10), path = jpeg ? `${day}/${id}.jpg` : null;
  const ask = meta.ask === true && jpeg && env.LABEL_LIVE === "on" && env.OPENROUTER_KEY && await allow("asked", 500);
  const [, got] = await Promise.all([jpeg && env.LABELS.put(path, jpeg, { httpMetadata: { contentType: "image/jpeg" } }),
    ask ? askModel(env.OPENROUTER_KEY, jpeg, env.LABEL_MODEL || MODEL).catch(e => { console.error("label model", String(e)); return { error: String(e).slice(0, 300) }; }) : undefined]);
  const text = (v, max) => typeof v === "string" ? v.slice(0, max) : null;
  await env.DB.prepare(`INSERT INTO label_scans (id, install, app, barcode, photo, words, phone, sure, model, model_read, model_ms, cost, final, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET barcode = COALESCE(excluded.barcode, barcode), photo = COALESCE(excluded.photo, photo), words = COALESCE(excluded.words, words), phone = COALESCE(excluded.phone, phone), sure = COALESCE(excluded.sure, sure),
      model = COALESCE(excluded.model, model), model_read = COALESCE(excluded.model_read, model_read), model_ms = COALESCE(excluded.model_ms, model_ms), cost = COALESCE(excluded.cost, cost), final = COALESCE(excluded.final, final)`)
    .bind(id, install, text(meta.app, 40), text(meta.barcode, 20), path, json(Array.isArray(meta.near) && meta.near.length ? { far: meta.words, near: meta.near } : meta.words, 3e5), json(meta.phone, 2000), typeof meta.sure === "boolean" ? +meta.sure : null,
      got ? env.LABEL_MODEL || MODEL : null, got ? json(got.raw ?? { error: got.error }, 2000) : null, got?.ms ?? null, got?.cost ?? null, json(meta.final, 4000), now).run();
  return [202, { label: got?.label ?? null }];
}
