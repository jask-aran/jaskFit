package app.calorietracker.personal;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The app's own plugins: the platform's haptics, app (APK) updates, reading text in a photo, the camera, and the live workout.
        registerPlugin(ConduitHapticsPlugin.class);
        registerPlugin(JaskFitUpdaterPlugin.class);
        registerPlugin(JaskFitTextPlugin.class);
        registerPlugin(JaskFitCameraPlugin.class);
        registerPlugin(JaskFitLivePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
