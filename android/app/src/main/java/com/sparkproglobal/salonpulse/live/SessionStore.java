package com.sparkproglobal.salonpulse.live;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the widget and the pinned notification need while the app is closed: the sign-in tokens, the branch, and the
 * last revenue they showed. The tokens are encrypted with a key that never leaves the Android Keystore.
 *
 * The API swaps the refresh token on every refresh, so in the app only this class refreshes. The web app asks it to,
 * and so does the background worker, one at a time.
 */
public final class SessionStore {

    public static final String LIVE_API = "https://pulse-api.sparkprosalon.com";

    private static final String PREFS = "spark_widget";
    private static final String KEY_ALIAS = "spark_widget_tokens";
    private static final int TIMEOUT_MS = 15_000;

    public static final class Tokens {
        public final String accessToken;
        public final String refreshToken;

        Tokens(String accessToken, String refreshToken) {
            this.accessToken = accessToken;
            this.refreshToken = refreshToken;
        }
    }

    /** The last numbers shown, and whether there is anyone signed in to show them to. */
    public static final class Snapshot {
        public final Double weekRevenue;
        public final Double weekChangePct;
        public final Double todayRevenue;
        public final String currency;
        public final long updatedAt;
        public final boolean signedIn;
        public final boolean sample;

        Snapshot(Double weekRevenue, Double weekChangePct, Double todayRevenue, String currency, long updatedAt, boolean signedIn, boolean sample) {
            this.weekRevenue = weekRevenue;
            this.weekChangePct = weekChangePct;
            this.todayRevenue = todayRevenue;
            this.currency = currency;
            this.updatedAt = updatedAt;
            this.signedIn = signedIn;
            this.sample = sample;
        }
    }

    /** The API said no, so whoever asked has to sign in again. */
    public static final class SignedOutException extends Exception {}

    public static final class Response {
        public final int status;
        public final String body;

        Response(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private SessionStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static synchronized void saveTokens(Context context, Tokens tokens, String apiBase) {
        prefs(context)
            .edit()
            .putString("access", encrypt(tokens.accessToken))
            .putString("refresh", encrypt(tokens.refreshToken))
            .putString("apiBase", apiBase == null || apiBase.isEmpty() ? LIVE_API : apiBase)
            .putBoolean("signedIn", true)
            .putBoolean("sample", false)
            .apply();
    }

    public static synchronized Tokens tokens(Context context) {
        SharedPreferences prefs = prefs(context);
        String access = decrypt(prefs.getString("access", null));
        String refresh = decrypt(prefs.getString("refresh", null));
        return access != null && refresh != null ? new Tokens(access, refresh) : null;
    }

    /** Signed out: the tokens and the numbers go, so nobody else's revenue stays on the home screen. */
    public static synchronized void clear(Context context) {
        prefs(context)
            .edit()
            .remove("access")
            .remove("refresh")
            .remove("branchId")
            .remove("weekRevenue")
            .remove("weekChangePct")
            .remove("todayRevenue")
            .remove("updatedAt")
            .remove("weekKpis")
            .remove("todayKpis")
            .putBoolean("signedIn", false)
            .putBoolean("sample", false)
            .apply();
    }

    public static String apiBase(Context context) {
        return prefs(context).getString("apiBase", LIVE_API);
    }

    public static void saveBranch(Context context, String branchId, String currency) {
        SharedPreferences.Editor editor = prefs(context).edit();
        if (branchId == null) editor.remove("branchId");
        else editor.putString("branchId", branchId);
        if (currency != null) editor.putString("currency", currency);
        editor.apply();
    }

    public static String branchId(Context context) {
        return prefs(context).getString("branchId", null);
    }

    public static void saveSnapshot(Context context, Double weekRevenue, Double weekChangePct, Double todayRevenue, String currency, boolean sample) {
        SharedPreferences.Editor editor = prefs(context).edit();
        putNumber(editor, "weekRevenue", weekRevenue);
        putNumber(editor, "weekChangePct", weekChangePct);
        // The app's own screens only know the week, so they leave today's number as the worker last saw it.
        if (todayRevenue != null || sample) putNumber(editor, "todayRevenue", todayRevenue);
        if (currency != null) editor.putString("currency", currency);
        editor.putLong("updatedAt", System.currentTimeMillis());
        if (sample) editor.putBoolean("sample", true).putBoolean("signedIn", true);
        editor.apply();
    }

    public static Snapshot snapshot(Context context) {
        SharedPreferences prefs = prefs(context);
        return new Snapshot(
            number(prefs, "weekRevenue"),
            number(prefs, "weekChangePct"),
            number(prefs, "todayRevenue"),
            prefs.getString("currency", "USD"),
            prefs.getLong("updatedAt", 0),
            prefs.getBoolean("signedIn", false),
            prefs.getBoolean("sample", false)
        );
    }

    /** Every metric from `/kpis/dashboard`, as the API sent them, for the metric tiles. Either may be null. */
    public static void saveKpis(Context context, String weekKpis, String todayKpis) {
        SharedPreferences.Editor editor = prefs(context).edit();
        if (weekKpis != null) editor.putString("weekKpis", weekKpis);
        if (todayKpis != null) editor.putString("todayKpis", todayKpis);
        editor.apply();
    }

    public static String kpis(Context context, boolean today) {
        return prefs(context).getString(today ? "todayKpis" : "weekKpis", null);
    }

    /** The colour chosen for a tile, or null for its own. Kept when signing out, like the other settings. */
    public static String tileColor(Context context, String key) {
        return prefs(context).getString("tileColor." + key, null);
    }

    public static void setTileColor(Context context, String key, String color) {
        prefs(context).edit().putString("tileColor." + key, color).apply();
    }

    /** What the metric tiles compare: "WEEK" for this week against last week, "TODAY" for today against yesterday. */
    public static String tilePeriod(Context context) {
        return prefs(context).getString("tilePeriod", "WEEK");
    }

    public static void setTilePeriod(Context context, String period) {
        prefs(context).edit().putString("tilePeriod", "TODAY".equals(period) ? "TODAY" : "WEEK").apply();
    }

    public static boolean notificationOn(Context context) {
        return prefs(context).getBoolean("notificationOn", false);
    }

    public static void setNotificationOn(Context context, boolean on) {
        prefs(context).edit().putBoolean("notificationOn", on).apply();
    }

    private static void putNumber(SharedPreferences.Editor editor, String key, Double value) {
        if (value == null) editor.remove(key);
        else editor.putString(key, Double.toString(value));
    }

    private static Double number(SharedPreferences prefs, String key) {
        String text = prefs.getString(key, null);
        if (text == null) return null;
        try {
            return Double.parseDouble(text);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * Trades the refresh token for new tokens. Callers that arrive together wait their turn, and each uses whatever
     * the one before it saved.
     *
     * @throws SignedOutException the API refused the refresh token.
     * @throws IOException the API couldn't be reached or failed, so the tokens are kept for next time.
     */
    public static synchronized Tokens refresh(Context context) throws SignedOutException, IOException {
        Tokens current = tokens(context);
        if (current == null) throw new SignedOutException();
        JSONObject body = new JSONObject();
        try {
            body.put("refreshToken", current.refreshToken);
        } catch (JSONException e) {
            throw new IOException(e);
        }
        Response response = request("POST", apiBase(context) + "/api/v1/auth/refresh", null, body.toString());
        if (response.status >= 500) throw new IOException("Refresh failed with " + response.status);
        if (response.status < 200 || response.status >= 300) {
            clear(context);
            throw new SignedOutException();
        }
        try {
            JSONObject data = new JSONObject(response.body).getJSONObject("data");
            Tokens next = new Tokens(data.getString("accessToken"), data.getString("refreshToken"));
            saveTokens(context, next, apiBase(context));
            return next;
        } catch (JSONException e) {
            throw new IOException(e);
        }
    }

    public static Response request(String method, String url, String accessToken, String body) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        try {
            connection.setRequestMethod(method);
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setRequestProperty("Accept", "application/json");
            if (accessToken != null) connection.setRequestProperty("Authorization", "Bearer " + accessToken);
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(body.getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            InputStream in = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            return new Response(status, in == null ? "" : read(in));
        } finally {
            connection.disconnect();
        }
    }

    private static String read(InputStream in) throws IOException {
        try (InputStream stream = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = stream.read(buffer)) != -1) out.write(buffer, 0, count);
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY_ALIAS)) return ((KeyStore.SecretKeyEntry) store.getEntry(KEY_ALIAS, null)).getSecretKey();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(
            new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        );
        return generator.generateKey();
    }

    private static String encrypt(String text) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = cipher.getIV();
            byte[] sealed = cipher.doFinal(text.getBytes(StandardCharsets.UTF_8));
            byte[] out = new byte[1 + iv.length + sealed.length];
            out[0] = (byte) iv.length;
            System.arraycopy(iv, 0, out, 1, iv.length);
            System.arraycopy(sealed, 0, out, 1 + iv.length, sealed.length);
            return Base64.encodeToString(out, Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }

    private static String decrypt(String stored) {
        if (stored == null) return null;
        try {
            byte[] in = Base64.decode(stored, Base64.NO_WRAP);
            int ivLength = in[0];
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, in, 1, ivLength));
            byte[] plain = cipher.doFinal(in, 1 + ivLength, in.length - 1 - ivLength);
            return new String(plain, StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }
}
