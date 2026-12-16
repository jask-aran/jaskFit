import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
// HTTPS=1: serve with the self-signed cert in .local/ (gitignored), for a phone on the LAN, where the camera needs https.
const cert = process.env.HTTPS && existsSync(".local/dev.crt") ? { cert: readFileSync(".local/dev.crt"), key: readFileSync(".local/dev.key") } : undefined;

// Dev only: Conduit's markup tool, loaded from its own source (src/markup.tsx mounts it). "@" is Conduit's src.
// Its stylesheets put their tokens on :root; here they are put on the tool's own surfaces so the app's look is untouched.
const CONDUIT = path.join(homedir(), "Conduit/conduit-web");
const TOOL_ROOT = ":where(.ui-markup-layer, .ui-menu, .ui-popover, .ui-card, [data-kb-popper-content-wrapper])";
const conduitCss = {
  name: "conduit-css-scope", enforce: "pre" as const,
  transform(code: string, id: string) {
    const file = id.split("?", 1)[0];
    if (!file.startsWith(CONDUIT) || !file.endsWith(".css")) return null;
    if (file.endsWith("/reset.css")) return { code: "", map: null };
    return { code: code.replace(/:root\b(\[[^\]]*\])?/g, TOOL_ROOT).replace(/^\.dark\b/gm, TOOL_ROOT).replaceAll("@media (--conduit-phone-layout)", "@media (max-width: 700px)").replaceAll("@media (--conduit-wide-layout)", "@media (min-width: 701px)"), map: null };
  },
};

// __BUNDLE__ names this build; the release script sets BUNDLE_VERSION so the app knows which bundle it is running.
export default defineConfig(({ command }) => ({
  plugins: [command === "serve" && conduitCss, solid()],
  base: "./",
  define: { __BUNDLE__: JSON.stringify(process.env.BUNDLE_VERSION ?? "dev") },
  resolve: { alias: command === "serve" ? [{ find: /^@\//, replacement: CONDUIT + "/src/" }] : [], dedupe: ["solid-js"] },
  server: { https: cert, fs: { allow: [".", CONDUIT] }, proxy: { "/v0/markup": "http://127.0.0.1:4390" } },
  build: { outDir: "dist", assetsInlineLimit: 0, modulePreload: false,
    rollupOptions: { output: { entryFileNames: "app.js", assetFileNames: "[name][extname]", inlineDynamicImports: true } } },
}));
