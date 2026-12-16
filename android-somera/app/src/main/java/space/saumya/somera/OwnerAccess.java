package space.saumya.somera;

import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.security.keystore.*;
import android.util.Base64;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.concurrent.Executors;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/** Only a device-bound Somera ticket is stored. The browser retains the account session. */
final class OwnerAccess {
    interface Callback { void result(boolean allowed); }
    private static final String ORIGIN = "https://gatekeep.saumya.space";
    private static final String KEY = "somera-pair-v1";
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final java.util.concurrent.ExecutorService network = Executors.newSingleThreadExecutor();
    private static final List<Callback> waiting = new ArrayList<>();
    private static long until;
    private static int epoch, pairingRequest;
    private static boolean checking;
    static boolean ready() { return SystemClock.elapsedRealtime() < until; }
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("owner", 0); }
    static boolean enrolled(Context c) { return prefs(c).contains("sealed"); }
    private static String b64(byte[] data) {
        return Base64.encodeToString(data, Base64.NO_PADDING | Base64.NO_WRAP | Base64.URL_SAFE);
    }
    private static byte[] decode(String text) { return Base64.decode(text, Base64.URL_SAFE); }
    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY)) return (SecretKey) store.getKey(KEY, null);
        KeyGenerator gen = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    private static String seal(String value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        return b64(cipher.getIV()) + "." + b64(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)));
    }
    private static String open(String box) throws Exception {
        String[] parts = box.split("\\.", 2);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, decode(parts[0])));
        return new String(cipher.doFinal(decode(parts[1])), StandardCharsets.UTF_8);
    }
    static Uri begin(Context c) throws Exception {
        pairingRequest++;
        byte[] random = new byte[32];
        new SecureRandom().nextBytes(random);
        String proof = b64(random);
        String challenge = b64(MessageDigest.getInstance("SHA-256").digest(proof.getBytes(StandardCharsets.US_ASCII)));
        prefs(c).edit().putString("pending", seal(proof)).putLong("started", System.currentTimeMillis()).apply();
        return Uri.parse(ORIGIN + "/somera/pair#" + challenge);
    }
    static void accept(Context c, Uri uri, Callback callback) {
        if (!"somera-owner".equals(uri.getScheme()) || !"paired".equals(uri.getHost()) || !"/return".equals(uri.getPath()) ||
                uri.getFragment() == null || !uri.getFragment().matches("[0-9]{10}\\.[a-zA-Z0-9_-]{43}")) { callback.result(false); return; }
        try {
            long age = System.currentTimeMillis() - prefs(c).getLong("started", 0);
            if (age < 0 || age > 600000) throw new IllegalArgumentException();
            String proof = open(prefs(c).getString("pending", ""));
            String data = new JSONObject().put("action","verify").put("proof",proof).put("grant",uri.getFragment()).toString();
            int attempt = epoch, request = pairingRequest;
            network.execute(() -> {
                int seconds = verify(data);
                main.post(() -> {
                    if (attempt != epoch || request != pairingRequest || seconds <= 0) { callback.result(false); return; }
                    try {
                        prefs(c).edit().putString("sealed", seal(data)).remove("pending").apply();
                        until = SystemClock.elapsedRealtime() + Math.min(seconds, 300) * 1000L;
                        pairingRequest++;
                        component(c, true);
                        callback.result(true);
                    } catch (Exception error) { callback.result(false); }
                });
            });
        } catch (Exception error) { callback.result(false); }
    }
    static org.json.JSONArray library(Context c) throws Exception {
        String box = prefs(c).getString("sealed", "");
        String body = new JSONObject(open(box)).put("action","library").toString();
        return request(body, 512 * 1024).getJSONArray("tracks");
    }

    private static int verify(String body) {
        try { return request(body, 4096).getInt("seconds"); }
        catch (Exception error) { return 0; }
    }

    private static JSONObject request(String body, int limit) throws Exception {
        HttpsURLConnection conn = null;
        try {
            conn = (HttpsURLConnection)new URL(ORIGIN + "/api/owner/somera").openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(5000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type","application/json");
            try (OutputStream out = conn.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); }
            if (conn.getResponseCode() != 200) throw new IOException("Request declined");
            try (BufferedReader in = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                char[] buf = new char[1024];
                StringBuilder result = new StringBuilder();
                int n;
                while ((n = in.read(buf)) != -1) { result.append(buf, 0, n); if (result.length() > limit) throw new IOException(); }
                return new JSONObject(result.toString());
            }
        } finally { if (conn != null) conn.disconnect(); }
    }
    static void check(Context c, Callback callback) {
        if (ready()) { callback.result(true); return; }
        if (!enrolled(c)) { callback.result(false); return; }
        waiting.add(callback);
        if (checking) return;
        checking = true;
        String box = prefs(c).getString("sealed", "");
        int attempt = epoch;
        network.execute(() -> {
            int seconds;
            try { seconds = verify(open(box)); } catch (Exception ignored) { seconds = 0; }
            final int remaining = seconds;
            main.post(() -> {
                if (attempt != epoch) return;
                until = SystemClock.elapsedRealtime() + Math.min(Math.max(0,remaining),300) * 1000L;
                checking = false;
                List<Callback> callbacks = new ArrayList<>(waiting);
                waiting.clear();
                for (Callback cb : callbacks) cb.result(ready());
            });
        });
    }
    private static void component(Context c, boolean enabled) {
        c.getPackageManager().setComponentEnabledSetting(new ComponentName(c,CarLibrary.class),
            enabled ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP);
    }
    static void forget(Context c) {
        epoch++;
        until = 0;
        checking = false;
        List<Callback> callbacks = new ArrayList<>(waiting);
        waiting.clear();
        for (Callback cb : callbacks) cb.result(false);
        prefs(c).edit().clear().apply();
        c.stopService(new Intent(c,CarLibrary.class));
        component(c,false);
    }
}
