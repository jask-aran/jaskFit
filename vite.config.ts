import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
// Relative base so the build runs from any path (artifact, the Android app, own infra later).
// __BUNDLE__ names this build; the release script sets BUNDLE_VERSION so the app knows which bundle it is running.
export default defineConfig({ plugins: [solid()], base: "./", define: { __BUNDLE__: JSON.stringify(process.env.BUNDLE_VERSION ?? "dev") },
  build: { outDir: "dist", assetsInlineLimit: 0, modulePreload: false,
  rollupOptions: { output: { entryFileNames: "app.js", assetFileNames: "[name][extname]", inlineDynamicImports: true } } } });
