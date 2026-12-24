// jaskFit's site and its read-only release channel.
import { front, privacy, terms } from "./pages.js";
const prefix = "jaskfit/";
const version = "[0-9]{4}\\.[0-9]{2}\\.[0-9]{2}-[0-9]{6}";
const apkPath = new RegExp(`^apks/${version}\\.apk$`);
const foodsPath = /^foods\/[0-9]{1,16}\.json$/;
const figurePath = /^figures\/v[0-9]{1,3}\/[a-z0-9-]{1,80}\.webp$/;
const bundlePath = new RegExp(`^bundles/${version}\\.zip$`);
const common = { "access-control-allow-origin": "*", "cache-control": "no-store" };

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const head = request.method === "HEAD";
    if (!head && request.method !== "GET") return new Response(null, { status: 405, headers: { ...common, allow: "GET, HEAD" } });
    const page = { "/": front, "/privacy": privacy, "/terms": terms }[pathname];
    if (page) {
      return new Response(head ? null : page, { headers: { ...common, "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" } });
    }
    if (pathname === "/download.apk") {
      const object = await env.B.get(prefix + "apk.json");
      if (object) {
        const manifest = await object.json();
        if (manifest?.url && apkPath.test(manifest.url)) {
          return new Response(null, { status: 302, headers: { ...common, location: "/updates/" + manifest.url } });
        }
      }
    }
    const key = pathname.startsWith("/updates/") ? pathname.slice(9) : "";
    const manifest = key === "version.json" || key === "apk.json" || key === "exercises.json" || key === "foods.json";
    const foods = foodsPath.test(key);
    const figure = figurePath.test(key);
    const apk = apkPath.test(key);
    if (manifest || apk || foods || figure || bundlePath.test(key)) {
      const object = await (head ? env.B.head(prefix + key) : env.B.get(prefix + key));
      if (object) {
        const headers = new Headers(common);
        headers.set("content-type", manifest || foods ? "application/json" : figure ? "image/webp" : apk ? "application/vnd.android.package-archive" : "application/zip");
        headers.set("content-length", String(object.size));
        headers.set("etag", object.httpEtag);
        if (!manifest) headers.set("cache-control", "public, max-age=31536000, immutable");
        if (apk) headers.set("content-disposition", `attachment; filename="jaskfit-${key.slice(5)}"`);
        return new Response(head ? null : object.body, { headers });
      }
    }
    return new Response(head ? null : "Not found", { status: 404, headers: common });
  },
};
