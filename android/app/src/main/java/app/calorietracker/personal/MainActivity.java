package app.calorietracker.personal;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The app's own plugins: the platform's haptics, app (APK) updates, and reading text in a photo.
        registerPlugin(ConduitHapticsPlugin.class);
        registerPlugin(JaskFitUpdaterPlugin.class);
        registerPlugin(JaskFitTextPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
