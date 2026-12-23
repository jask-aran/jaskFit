import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
// HTTPS=1: serve with the self-signed cert in .local/ (gitignored), for a phone on the LAN, where the camera needs https.
const cert = process.env.HTTPS && existsSync(".local/dev.crt") ? { cert: readFileSync(".local/dev.crt"), key: readFileSync(".local/dev.key") } : undefined;

// Conduit's UI library (components/ui: pieces, tokens, fonts) is used from its own source; "@" is Conduit's src.
// Its media queries name custom media the app has no plugin for, so they are written out here. Its ::selection colour is
// kept to what can be typed in, the only text that can be selected here: on everything, the browser works out a second
// style for every element of every page, which made each restyle ten times slower.
const CONDUIT = path.join(homedir(), "Conduit/conduit-web");
const conduitCss = {
  name: "conduit-css", enforce: "pre" as const,
  transform(code: string, id: string) {
    const file = id.split("?", 1)[0];
    if (!file.startsWith(CONDUIT) || !file.endsWith(".css")) return null;
    return { code: code.replaceAll("@media (--conduit-phone-layout)", "@media (max-width: 700px)").replaceAll("@media (--conduit-wide-layout)", "@media (min-width: 701px)").replace(/^::selection(?= *\{)/m, ":is(input, textarea)::selection"), map: null };
  },
};

// Use the same source-derived component catalogue as Conduit's own markup host.
const uiPieces = {
  name: "jaskfit-ui-pieces",
  resolveId(id: string) { return id === "virtual:ui-pieces" ? "\0virtual:ui-pieces" : null; },
  async load(id: string) {
    if (id !== "\0virtual:ui-pieces") return null;
    const { buildUiPieces } = await import(pathToFileURL(path.join(CONDUIT, "scripts/ui-pieces.mjs")).href);
    const { pieces, classes, styles, anchors } = buildUiPieces(CONDUIT);
    return `export default ${JSON.stringify({ pieces, classes, styles, anchors })};`;
  },
};

// __BUNDLE__ names this build; the release script sets BUNDLE_VERSION so the app knows which bundle it is running.
export default defineConfig(({ command }) => ({
  plugins: [conduitCss, solid(), ...(command === "serve" ? [uiPieces] : [])],
  base: "./",
  define: { __BUNDLE__: JSON.stringify(process.env.BUNDLE_VERSION ?? "dev") },
  resolve: { alias: [{ find: /^@\//, replacement: CONDUIT + "/src/" }], dedupe: ["solid-js"] },
  server: { https: cert, fs: { allow: [".", CONDUIT] }, proxy: { "/v0/markup": "http://127.0.0.1:4390" } },
  build: { outDir: "dist", assetsInlineLimit: 0, modulePreload: false,
    rollupOptions: { output: { entryFileNames: "app.js", assetFileNames: "[name][extname]", inlineDynamicImports: true } } },
}));
