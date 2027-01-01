package com.sparkproglobal.salonpulse.live;

import android.content.Context;
import android.text.format.DateFormat;
import android.text.format.DateUtils;
import java.text.NumberFormat;
import java.util.Date;
import java.util.Locale;

/** Redraws the widget and the notification from the saved snapshot, with the words both of them use. */
public final class Surfaces {

    private Surfaces() {}

    public static void update(Context context) {
        RevenueWidget.updateAll(context);
        MetricWidget.updateAll(context);
        RevenueNotification.update(context);
    }

    /** "USD 14,724", the way Pulse writes revenue. */
    public static String amount(String currency, double value) {
        NumberFormat format = NumberFormat.getNumberInstance(Locale.US);
        format.setMaximumFractionDigits(0);
        return (currency == null ? "USD" : currency) + " " + format.format(value);
    }

    /** "↑ 3.7%", or null when there's nothing to compare with. */
    public static String change(Double pct) {
        if (pct == null) return null;
        String arrow = pct > 0.05 ? "↑ " : pct < -0.05 ? "↓ " : "";
        return arrow + String.format(Locale.US, "%.1f%%", Math.abs(pct));
    }

    /** "Updated 9:40", or "Updated Fri 9:40" when it's from an earlier day. */
    public static String updated(Context context, long at) {
        if (at == 0) return "";
        Date when = new Date(at);
        String time = DateFormat.getTimeFormat(context).format(when);
        return DateUtils.isToday(at) ? "Updated " + time : "Updated " + DateFormat.format("EEE", when) + " " + time;
    }

    /** "vs last week · Today USD 2,140" */
    public static String detail(SessionStore.Snapshot snapshot) {
        StringBuilder text = new StringBuilder();
        if (snapshot.weekChangePct != null) text.append("vs last week");
        String today = snapshot.sample ? "Sample salon" : snapshot.todayRevenue == null ? null : "Today " + amount(snapshot.currency, snapshot.todayRevenue);
        if (today != null) text.append(text.length() > 0 ? " · " : "").append(today);
        return text.toString();
    }

    /** The headline when there's no number to show, or null when there is one. */
    public static String emptyText(SessionStore.Snapshot snapshot) {
        if (!snapshot.signedIn) return "Sign in to see revenue";
        if (snapshot.weekRevenue == null) return snapshot.updatedAt == 0 ? "Open Spark Pulse to load revenue" : "No sales yet this week";
        return null;
    }
}
