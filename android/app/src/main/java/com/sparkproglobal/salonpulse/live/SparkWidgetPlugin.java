package com.sparkproglobal.salonpulse.live;

import android.Manifest;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The web app's side of the home screen widget and the pinned notification: it hands over the session and the numbers
 * on screen, refreshes tokens through here, and hears which Stella button was tapped.
 */
@CapacitorPlugin(name = "SparkWidget", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class SparkWidgetPlugin extends Plugin {

    private static String launchAction;
    private final ExecutorService background = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        String action = WidgetActions.take(getActivity().getIntent());
        if (action != null) launchAction = action;
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String action = WidgetActions.take(intent);
        if (action == null) return;
        if (hasListeners("widgetAction")) {
            JSObject data = new JSObject();
            data.put("action", action);
            notifyListeners("widgetAction", data);
        } else {
            launchAction = action;
        }
    }

    private Context context() {
        return getContext().getApplicationContext();
    }

    @PluginMethod
    public void takeLaunchAction(PluginCall call) {
        JSObject result = new JSObject();
        result.put("action", launchAction);
        launchAction = null;
        call.resolve(result);
    }

    @PluginMethod
    public void setSession(PluginCall call) {
        String accessToken = call.getString("accessToken");
        String refreshToken = call.getString("refreshToken");
        if (accessToken == null || refreshToken == null) {
            call.reject("Both tokens are needed.");
            return;
        }
        SessionStore.saveTokens(context(), new SessionStore.Tokens(accessToken, refreshToken), call.getString("apiBase"));
        RevenueWorker.schedule(context());
        call.resolve();
    }

    @PluginMethod
    public void getSession(PluginCall call) {
        SessionStore.Tokens tokens = SessionStore.tokens(context());
        JSObject result = new JSObject();
        if (tokens != null) {
            result.put("accessToken", tokens.accessToken);
            result.put("refreshToken", tokens.refreshToken);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void clearSession(PluginCall call) {
        SessionStore.clear(context());
        RevenueWorker.cancel(context());
        Surfaces.update(context());
        call.resolve();
    }

    @PluginMethod
    public void setBranch(PluginCall call) {
        String branchId = call.getString("branchId");
        boolean changed = branchId != null && !branchId.equals(SessionStore.branchId(context()));
        SessionStore.saveBranch(context(), branchId, call.getString("currency"));
        if (changed) RevenueWorker.refreshNow(context());
        call.resolve();
    }

    /** Resolves `{ accessToken, refreshToken }`, or `{ signedOut: true }` when the API refused. Rejects when offline. */
    @PluginMethod
    public void refreshTokens(PluginCall call) {
        background.execute(() -> {
            JSObject result = new JSObject();
            try {
                SessionStore.Tokens tokens = SessionStore.refresh(context());
                result.put("accessToken", tokens.accessToken);
                result.put("refreshToken", tokens.refreshToken);
                call.resolve(result);
            } catch (SessionStore.SignedOutException e) {
                Surfaces.update(context());
                result.put("signedOut", true);
                call.resolve(result);
            } catch (IOException e) {
                call.reject("Salon Pulse couldn't be reached.");
            }
        });
    }

    @PluginMethod
    public void pushSnapshot(PluginCall call) {
        SessionStore.saveSnapshot(
            context(),
            call.getDouble("weekRevenue"),
            call.getDouble("weekChangePct"),
            call.getDouble("todayRevenue"),
            call.getString("currency"),
            Boolean.TRUE.equals(call.getBoolean("sample", false))
        );
        SessionStore.saveKpis(context(), call.getString("weekKpis"), null);
        Surfaces.update(context());
        call.resolve();
    }

    @PluginMethod
    public void refreshNow(PluginCall call) {
        if (SessionStore.tokens(context()) != null) RevenueWorker.refreshNow(context());
        call.resolve();
    }

    @PluginMethod
    public void getSettings(PluginCall call) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context());
        JSObject result = new JSObject();
        result.put("notificationOn", SessionStore.notificationOn(context()) && notificationsAllowed());
        result.put("canPin", manager.isRequestPinAppWidgetSupported());
        result.put("widgets", manager.getAppWidgetIds(new ComponentName(context(), RevenueWidget.class)).length);
        SessionStore.Snapshot snapshot = SessionStore.snapshot(context());
        String empty = Surfaces.emptyText(snapshot);
        if (empty != null) result.put("headline", empty);
        else {
            result.put("amount", Surfaces.amount(snapshot.currency, snapshot.weekRevenue));
            result.put("change", Surfaces.change(snapshot.weekChangePct));
            result.put("down", snapshot.weekChangePct != null && snapshot.weekChangePct < 0);
        }
        result.put("detail", Surfaces.detail(snapshot));
        result.put("updated", Surfaces.updated(context(), snapshot.updatedAt));
        result.put("insight", Surfaces.insight(context()));
        call.resolve(result);
    }

    @PluginMethod
    public void setNotificationOn(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        if (on && !notificationsAllowed()) {
            requestPermissionForAlias("notifications", call, "notificationPermission");
            return;
        }
        applyNotification(call, on);
    }

    @PermissionCallback
    private void notificationPermission(PluginCall call) {
        applyNotification(call, getPermissionState("notifications") == PermissionState.GRANTED);
    }

    private void applyNotification(PluginCall call, boolean on) {
        SessionStore.setNotificationOn(context(), on);
        Surfaces.update(context());
        if (on) RevenueWorker.schedule(context());
        JSObject result = new JSObject();
        result.put("notificationOn", on);
        call.resolve(result);
    }

    private boolean notificationsAllowed() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || ContextCompat.checkSelfPermission(context(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void getMetricWidgets(PluginCall call) {
        JSArray list = new JSArray();
        for (MetricWidget.Metric metric : MetricWidget.METRICS) {
            JSObject item = new JSObject();
            item.put("key", metric.key);
            item.put("on", MetricWidget.isOn(context(), metric));
            item.put("placed", MetricWidget.placed(context(), metric));
            item.put("color", MetricWidget.tone(context(), metric).key);
            list.put(item);
        }
        JSObject result = new JSObject();
        result.put("metrics", list);
        result.put("period", SessionStore.tilePeriod(context()));
        result.put("weekKpis", SessionStore.kpis(context(), false));
        result.put("todayKpis", SessionStore.kpis(context(), true));
        result.put("currency", SessionStore.snapshot(context()).currency);
        call.resolve(result);
    }

    /** On puts the number in the widget list and offers to add its tile. Off takes its tiles away. */
    @PluginMethod
    public void setMetricWidget(PluginCall call) {
        MetricWidget.Metric metric = MetricWidget.metric(call.getString("key", ""));
        if (metric == null) {
            call.reject("Unknown number.");
            return;
        }
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        MetricWidget.setOn(context(), metric, on);
        JSObject result = new JSObject();
        result.put("on", on);
        if (!on) {
            call.resolve(result);
            return;
        }
        Handler handler = new Handler(Looper.getMainLooper());
        long started = SystemClock.uptimeMillis();
        handler.post(new Runnable() {
            @Override
            public void run() {
                boolean listed = MetricWidget.listed(context(), metric);
                if (!listed && SystemClock.uptimeMillis() - started < 5000) {
                    handler.postDelayed(this, 250);
                    return;
                }
                // The launcher reloads the app's widgets when a tile is switched on, and drops a request made during it.
                handler.postDelayed(() -> {
                    boolean asked = MetricWidget.requestPin(context(), metric);
                    Log.d("SparkWidget", "Asked to add " + metric.key + ": " + asked);
                    result.put("asked", asked);
                    call.resolve(result);
                }, 1500);
            }
        });
    }

    @PluginMethod
    public void setTileColor(PluginCall call) {
        MetricWidget.Metric metric = MetricWidget.metric(call.getString("key", ""));
        String color = call.getString("color");
        boolean known = false;
        for (MetricWidget.Tone tone : MetricWidget.TONES) known |= tone.key.equals(color);
        if (metric == null || !known) {
            call.reject("Unknown number or colour.");
            return;
        }
        SessionStore.setTileColor(context(), metric.key, color);
        MetricWidget.updateAll(context());
        call.resolve();
    }

    @PluginMethod
    public void setTilePeriod(PluginCall call) {
        SessionStore.setTilePeriod(context(), call.getString("period", "WEEK"));
        MetricWidget.updateAll(context());
        call.resolve();
    }

    @PluginMethod
    public void requestPinWidget(PluginCall call) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context());
        boolean asked = manager.isRequestPinAppWidgetSupported() && manager.requestPinAppWidget(new ComponentName(context(), RevenueWidget.class), null, null);
        JSObject result = new JSObject();
        result.put("asked", asked);
        call.resolve(result);
    }
}
