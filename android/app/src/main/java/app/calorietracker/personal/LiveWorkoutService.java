package app.calorietracker.personal;

import android.app.Notification;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/** Runs while a workout does, only to hold its notification: Android colours all of a notification for a running service. */
public class LiveWorkoutService extends Service {
    static volatile boolean running;

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        Notification now = LiveWorkout.current(this);
        if (now == null) { stopSelf(); return START_NOT_STICKY; }
        if (Build.VERSION.SDK_INT >= 34) startForeground(LiveWorkout.ID, now, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(LiveWorkout.ID, now);
        running = true;
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() { running = false; super.onDestroy(); }
}
