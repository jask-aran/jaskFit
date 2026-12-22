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

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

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
    private static final int ID = 2, OVER_ID = 3;
    private static final int GOLD = 0xffc69612;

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

    private static void draw(Context context, JSONObject card) {
        channels(context);
        long until = card.optLong("restUntil"), since = card.optLong("since");
        boolean resting = until > System.currentTimeMillis();
        int done = card.optInt("done"), all = card.optInt("all");
        NotificationCompat.Builder n = new NotificationCompat.Builder(context, LIVE).setSmallIcon(R.drawable.ic_stat_workout).setColor(GOLD)
            .setContentTitle(resting ? "Rest" : card.optString("title")).setContentText(resting ? card.optString("next") : card.optString("text"))
            .setSubText(card.optString("name")).setContentIntent(open(context)).setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setOngoing(true).setOnlyAlertOnce(true).setSilent(true).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).setRequestPromotedOngoing(true);
        if (all > 0) n.setStyle(new NotificationCompat.ProgressStyle().addProgressSegment(new NotificationCompat.ProgressStyle.Segment(all).setColor(GOLD)).setProgress(done));
        if (resting) {
            n.setWhen(until).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
                .addAction(0, "−15 s", send(context, REST_BY, -15)).addAction(0, "+15 s", send(context, REST_BY, 15)).addAction(0, "Skip", send(context, REST_BY, 0));
        } else if (since > 0) n.setWhen(since).setShowWhen(true).setUsesChronometer(true);
        else n.setShowWhen(false);
        post(context, ID, n.build());
    }

    private static void post(Context context, int id, Notification notification) {
        try { NotificationManagerCompat.from(context).notify(id, notification); } catch (SecurityException notAllowed) { /* notifications are off */ }
    }

    private static void alarm(Context context, long until) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent end = send(context, REST_END, 0);
        alarms.cancel(end);
        if (until <= System.currentTimeMillis()) return;
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, until, end);
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, until, end);
    }

    @Override public void onReceive(Context context, Intent intent) {
        JSONObject card = card(context);
        if (card == null) return;
        long now = System.currentTimeMillis(), until = card.optLong("restUntil"), total = card.optLong("restTotal");
        try {
            if (REST_END.equals(intent.getAction())) {
                if (until > now + 1000) return;
                card.put("restUntil", 0);
                kept(context).edit().putString("card", card.toString()).apply();
                draw(context, card);
                if (!JaskFitLivePlugin.inFront) post(context, OVER_ID, new NotificationCompat.Builder(context, OVER).setSmallIcon(R.drawable.ic_stat_workout).setColor(GOLD)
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
