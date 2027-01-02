package com.sparkproglobal.salonpulse.live;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/** The optional pinned notification: the same revenue line as the widget, with Call Stella and Text Stella. */
public final class RevenueNotification {

    private static final String CHANNEL = "revenue_glance";
    private static final int ID = 4107;

    private RevenueNotification() {}

    public static void update(Context context) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        boolean allowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        if (!SessionStore.notificationOn(context) || !allowed) {
            manager.cancel(ID);
            return;
        }
        createChannel(context);

        SessionStore.Snapshot snapshot = SessionStore.snapshot(context);
        String empty = Surfaces.emptyText(snapshot);
        String title;
        String text;
        String insight = null;
        if (empty != null) {
            title = empty;
            text = "Tap to open Spark Pulse";
        } else {
            String change = Surfaces.change(snapshot.weekChangePct);
            title = Surfaces.amount(snapshot.currency, snapshot.weekRevenue) + " this week" + (change == null ? "" : "  " + change);
            String detail = Surfaces.detail(snapshot);
            String updated = Surfaces.updated(context, snapshot.updatedAt);
            text = detail.isEmpty() ? updated : detail + " · " + updated;
            insight = Surfaces.insight(context);
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_spark)
            .setColor(ContextCompat.getColor(context, R.color.spark_periwinkle))
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(WidgetActions.open(context, WidgetActions.PULSE))
            .addAction(0, "Call Stella", WidgetActions.open(context, WidgetActions.CALL))
            .addAction(0, "Text Stella", WidgetActions.open(context, WidgetActions.CHAT))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setCategory(NotificationCompat.CATEGORY_STATUS);
        if (insight != null) builder.setStyle(new NotificationCompat.BigTextStyle().bigText(text + "\nStella: " + insight));
        try {
            manager.notify(ID, builder.build());
        } catch (SecurityException e) {
            // Permission was taken away since the check above.
        }
    }

    private static void createChannel(Context context) {
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Revenue at a glance", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("This week's revenue, with Call Stella and Text Stella");
        channel.setShowBadge(false);
        channel.setSound(null, null);
        channel.enableVibration(false);
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }
}
