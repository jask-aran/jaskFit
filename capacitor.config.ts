import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "app.jaskfit",
  appName: "jaskFit",
  webDir: "dist",
  android: { backgroundColor: "#131416" },
  plugins: {
    // The page draws edge to edge (viewport-fit=cover). Said up front, or Android first pads the web view clear of the
    // system bars and takes the padding off again once the page shows: at launch the header and dock jump.
    SystemBars: { initialViewportFitValueHint: "cover" },
    // Manual mode: the app's own code (src/services/updates.ts) decides when to download and apply.
    // statsUrl "" keeps the plugin from reporting to Capgo's servers.
    CapacitorUpdater: { autoUpdate: false, appReadyTimeout: 10000, resetWhenUpdate: true, statsUrl: "" },
  },
};
export default config;
