package app.calorietracker.personal;

import android.os.Bundle;
import android.os.Environment;

import com.getcapacitor.BridgeActivity;

import java.io.File;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The app's own plugins: the platform's haptics, saving files, reading text in a photo, the camera, the live workout, the subscription, signing in with Google, and keeping the account's key.
        registerPlugin(ConduitHapticsPlugin.class);
        Own.register(this);
        registerPlugin(JaskFitFilesPlugin.class);
        registerPlugin(JaskFitTextPlugin.class);
        registerPlugin(JaskFitCameraPlugin.class);
        registerPlugin(JaskFitLivePlugin.class);
        registerPlugin(JaskFitBillingPlugin.class);
        registerPlugin(JaskFitGooglePlugin.class);
        registerPlugin(JaskFitSafePlugin.class);
        super.onCreate(savedInstanceState);
        clearCameraFiles();
    }

    /** Capacitor leaves the file it gives the camera app for each photo; the app keeps its own copy, so a day later it goes. */
    private void clearCameraFiles() {
        new Thread(() -> {
            File dir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
            File[] files = dir == null ? null : dir.listFiles((d, name) -> name.startsWith("JPEG_") && name.endsWith(".jpg"));
            if (files == null) return;
            long before = System.currentTimeMillis() - 24 * 60 * 60 * 1000L;
            for (File f : files) if (f.lastModified() < before) f.delete();
        }).start();
    }
}
