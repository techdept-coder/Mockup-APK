package com.sparkproglobal.salonpulse.live;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.os.Bundle;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.RelativeSizeSpan;
import android.text.style.SuperscriptSpan;
import android.view.View;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * One home screen tile per Pulse number. Each number has its own provider, switched on and off from Account > Widgets,
 * so a number that's off isn't in the widget list and its tiles go from the home screen.
 */
public abstract class MetricWidget extends AppWidgetProvider {

    enum Visual {
        LINE,
        BARS,
        GAUGE,
        DOTS,
    }

    static final class Metric {

        final String key;
        final String label;
        final String tone;
        final int icon;
        final Visual visual;
        final Class<? extends MetricWidget> provider;

        Metric(String key, String label, String tone, int icon, Visual visual, Class<? extends MetricWidget> provider) {
            this.key = key;
            this.label = label;
            this.tone = tone;
            this.icon = icon;
            this.visual = visual;
            this.provider = provider;
        }
    }

    public static class Revenue extends MetricWidget {}

    public static class AverageTicket extends MetricWidget {}

    public static class RebookingRate extends MetricWidget {}

    public static class NewClientRetention extends MetricWidget {}

    public static class Utilisation extends MetricWidget {}

    public static class RetailPercentage extends MetricWidget {}

    public static class NewClients extends MetricWidget {}

    public static class Cancellations extends MetricWidget {}

    /** The same order as Pulse. */
    static final Metric[] METRICS = {
        new Metric("REVENUE", "Revenue", "blue", R.drawable.ic_metric_revenue, Visual.LINE, Revenue.class),
        new Metric("AVERAGE_TICKET", "Avg ticket", "purple", R.drawable.ic_metric_ticket, Visual.BARS, AverageTicket.class),
        new Metric("REBOOKING_RATE", "Rebooking", "pink", R.drawable.ic_metric_rebooking, Visual.GAUGE, RebookingRate.class),
        new Metric("NEW_CLIENT_RETENTION", "Retention", "indigo", R.drawable.ic_metric_retention, Visual.GAUGE, NewClientRetention.class),
        new Metric("UTILISATION", "Utilisation", "violet", R.drawable.ic_metric_utilisation, Visual.GAUGE, Utilisation.class),
        new Metric("RETAIL_PERCENTAGE", "Retail %", "yellow", R.drawable.ic_metric_retail, Visual.GAUGE, RetailPercentage.class),
        new Metric("NEW_CLIENTS", "New clients", "rose", R.drawable.ic_metric_new_clients, Visual.DOTS, NewClients.class),
        new Metric("CANCELLATIONS", "Cancellations", "amber", R.drawable.ic_metric_cancellations, Visual.DOTS, Cancellations.class),
    };

    static final class Tone {

        final String key;
        final int background;
        /** Marks now, or the goal, on the picture. Yellow tiles get a dark mark. */
        final int accent;

        Tone(String key, int background, int accent) {
            this.key = key;
            this.background = background;
            this.accent = accent;
        }
    }

    /** The defaults only use blue, purple, pink and yellow. The others are there to choose. */
    static final Tone[] TONES = {
        new Tone("blue", R.drawable.tile_bg_blue, Color.parseColor("#FFE24A")),
        new Tone("indigo", R.drawable.tile_bg_indigo, Color.parseColor("#FFE24A")),
        new Tone("purple", R.drawable.tile_bg_purple, Color.parseColor("#FFE24A")),
        new Tone("violet", R.drawable.tile_bg_violet, Color.parseColor("#FFE24A")),
        new Tone("pink", R.drawable.tile_bg_pink, Color.parseColor("#FFE24A")),
        new Tone("rose", R.drawable.tile_bg_rose, Color.parseColor("#FFE24A")),
        new Tone("yellow", R.drawable.tile_bg_yellow, Color.parseColor("#2A1B5E")),
        new Tone("amber", R.drawable.tile_bg_amber, Color.parseColor("#2A1B5E")),
        new Tone("green", R.drawable.tile_bg_green, Color.parseColor("#FFE24A")),
        new Tone("teal", R.drawable.tile_bg_teal, Color.parseColor("#FFE24A")),
        new Tone("red", R.drawable.tile_bg_red, Color.parseColor("#FFE24A")),
        new Tone("slate", R.drawable.tile_bg_slate, Color.parseColor("#FFE24A")),
    };

    /** The colour chosen in Account > Widgets, or the tile's own. */
    static Tone tone(Context context, Metric metric) {
        String chosen = SessionStore.tileColor(context, metric.key);
        Tone fallback = null;
        for (Tone tone : TONES) {
            if (tone.key.equals(chosen)) return tone;
            if (tone.key.equals(metric.tone)) fallback = tone;
        }
        return fallback;
    }

    private static final int WORSE = Color.parseColor("#FF9AAE");
    private static final int VISUAL_W = 600;
    private static final int VISUAL_H = 240;
    /** Drawn at 600 by 240 and stored smaller, so each update stays well inside Android's limit for passing views. */
    private static final float BITMAP_SCALE = 0.6f;

    private Metric metric() {
        for (Metric metric : METRICS) if (metric.provider == getClass()) return metric;
        throw new IllegalStateException("No metric for " + getClass());
    }

    public static Metric metric(String key) {
        for (Metric metric : METRICS) if (metric.key.equals(key)) return metric;
        return null;
    }

    static ComponentName component(Context context, Metric metric) {
        return new ComponentName(context, metric.provider);
    }

    public static boolean isOn(Context context, Metric metric) {
        return context.getPackageManager().getComponentEnabledSetting(component(context, metric)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    /** Off also takes its tiles off the home screen. */
    public static void setOn(Context context, Metric metric, boolean on) {
        context
            .getPackageManager()
            .setComponentEnabledSetting(
                component(context, metric),
                on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP
            );
    }

    public static int placed(Context context, Metric metric) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(component(context, metric)).length;
    }

    /** Whether Android lists the tile yet. It takes a moment after the tile is switched on. */
    static boolean listed(Context context, Metric metric) {
        for (AppWidgetProviderInfo info : AppWidgetManager.getInstance(context).getInstalledProvidersForPackage(context.getPackageName(), null)) {
            if (info.provider.equals(component(context, metric))) return true;
        }
        return false;
    }

    /** Opens Android's "Add to home screen" sheet, showing the tile as it will look. */
    public static boolean requestPin(Context context, Metric metric) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (!manager.isRequestPinAppWidgetSupported()) return false;
        Bundle extras = new Bundle();
        extras.putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, build(context, metric));
        // Some launchers refuse a preview, so it asks again without one.
        return manager.requestPinAppWidget(component(context, metric), extras, null) || manager.requestPinAppWidget(component(context, metric), null, null);
    }

    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (Metric metric : METRICS) {
            int[] ids = manager.getAppWidgetIds(component(context, metric));
            if (ids.length == 0) continue;
            RemoteViews views = build(context, metric);
            for (int id : ids) manager.updateAppWidget(id, views);
        }
    }

    @Override
    public void onEnabled(Context context) {
        RevenueWorker.schedule(context);
        RevenueWorker.refreshNow(context);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews views = build(context, metric());
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    static RemoteViews build(Context context, Metric metric) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_metric);
        Tone tone = tone(context, metric);
        views.setInt(R.id.metric_root, "setBackgroundResource", tone.background);
        views.setImageViewResource(R.id.metric_icon, metric.icon);
        views.setTextViewText(R.id.metric_label, metric.label);
        views.setOnClickPendingIntent(R.id.metric_root, WidgetActions.open(context, WidgetActions.metric(metric.key)));
        views.setOnClickPendingIntent(R.id.metric_open, WidgetActions.open(context, WidgetActions.metric(metric.key)));

        SessionStore.Snapshot snapshot = SessionStore.snapshot(context);
        boolean today = "TODAY".equals(SessionStore.tilePeriod(context));
        JSONObject kpi = find(SessionStore.kpis(context, today), metric.key);
        JSONObject week = today ? find(SessionStore.kpis(context, false), metric.key) : kpi;
        Double value = number(kpi, "value");

        if (!snapshot.signedIn || value == null) {
            views.setTextViewText(R.id.metric_sub, !snapshot.signedIn ? "Sign in to Spark Pulse" : today ? "No data today yet" : "No data this week yet");
            views.setTextViewText(R.id.metric_value, "—");
            views.setViewVisibility(R.id.metric_note, View.GONE);
            views.setImageViewBitmap(R.id.metric_visual, visual(metric, tone.accent, week, null, null, today));
            return views;
        }

        String unit = kpi.optString("unit", "COUNT");
        Double previous = number(kpi, "previousValue");
        // A weekly goal says nothing about one day, except for rates.
        Double target = today && !"PERCENT".equals(unit) ? null : number(kpi, "target");
        views.setTextViewText(R.id.metric_sub, change(unit, value, previous, today));
        views.setTextViewText(R.id.metric_value, big(unit, value, snapshot.currency));
        if (target != null && metric.visual != Visual.LINE && metric.visual != Visual.BARS) {
            views.setViewVisibility(R.id.metric_note, View.VISIBLE);
            String goal = plain(unit, target, snapshot.currency);
            views.setTextViewText(R.id.metric_note, kpi.optBoolean("higherIsBetter", true) ? "of " + goal + " goal" : "goal: under " + goal);
        } else {
            views.setViewVisibility(R.id.metric_note, View.GONE);
        }
        views.setImageViewBitmap(R.id.metric_visual, visual(metric, tone.accent, week, value, metric.key.equals("CANCELLATIONS") ? previous : target, today));
        return views;
    }

    private static JSONObject find(String kpis, String key) {
        if (kpis == null) return null;
        try {
            JSONArray list = new JSONArray(kpis);
            for (int i = 0; i < list.length(); i++) {
                JSONObject kpi = list.getJSONObject(i);
                if (key.equals(kpi.optString("key"))) return kpi;
            }
        } catch (JSONException e) {
            return null;
        }
        return null;
    }

    private static Double number(JSONObject kpi, String field) {
        return kpi == null || kpi.isNull(field) || !kpi.has(field) ? null : kpi.optDouble(field);
    }

    /** "+8% on last week", or "+4 pts on yesterday" for rates. */
    static String change(String unit, double value, Double previous, boolean today) {
        String against = today ? " on yesterday" : " on last week";
        if (previous == null) return today ? "Today" : "This week";
        if ("PERCENT".equals(unit)) {
            double pts = value - previous;
            return String.format(Locale.US, "%s%.1f pts", pts >= 0 ? "+" : "−", Math.abs(pts)) + against;
        }
        if (previous == 0) return today ? "Today" : "This week";
        double pct = (value - previous) / previous * 100;
        return String.format(Locale.US, "%s%.0f%%", pct >= 0 ? "+" : "−", Math.abs(pct)) + against;
    }

    /** "$21,940" with the symbol and the part after the comma or point raised and small, as on the example tiles. */
    static CharSequence big(String unit, double value, String currency) {
        String prefix = "";
        String main;
        String tail;
        if ("PERCENT".equals(unit)) {
            String fixed = String.format(Locale.US, "%.1f", value);
            main = fixed.substring(0, fixed.indexOf('.'));
            tail = fixed.substring(fixed.indexOf('.')) + "%";
        } else {
            if ("CURRENCY".equals(unit)) prefix = symbol(currency);
            long whole = Math.round(value);
            if ("CURRENCY".equals(unit) && value < 1000) {
                String fixed = String.format(Locale.US, "%.2f", value);
                main = fixed.substring(0, fixed.indexOf('.'));
                tail = fixed.substring(fixed.indexOf('.'));
            } else if (whole >= 1000) {
                main = NumberFormat.getIntegerInstance(Locale.US).format(whole / 1000);
                tail = String.format(Locale.US, ",%03d", whole % 1000);
            } else {
                main = Long.toString(whole);
                tail = "";
            }
        }
        SpannableStringBuilder text = new SpannableStringBuilder();
        raised(text, prefix);
        text.append(main);
        raised(text, tail);
        return text;
    }

    private static void raised(SpannableStringBuilder text, String part) {
        if (part.isEmpty()) return;
        int start = text.length();
        text.append(part);
        text.setSpan(new RelativeSizeSpan(0.42f), start, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        text.setSpan(new SuperscriptSpan(), start, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    }

    static String plain(String unit, double value, String currency) {
        if ("PERCENT".equals(unit)) return String.format(Locale.US, "%.0f%%", value);
        String number = NumberFormat.getIntegerInstance(Locale.US).format(Math.round(value));
        return "CURRENCY".equals(unit) ? symbol(currency) + number : number;
    }

    private static String symbol(String currency) {
        try {
            return Currency.getInstance(currency == null ? "USD" : currency).getSymbol(Locale.US);
        } catch (IllegalArgumentException e) {
            return currency + " ";
        }
    }

    /** Each day's value this week, null for days still to come. */
    private static List<Double> days(JSONObject week) {
        List<Double> values = new ArrayList<>();
        JSONArray trend = week == null ? null : week.optJSONArray("trend");
        if (trend == null) return values;
        for (int i = 0; i < trend.length(); i++) {
            JSONObject point = trend.optJSONObject(i);
            values.add(point == null || point.isNull("value") ? null : point.optDouble("value"));
        }
        return values;
    }

    /**
     * The picture in the middle of the tile. Yellow always marks now: today's day, or the goal on a gauge.
     *
     * @param second the goal, or for cancellations the last period's count.
     */
    static Bitmap visual(Metric metric, int now, JSONObject week, Double value, Double second, boolean today) {
        Bitmap bitmap = Bitmap.createBitmap(Math.round(VISUAL_W * BITMAP_SCALE), Math.round(VISUAL_H * BITMAP_SCALE), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        canvas.scale(BITMAP_SCALE, BITMAP_SCALE);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        switch (metric.visual) {
            case LINE:
                line(canvas, paint, days(week), now);
                break;
            case BARS:
                bars(canvas, paint, days(week), now);
                break;
            case GAUGE:
                gauge(canvas, paint, value, second, now);
                break;
            case DOTS:
                dots(canvas, paint, value, second, metric.key.equals("CANCELLATIONS"));
                break;
        }
        return bitmap;
    }

    private static int lastKnown(List<Double> values) {
        for (int i = values.size() - 1; i >= 0; i--) if (values.get(i) != null) return i;
        return -1;
    }

    private static double max(List<Double> values) {
        double max = 0;
        for (Double v : values) if (v != null) max = Math.max(max, v);
        return max;
    }

    private static void line(Canvas canvas, Paint paint, List<Double> values, int now) {
        float rulerTop = VISUAL_H - 44;
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setColor(Color.argb(120, 255, 255, 255));
        paint.setStrokeWidth(3);
        for (float x = 8; x < VISUAL_W; x += 14) canvas.drawLine(x, rulerTop + 18, x, VISUAL_H - 6, paint);

        int last = lastKnown(values);
        if (last < 0) return;
        double max = max(values);
        float step = values.size() > 1 ? (VISUAL_W - 16f) / (values.size() - 1) : 0;
        Path path = new Path();
        float prevX = 0;
        float prevY = 0;
        float nowX = 8;
        for (int i = 0; i <= last; i++) {
            double v = values.get(i) == null ? 0 : values.get(i);
            float x = 8 + step * i;
            float y = (float) (rulerTop - 10 - (max > 0 ? v / max : 0) * (rulerTop - 40));
            if (i == 0) path.moveTo(x, y);
            else path.cubicTo((prevX + x) / 2, prevY, (prevX + x) / 2, y, x, y);
            prevX = x;
            prevY = y;
            nowX = x;
        }
        paint.setColor(Color.WHITE);
        paint.setStrokeWidth(5);
        canvas.drawPath(path, paint);
        paint.setColor(now);
        paint.setStrokeWidth(7);
        canvas.drawLine(nowX, prevY + 10, nowX, VISUAL_H - 4, paint);
    }

    private static void bars(Canvas canvas, Paint paint, List<Double> values, int now) {
        if (values.isEmpty()) return;
        int last = lastKnown(values);
        double max = max(values);
        float slot = (float) VISUAL_W / values.size();
        float width = Math.min(34, slot * 0.42f);
        paint.setStyle(Paint.Style.FILL);
        for (int i = 0; i < values.size(); i++) {
            Double v = values.get(i);
            float height = v == null || max <= 0 ? 8 : (float) Math.max(8, v / max * (VISUAL_H - 20));
            float x = slot * i + (slot - width) / 2;
            paint.setColor(i == last ? now : v == null ? Color.argb(70, 255, 255, 255) : Color.argb(235, 255, 255, 255));
            canvas.drawRoundRect(new RectF(x, VISUAL_H - height, x + width, VISUAL_H), width / 2, width / 2, paint);
        }
    }

    private static void gauge(Canvas canvas, Paint paint, Double value, Double goal, int now) {
        float cx = VISUAL_W / 2f;
        float cy = VISUAL_H + 10;
        float radius = VISUAL_H - 24;
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStyle(Paint.Style.STROKE);
        paint.setColor(Color.argb(110, 255, 255, 255));
        paint.setStrokeWidth(3);
        for (int i = 0; i <= 60; i++) {
            double angle = Math.PI + Math.PI * i / 60;
            float inner = radius + 10;
            float outer = radius + (i % 5 == 0 ? 24 : 18);
            canvas.drawLine(cx + (float) Math.cos(angle) * inner, cy + (float) Math.sin(angle) * inner, cx + (float) Math.cos(angle) * outer, cy + (float) Math.sin(angle) * outer, paint);
        }
        RectF arc = new RectF(cx - radius, cy - radius, cx + radius, cy + radius);
        paint.setStrokeWidth(12);
        paint.setColor(Color.argb(60, 255, 255, 255));
        canvas.drawArc(arc, 180, 180, false, paint);
        if (value != null) {
            paint.setColor(Color.WHITE);
            canvas.drawArc(arc, 180, (float) (Math.max(0, Math.min(100, value)) / 100 * 180), false, paint);
        }
        if (goal != null) {
            double angle = Math.PI + Math.PI * Math.max(0, Math.min(100, goal)) / 100;
            paint.setColor(now);
            paint.setStrokeWidth(8);
            canvas.drawLine(cx + (float) Math.cos(angle) * (radius - 16), cy + (float) Math.sin(angle) * (radius - 16), cx + (float) Math.cos(angle) * (radius + 26), cy + (float) Math.sin(angle) * (radius + 26), paint);
        }
    }

    /** One dot each, up to 70. For new clients the empty dots count up to the goal; for cancellations, to last time. */
    private static void dots(Canvas canvas, Paint paint, Double value, Double second, boolean lowerIsBetter) {
        int cols = 14;
        int rows = 5;
        double biggest = Math.max(value == null ? 0 : value, second == null ? 0 : second);
        double per = Math.max(1, Math.ceil(biggest / (cols * rows)));
        int filled = value == null ? 0 : (int) Math.round(value / per);
        int other = second == null ? 0 : (int) Math.round(second / per);
        float gap = (float) VISUAL_W / cols;
        float radius = Math.min(gap, (float) VISUAL_H / rows) * 0.32f;
        paint.setStyle(Paint.Style.FILL);
        for (int i = 0; i < cols * rows; i++) {
            float x = gap * (i % cols) + gap / 2;
            float y = (float) VISUAL_H / rows * (i / cols) + (float) VISUAL_H / rows / 2;
            if (i < filled) paint.setColor(lowerIsBetter && i >= other && other > 0 ? WORSE : Color.WHITE);
            else if (i < other) paint.setColor(Color.argb(lowerIsBetter ? 90 : 110, 255, 255, 255));
            else paint.setColor(Color.argb(28, 255, 255, 255));
            canvas.drawCircle(x, y, radius, paint);
        }
    }
}
