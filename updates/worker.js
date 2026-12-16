// Read-only file server for update bundles. Anyone may read; only the release script (via the R2 API) writes.
export default {
  async fetch(req, env) {
    const key = new URL(req.url).pathname.slice(1);
    if (req.method !== "GET" || !key || key.includes("..")) return new Response("Not found", { status: 404 });
    const obj = await env.B.get(key);
    if (!obj) return new Response("Not found", { status: 404, headers: { "access-control-allow-origin": "*" } });
    return new Response(obj.body, { headers: {
      "access-control-allow-origin": "*",
      "content-type": key.endsWith(".json") ? "application/json" : "application/zip",
      "cache-control": key.endsWith("version.json") ? "no-store" : "public, max-age=31536000, immutable",
    } });
  },
};
