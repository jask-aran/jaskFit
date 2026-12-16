import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "app.jaskfit",
  appName: "jaskFit",
  webDir: "dist",
  android: { backgroundColor: "#131416" },
  plugins: {
    // Manual mode: the app's own code (src/services/updates.ts) decides when to download and apply.
    // statsUrl "" keeps the plugin from reporting to Capgo's servers.
    CapacitorUpdater: { autoUpdate: false, appReadyTimeout: 10000, resetWhenUpdate: true, statsUrl: "" },
  },
};
export default config;
