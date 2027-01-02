package com.sparkproglobal.salonpulse.live;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.content.ContextCompat;
import java.util.HashMap;
import java.util.Map;

/** The home screen widget: this week's revenue and its change, with Call Stella and Text Stella. */
public class RevenueWidget extends AppWidgetProvider {

    /** Narrower than this, it shows the 2x2 layout with icon buttons. */
    private static final int SMALL_BELOW_DP = 220;

    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, RevenueWidget.class));
        for (int id : ids) draw(context, manager, id);
    }

    @Override
    public void onEnabled(Context context) {
        RevenueWorker.schedule(context);
        RevenueWorker.refreshNow(context);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) draw(context, manager, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        draw(context, manager, id);
    }

    private static void draw(Context context, AppWidgetManager manager, int id) {
        SessionStore.Snapshot snapshot = SessionStore.snapshot(context);
        RemoteViews views;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Map<SizeF, RemoteViews> sizes = new HashMap<>();
            sizes.put(new SizeF(110, 110), build(context, snapshot, true));
            sizes.put(new SizeF(SMALL_BELOW_DP, 110), build(context, snapshot, false));
            views = new RemoteViews(sizes);
        } else {
            int width = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
            views = build(context, snapshot, width < SMALL_BELOW_DP);
        }
        manager.updateAppWidget(id, views);
    }

    private static RemoteViews build(Context context, SessionStore.Snapshot snapshot, boolean small) {
        RemoteViews views = new RemoteViews(context.getPackageName(), small ? R.layout.widget_revenue_small : R.layout.widget_revenue);
        views.setOnClickPendingIntent(R.id.widget_root, WidgetActions.open(context, WidgetActions.PULSE));
        views.setOnClickPendingIntent(R.id.widget_call, WidgetActions.open(context, WidgetActions.CALL));
        views.setOnClickPendingIntent(R.id.widget_chat, WidgetActions.open(context, WidgetActions.CHAT));

        String empty = Surfaces.emptyText(snapshot);
        if (empty != null) {
            views.setTextViewText(R.id.widget_amount, empty);
            views.setTextViewTextSize(R.id.widget_amount, android.util.TypedValue.COMPLEX_UNIT_SP, small ? 14 : 18);
            views.setViewVisibility(R.id.widget_change, View.GONE);
            if (!small) {
                views.setTextViewText(R.id.widget_detail, "Tap to open Spark Pulse");
                views.setTextViewText(R.id.widget_updated, snapshot.signedIn ? Surfaces.updated(context, snapshot.updatedAt) : "");
            }
            return views;
        }

        views.setTextViewText(R.id.widget_amount, Surfaces.amount(snapshot.currency, snapshot.weekRevenue));
        views.setTextViewTextSize(R.id.widget_amount, android.util.TypedValue.COMPLEX_UNIT_SP, small ? 19 : 26);
        String change = Surfaces.change(snapshot.weekChangePct);
        if (change == null) {
            views.setViewVisibility(R.id.widget_change, View.GONE);
        } else {
            views.setViewVisibility(R.id.widget_change, View.VISIBLE);
            views.setTextViewText(R.id.widget_change, change);
            int color = snapshot.weekChangePct < 0 ? R.color.spark_pink_light : R.color.spark_gold_light;
            views.setTextColor(R.id.widget_change, ContextCompat.getColor(context, color));
        }
        if (!small) {
            views.setTextViewText(R.id.widget_detail, Surfaces.detail(snapshot));
            views.setTextViewText(R.id.widget_updated, Surfaces.updated(context, snapshot.updatedAt));
            String insight = Surfaces.insight(context);
            views.setViewVisibility(R.id.widget_insight_row, insight == null ? View.GONE : View.VISIBLE);
            views.setTextViewText(R.id.widget_insight, insight == null ? "" : insight);
        }
        return views;
    }
}
