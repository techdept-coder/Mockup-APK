package com.sparkproglobal.salonpulse.live;

import android.content.Context;
import android.net.Uri;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Fetches this week's and today's revenue about every 30 minutes, so the widget and the notification stay current
 * while the app is closed. It asks for the same dates as Pulse's This week, so the two agree.
 */
public class RevenueWorker extends Worker {

    private static final String PERIODIC = "spark-revenue";
    private static final String NOW = "spark-revenue-now";

    public RevenueWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    private static Constraints online() {
        return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    }

    public static void schedule(Context context) {
        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(RevenueWorker.class, 30, TimeUnit.MINUTES).setConstraints(online()).build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request);
    }

    public static void refreshNow(Context context) {
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(RevenueWorker.class).setConstraints(online()).build();
        WorkManager.getInstance(context).enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE, request);
    }

    public static void cancel(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC);
        WorkManager.getInstance(context).cancelUniqueWork(NOW);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        SessionStore.Tokens tokens = SessionStore.tokens(context);
        if (tokens == null) {
            Surfaces.update(context);
            return Result.success();
        }
        // Pulse counts days in UTC, so the widget does too.
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        iso.setTimeZone(TimeZone.getTimeZone("UTC"));
        Calendar day = Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.US);
        String today = iso.format(day.getTime());
        int sinceMonday = (day.get(Calendar.DAY_OF_WEEK) + 5) % 7;
        day.add(Calendar.DAY_OF_MONTH, -sinceMonday);
        String monday = iso.format(day.getTime());
        day.add(Calendar.DAY_OF_MONTH, 6);
        String sunday = iso.format(day.getTime());

        try {
            JSONObject week = dashboard(context, monday, sunday);
            JSONObject todays = dashboard(context, today, today);
            Double weekValue = revenueOf(week, "value");
            Double weekBefore = revenueOf(week, "previousValue");
            Double change = weekValue != null && weekBefore != null && weekBefore > 0 ? (weekValue - weekBefore) / weekBefore * 100 : null;
            SessionStore.saveSnapshot(context, weekValue, change, revenueOf(todays, "value"), week.optString("currency", null), false);
            SessionStore.saveKpis(context, week.getJSONArray("kpis").toString(), todays.getJSONArray("kpis").toString());
        } catch (SessionStore.SignedOutException e) {
            // The tokens are already gone. The widget now asks to sign in.
        } catch (IOException | JSONException e) {
            // Offline or a bad answer: the last numbers stay, with the time they were fetched.
        }
        Surfaces.update(context);
        return Result.success();
    }

    private JSONObject dashboard(Context context, String from, String to) throws IOException, JSONException, SessionStore.SignedOutException {
        Uri.Builder url = Uri.parse(SessionStore.apiBase(context) + "/api/v1/kpis/dashboard")
            .buildUpon()
            .appendQueryParameter("from", from)
            .appendQueryParameter("to", to)
            .appendQueryParameter("compareTo", "PREVIOUS");
        String branchId = SessionStore.branchId(context);
        if (branchId != null) url.appendQueryParameter("branchId", branchId);
        SessionStore.Tokens tokens = SessionStore.tokens(context);
        if (tokens == null) throw new SessionStore.SignedOutException();
        SessionStore.Response response = SessionStore.request("GET", url.toString(), tokens.accessToken, null);
        if (response.status == 401) response = SessionStore.request("GET", url.toString(), SessionStore.refresh(context).accessToken, null);
        if (response.status < 200 || response.status >= 300) throw new IOException("Dashboard answered " + response.status);
        return new JSONObject(response.body).getJSONObject("data");
    }

    private static Double revenueOf(JSONObject dashboard, String field) throws JSONException {
        JSONArray kpis = dashboard.getJSONArray("kpis");
        for (int i = 0; i < kpis.length(); i++) {
            JSONObject kpi = kpis.getJSONObject(i);
            if ("REVENUE".equals(kpi.optString("key")) && !kpi.isNull(field)) return kpi.getDouble(field);
        }
        return null;
    }
}
