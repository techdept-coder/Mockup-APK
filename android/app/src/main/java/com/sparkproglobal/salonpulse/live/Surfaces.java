package com.sparkproglobal.salonpulse.live;

import android.content.Context;
import android.text.format.DateFormat;
import android.text.format.DateUtils;
import java.text.NumberFormat;
import java.util.Currency;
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

    /** "$14,724". */
    public static String amount(String currency, double value) {
        NumberFormat format = NumberFormat.getNumberInstance(Locale.US);
        format.setMaximumFractionDigits(0);
        return symbol(currency) + format.format(value);
    }

    /** "$", "A$" or "€". A currency Java doesn't know is written as its code and a space. */
    public static String symbol(String currency) {
        String code = currency == null ? "USD" : currency;
        try {
            return Currency.getInstance(code).getSymbol(Locale.US);
        } catch (IllegalArgumentException e) {
            return code + " ";
        }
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

    /** "vs last week · Today $2,140" */
    public static String detail(SessionStore.Snapshot snapshot) {
        StringBuilder text = new StringBuilder();
        if (snapshot.weekChangePct != null) text.append("vs last week");
        String today = snapshot.sample ? "Sample salon" : snapshot.todayRevenue == null ? null : "Today " + amount(snapshot.currency, snapshot.todayRevenue);
        if (today != null) text.append(text.length() > 0 ? " · " : "").append(today);
        return text.toString();
    }

    /**
     * Stella's line on what moved revenue against last week, or null. Revenue is visits times the average ticket, so those
     * two explain it. A change under 1% doesn't count.
     */
    public static String insight(Context context) {
        SessionStore.Snapshot snapshot = SessionStore.snapshot(context);
        if (!snapshot.signedIn || snapshot.sample) return null;
        String kpis = SessionStore.kpis(context, false);
        Double rev = growth(MetricWidget.find(kpis, "REVENUE"));
        Double ticket = growth(MetricWidget.find(kpis, "AVERAGE_TICKET"));
        if (rev == null || ticket == null) return null;
        if (Math.abs(rev) < 0.01) return "Steady on last week";
        double visits = (1 + rev) / (1 + ticket) - 1;
        boolean up = rev > 0;
        boolean visitsWith = up ? visits >= 0.01 : visits <= -0.01;
        boolean ticketWith = up ? ticket >= 0.01 : ticket <= -0.01;
        boolean visitsAgainst = up ? visits <= -0.01 : visits >= 0.01;
        boolean ticketAgainst = up ? ticket <= -0.01 : ticket >= 0.01;
        String moreVisits = up ? "More visits" : "Fewer visits";
        String biggerTickets = up ? "Bigger tickets" : "Smaller tickets";
        if (visitsWith && ticketWith) return moreVisits + " and " + biggerTickets.toLowerCase(Locale.US);
        if (visitsWith && ticketAgainst) return moreVisits + " outweighed " + (up ? "smaller tickets" : "bigger tickets");
        if (ticketWith && visitsAgainst) return biggerTickets + " outweighed " + (up ? "fewer visits" : "more visits");
        if (visitsWith) return moreVisits + ", " + percent(visits);
        if (ticketWith) return biggerTickets + ", " + percent(ticket);
        return null;
    }

    /** The change against last period as a share, such as 0.037, or null. */
    private static Double growth(org.json.JSONObject kpi) {
        Double value = MetricWidget.number(kpi, "value");
        Double previous = MetricWidget.number(kpi, "previousValue");
        if (value == null || previous == null || previous <= 0) return null;
        return value / previous - 1;
    }

    /** "+6%" or "−5%". */
    private static String percent(double share) {
        return String.format(Locale.US, "%s%.0f%%", share >= 0 ? "+" : "−", Math.abs(share) * 100);
    }

    /** The headline when there's no number to show, or null when there is one. */
    public static String emptyText(SessionStore.Snapshot snapshot) {
        if (!snapshot.signedIn) return "Sign in to see revenue";
        if (snapshot.weekRevenue == null) return snapshot.updatedAt == 0 ? "Open Spark Pulse to load revenue" : "No sales yet this week";
        return null;
    }
}
