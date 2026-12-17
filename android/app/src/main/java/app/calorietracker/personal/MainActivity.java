package app.calorietracker.personal;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The app's own plugins: the platform's haptics, and app (APK) updates.
        registerPlugin(ConduitHapticsPlugin.class);
        registerPlugin(JaskFitUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
