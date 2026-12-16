import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "app.calorietracker.personal",
  appName: "Calorie tracker",
  webDir: "dist",
  android: { backgroundColor: "#131416" },
  plugins: {
    // Manual mode: the app's own code (src/services/updates.ts) decides when to download and apply.
    CapacitorUpdater: { autoUpdate: false, appReadyTimeout: 10000, resetWhenUpdate: true },
  },
};
export default config;
