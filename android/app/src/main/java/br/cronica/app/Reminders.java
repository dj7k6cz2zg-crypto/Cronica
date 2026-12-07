package br.cronica.app;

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

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Lembretes do Crônica no Android, sem servidor: o app envia a lista dos próximos dias
 * ({id, at, title, body}); aqui ela fica guardada e só um alarme é armado — o do próximo
 * lembrete. Quando ele toca, mostra a notificação e arma o seguinte. Depois de reiniciar
 * o celular, o alarme é armado de novo.
 */
public class Reminders extends BroadcastReceiver {
    static final String PREFS = "cronica-lembretes";
    static final String CHANNEL = "lembretes";
    private static final long LATE = 30 * 60 * 1000L; // lembrete atrasado mais de 30 min não toca

    static void save(Context c, String json) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("lista", json).apply();
        scheduleNext(c);
    }

    private static JSONArray list(Context c) {
        try { return new JSONArray(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("lista", "[]")); }
        catch (Exception e) { return new JSONArray(); }
    }

    private static PendingIntent alarmIntent(Context c) {
        Intent i = new Intent(c, Reminders.class).setAction("br.cronica.app.LEMBRETE");
        return PendingIntent.getBroadcast(c, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void scheduleNext(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = alarmIntent(c);
        am.cancel(pi);
        long now = System.currentTimeMillis(), next = Long.MAX_VALUE;
        JSONArray l = list(c);
        for (int i = 0; i < l.length(); i++) {
            long at = l.optJSONObject(i) != null ? l.optJSONObject(i).optLong("at") : 0;
            if (at > now && at < next) next = at;
        }
        if (next == Long.MAX_VALUE) return;
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
    }

    static void channel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Lembretes", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("Missões na hora marcada e água ao longo do dia");
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).createNotificationChannel(ch);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) { scheduleNext(c); return; }
        channel(c);
        long now = System.currentTimeMillis();
        SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String shown = sp.getString("mostrados", "");
        StringBuilder keep = new StringBuilder();
        JSONArray l = list(c);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        for (int i = 0; i < l.length(); i++) {
            JSONObject r = l.optJSONObject(i);
            if (r == null) continue;
            long at = r.optLong("at");
            String id = r.optString("id");
            if (at > now + 60000 || at < now - LATE) continue;
            keep.append(id).append('\n');
            if (shown.contains(id + "\n")) continue; // o mesmo lembrete não toca duas vezes
            nm.notify(id.hashCode(), build(c, r.optString("title"), r.optString("body")));
        }
        sp.edit().putString("mostrados", keep.toString()).apply();
        scheduleNext(c);
    }

    private static Notification build(Context c, String title, String body) {
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        return b.setSmallIcon(R.drawable.ic_lembrete)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setColor(0xFFC9A45C)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build();
    }
}
