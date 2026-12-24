package app.calorietracker.personal;

import com.getcapacitor.BridgeActivity;

/** What only this kind of copy has. Installed by hand, it updates itself; the one in Google Play (src/release) can't. */
final class Own {
    static void register(BridgeActivity app) { app.registerPlugin(JaskFitUpdaterPlugin.class); }
}
