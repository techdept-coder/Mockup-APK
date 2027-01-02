package com.sparkproglobal.salonpulse.live;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

/**
 * The taps on the widget and the notification. Each one opens MainActivity by name, so no other app can send them,
 * and the web app then goes to the matching screen.
 */
public final class WidgetActions {

    public static final String CALL = "call";
    public static final String CHAT = "chat";
    public static final String PULSE = "pulse";

    private static final String EXTRA = "sparkWidgetAction";

    private WidgetActions() {}

    public static PendingIntent open(Context context, String action) {
        Intent intent = new Intent(context, MainActivity.class)
            // A distinct action for each button, or Android would hand every button the same PendingIntent.
            .setAction(context.getPackageName() + ".WIDGET_" + action)
            .putExtra(EXTRA, action)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, action.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** "metric:REVENUE", which opens that number on Pulse. */
    public static String metric(String key) {
        return "metric:" + key;
    }

    /** The tapped action, once: it's removed so the activity being recreated doesn't repeat it. */
    public static String take(Intent intent) {
        if (intent == null) return null;
        String action = intent.getStringExtra(EXTRA);
        if (action == null) return null;
        intent.removeExtra(EXTRA);
        if (action.startsWith("metric:")) return MetricWidget.metric(action.substring(7)) != null ? action : null;
        return CALL.equals(action) || CHAT.equals(action) || PULSE.equals(action) ? action : null;
    }
}
