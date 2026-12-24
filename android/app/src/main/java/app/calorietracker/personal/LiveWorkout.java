package app.calorietracker.personal;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Draws the live workout notification and runs its rest. It never makes a sound or vibrates: its channel is silent. The
 * clocks are Android's own, so they tick with the app closed. When a rest ends an alarm turns the notification back to the
 * set that's next and, unless the app is in front (which says so itself), buzzes once.
 */
public class LiveWorkout extends BroadcastReceiver {
    static final String OPEN = "openWorkout";
    private static final String LIVE = "workout-live", OVER = "rest-over", KEPT = "live-workout", REST_BY = "restBy", REST_END = "restEnd";
    static final int ID = 2;
    private static final int OVER_ID = 3;

    private static SharedPreferences kept(Context context) { return context.getSharedPreferences(KEPT, Context.MODE_PRIVATE); }

    private static JSONObject card(Context context) {
        try { return new JSONObject(kept(context).getString("card", "")); } catch (JSONException none) { return null; }
    }

    private static void channels(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel live = new NotificationChannel(LIVE, "Workout in progress", NotificationManager.IMPORTANCE_LOW);
        live.enableVibration(false);
        live.setSound(null, null);
        live.setShowBadge(false);
        manager.createNotificationChannel(live);
        NotificationChannel over = new NotificationChannel(OVER, "Rest over", NotificationManager.IMPORTANCE_HIGH);
        over.setVibrationPattern(new long[] { 0, 250 });
        over.setSound(null, null);
        over.setShowBadge(false);
        manager.createNotificationChannel(over);
    }

    /** card: title, text, name, done, all, since (0 while paused), restUntil and restTotal (0 without a rest), next. */
    static void show(Context context, JSONObject card) {
        kept(context).edit().putString("card", card.toString()).remove("rest").apply();
        draw(context, card);
        alarm(context, card.optLong("restUntil"));
    }

    static void clear(Context context) {
        kept(context).edit().clear().apply();
        alarm(context, 0);
        context.stopService(new Intent(context, LiveWorkoutService.class));
        NotificationManagerCompat.from(context).cancel(ID);
        NotificationManagerCompat.from(context).cancel(OVER_ID);
    }

    static long[] takeRest(Context context) {
        String rest = kept(context).getString("rest", null);
        if (rest == null) return null;
        kept(context).edit().remove("rest").apply();
        String[] parts = rest.split(",");
        return new long[] { Long.parseLong(parts[0]), Long.parseLong(parts[1]) };
    }

    private static PendingIntent open(Context context) {
        Intent intent = new Intent(context, MainActivity.class).putExtra(OPEN, true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent send(Context context, String action, int seconds) {
        Intent intent = new Intent(context, LiveWorkout.class).setAction(action).putExtra("seconds", seconds);
        return PendingIntent.getBroadcast(context, seconds, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** The notification for what's kept, or null with no workout. */
    static Notification current(Context context) {
        JSONObject card = card(context);
        return card == null ? null : build(context, card);
    }

    private static RemoteViews view(Context context, int layout, JSONObject card, boolean resting) {
        RemoteViews view = new RemoteViews(context.getPackageName(), layout);
        long until = card.optLong("restUntil"), since = card.optLong("since"), now = System.currentTimeMillis();
        view.setInt(R.id.live, "setBackgroundColor", context.getColor(resting ? R.color.live_card_rest : R.color.live_card));
        view.setTextViewText(R.id.live_title, card.optString("title"));
        view.setTextViewText(R.id.live_text, card.optString("text"));
        view.setTextColor(R.id.live_clock, context.getColor(resting ? R.color.live_rest : R.color.live_fg));
        view.setViewVisibility(R.id.live_clock, resting || since > 0 ? View.VISIBLE : View.GONE);
        view.setChronometerCountDown(R.id.live_clock, resting);
        // A chronometer counts from the time since the phone started.
        view.setChronometer(R.id.live_clock, SystemClock.elapsedRealtime() + (resting ? until : since) - now, null, resting || since > 0);
        return view;
    }

    private static Notification build(Context context, JSONObject card) {
        channels(context);
        boolean resting = card.optLong("restUntil") > System.currentTimeMillis();
        int done = card.optInt("done"), all = card.optInt("all");
        RemoteViews small = view(context, R.layout.live_small, card, resting), big = view(context, R.layout.live_big, card, resting);
        big.setProgressBar(R.id.live_sets, Math.max(1, all), done, false);
        big.setViewVisibility(R.id.live_sets, all > 0 ? View.VISIBLE : View.GONE);
        big.setViewVisibility(R.id.live_rest, resting ? View.VISIBLE : View.GONE);
        big.setOnClickPendingIntent(R.id.live_less, send(context, REST_BY, -15));
        big.setOnClickPendingIntent(R.id.live_more, send(context, REST_BY, 15));
        big.setOnClickPendingIntent(R.id.live_skip, send(context, REST_BY, 0));
        return new NotificationCompat.Builder(context, LIVE).setSmallIcon(R.drawable.ic_stat_workout)
            .setColor(context.getColor(resting ? R.color.live_card_rest : R.color.live_card)).setColorized(true)
            .setContentTitle(card.optString("title")).setContentText(card.optString("text")).setSubText(resting ? "Rest" : card.optString("name"))
            .setCustomContentView(small).setCustomBigContentView(big).setContentIntent(open(context)).setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setOngoing(true).setOnlyAlertOnce(true).setSilent(true).setShowWhen(false).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).build();
    }

    private static void draw(Context context, JSONObject card) {
        if (!LiveWorkoutService.running) try {
            ContextCompat.startForegroundService(context, new Intent(context, LiveWorkoutService.class));
            return;
        } catch (IllegalStateException inBackground) { /* Android won't start one from there: a plain notification until the app is opened */ }
        post(context, ID, build(context, card));
    }

    private static void post(Context context, int id, Notification notification) {
        try { NotificationManagerCompat.from(context).notify(id, notification); } catch (SecurityException notAllowed) { /* notifications are off */ }
    }

    private static final Handler TIMER = new Handler(Looper.getMainLooper());
    private static PowerManager.WakeLock awake;

    private static void alarm(Context context, long until) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent end = send(context, REST_END, 0);
        alarms.cancel(end);
        TIMER.removeCallbacksAndMessages(null);
        if (awake != null && awake.isHeld()) awake.release();
        if (until <= System.currentTimeMillis()) return;
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, until, end);
        else {
            // Android would let this one slip by minutes. The workout's service keeps the app running, so it stays awake for
            // the rest and ends it itself; the alarm is only there in case it's stopped.
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, until, end);
            long wait = until - System.currentTimeMillis();
            Context app = context.getApplicationContext();
            awake = ((PowerManager) app.getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jaskFit:rest");
            awake.acquire(wait + 5000);
            TIMER.postDelayed(() -> app.sendBroadcast(new Intent(app, LiveWorkout.class).setAction(REST_END)), wait);
        }
    }

    @Override public void onReceive(Context context, Intent intent) {
        JSONObject card = card(context);
        if (card == null) return;
        long now = System.currentTimeMillis(), until = card.optLong("restUntil"), total = card.optLong("restTotal");
        try {
            if (REST_END.equals(intent.getAction())) {
                // Ended already, by whichever of the two came first.
                if (until == 0 || until > now + 1000) return;
                card.put("restUntil", 0);
                kept(context).edit().putString("card", card.toString()).apply();
                draw(context, card);
                if (!JaskFitLivePlugin.inFront) post(context, OVER_ID, new NotificationCompat.Builder(context, OVER).setSmallIcon(R.drawable.ic_stat_workout).setColor(context.getColor(R.color.live_train))
                    .setContentTitle("Rest over").setContentText(card.optString("next")).setContentIntent(open(context)).setAutoCancel(true).setTimeoutAfter(15_000)
                    .setCategory(NotificationCompat.CATEGORY_ALARM).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setPriority(NotificationCompat.PRIORITY_HIGH).setVibrate(new long[] { 0, 250 }).build());
            } else if (REST_BY.equals(intent.getAction())) {
                if (until <= now) return;
                int seconds = intent.getIntExtra("seconds", 0);
                until = seconds == 0 ? 0 : Math.max(now + 1000, until + seconds * 1000L);
                total = Math.max(1, total + seconds);
                card.put("restUntil", until).put("restTotal", total);
                kept(context).edit().putString("card", card.toString()).putString("rest", until + "," + total).apply();
                draw(context, card);
                alarm(context, until);
                JaskFitLivePlugin.changed();
            }
        } catch (JSONException impossible) { /* numbers only */ }
    }
}
