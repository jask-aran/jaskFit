package app.calorietracker.personal;

import android.content.Context;
import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The workout in progress as a live notification (LiveWorkout draws it). The page says what's on it (src/workout/notify.ts);
 * its rest buttons work without the page, which hears "changed" and takes the new rest when it can.
 */
@CapacitorPlugin(name = "JaskFitLive")
public class JaskFitLivePlugin extends Plugin {
    static JaskFitLivePlugin live;
    static boolean inFront;

    @Override public void load() { live = this; }
    @Override protected void handleOnResume() { inFront = true; }
    @Override protected void handleOnPause() { inFront = false; }
    @Override protected void handleOnDestroy() { if (live == this) live = null; inFront = false; }
    @Override protected void handleOnNewIntent(Intent intent) { if (intent.getBooleanExtra(LiveWorkout.OPEN, false)) { getActivity().setIntent(intent); changed(); } }

    static void changed() { if (live != null) live.notifyListeners("changed", new JSObject()); }

    @PluginMethod
    public void show(PluginCall call) {
        LiveWorkout.show(getContext(), call.getData());
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        LiveWorkout.clear(getContext());
        call.resolve();
    }

    /** What the notification's own buttons did since last asked, and whether it was tapped to get here. */
    @PluginMethod
    public void take(PluginCall call) {
        Context context = getContext();
        JSObject answer = new JSObject();
        long[] rest = LiveWorkout.takeRest(context);
        if (rest != null) answer.put("rest", new JSObject().put("until", rest[0]).put("total", rest[1]));
        Intent intent = getActivity().getIntent();
        if (intent != null && intent.getBooleanExtra(LiveWorkout.OPEN, false)) { intent.removeExtra(LiveWorkout.OPEN); answer.put("open", true); }
        call.resolve(answer);
    }
}
