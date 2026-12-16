package space.saumya.gatekeep;

import android.Manifest;
import android.app.Activity;
import android.app.WallpaperManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Base64;

import androidx.core.content.FileProvider;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

/** Messages are accepted only from Gatekeep's HTTPS top-level document. */
final class CreativeBridge {
    static final int SAVE = 733;
    static final int REQ_RECORD_AUDIO = 734;

    private final Activity activity;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable timeout = () -> {
        lock();
        notifyWeb("locked");
    };
    private int generation;
    private long expires;
    private JavaScriptReplyProxy channel;
    private ByteArrayOutputStream video;
    private String mime;
    private boolean share;
    private File lastShare;

    CreativeBridge(Activity activity) { this.activity = activity; }

    private static boolean verify(String token) {
        if (!token.matches("[a-zA-Z0-9_.-]{20,8192}")) return false;
        HttpsURLConnection connection = null;
        try {
            URL url = new URL(GatekeepActivity.ORIGIN + "/api/owner/creative");
            connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(6000);
            connection.setReadTimeout(6000);
            connection.setRequestProperty("Authorization", "Bearer " + token);
            return connection.getResponseCode() == 204 &&
                    "v1".equals(connection.getHeaderField("X-Gatekeep-Creative"));
        } catch (Exception e) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void notifyWeb(String message) {
        if (channel != null && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            channel.postMessage(message);
        }
    }

    private void authorize(String token) {
        final int attempt = ++generation;
        worker.execute(() -> {
            boolean verified = verify(token);
            activity.runOnUiThread(() -> {
                if (attempt != generation) return;
                if (!verified) {
                    lock();
                    notifyWeb("locked");
                    return;
                }
                expires = SystemClock.elapsedRealtime() + 180_000;
                handler.removeCallbacks(timeout);
                handler.postDelayed(timeout, 180_000);
                notifyWeb("verified");
            });
        });
    }

    private ComponentName component() { return new ComponentName(activity, LivingWallpaperService.class); }

    private boolean enabled() {
        return activity.getPackageManager().getComponentEnabledSetting(component()) ==
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    private void enable(boolean active) {
        if (!active) LivingWallpaperService.refreshAll();
        if (active == enabled()) return;
        activity.getPackageManager().setComponentEnabledSetting(component(),
                active ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP);
    }

    /** Locks owner Cinema credentials without blanking an active Living Wallpaper playback session. */
    void lock() {
        handler.removeCallbacks(timeout);
        generation++;
        expires = 0;
        video = null;
        if (lastShare != null) {
            lastShare.delete();
            lastShare = null;
        }
    }

    void close() {
        lock();
        LivingState.clearSession(activity, false);
        channel = null;
        worker.shutdownNow();
    }

    void onPermissionResult(int requestCode, int[] grantResults) {
        if (requestCode != REQ_RECORD_AUDIO) return;
        boolean granted = grantResults != null && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        LivingState.setProFftEnabled(activity, granted);
        notifyWeb(granted ? "fft:enabled" : "fft:denied");
        LivingWallpaperService.refreshAll();
    }

    void handle(String raw, JavaScriptReplyProxy reply) {
        if (raw == null || raw.length() > 150_000 || worker.isShutdown()) return;
        channel = reply;
        try {
            JSONObject data = new JSONObject(raw);
            String action = data.getString("action");
            if ("logout".equals(action)) {
                lock();
                LivingState.clearSession(activity, true);
                enable(false);
                return;
            }
            if ("lock".equals(action)) {
                lock();
                return;
            }
            if ("authorize".equals(action)) {
                authorize(data.getString("token"));
                return;
            }

            // Wallpaper, widget snapshot, and live clock actions (tied to PlaybackService.running, no 180s expiry wipe)
            switch (action) {
                case "visual":
                case "track":
                    LivingState.updateFromSnapshot(activity, data);
                    LivingWallpaperService.refreshAll();
                    if (GatekeepWidgetProvider.hasAnyWidgets(activity)) {
                        GatekeepWidgetProvider.syncIfInteractive(activity);
                    }
                    PlaybackService.rescheduleWidgetLyrics();
                    return;
                case "clock":
                    LivingState.updateClock(data);
                    LivingWallpaperService.refreshAll();
                    if (GatekeepWidgetProvider.hasAnyWidgets(activity)) {
                        GatekeepWidgetProvider.syncIfInteractive(activity);
                    }
                    PlaybackService.rescheduleWidgetLyrics();
                    return;
                case "preview":
                    enable(true);
                    LivingWallpaperService.refreshAll();
                    activity.startActivity(new Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
                            .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, component()));
                    return;
                case "disable":
                    enable(false);
                    LivingWallpaperService.refreshAll();
                    notifyWeb("Live wallpaper turned off.");
                    return;
                case "prefs":
                    if (data.has("doubleTapAction")) {
                        LivingState.setDoubleTapAction(activity, data.optString("doubleTapAction", "play_pause"));
                    }
                    if (data.has("proFft")) {
                        if (data.optBoolean("proFft", false)) {
                            if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                                LivingState.setProFftEnabled(activity, true);
                                notifyWeb("fft:enabled");
                                LivingWallpaperService.refreshAll();
                            } else {
                                activity.requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, REQ_RECORD_AUDIO);
                            }
                        } else {
                            LivingState.setProFftEnabled(activity, false);
                            notifyWeb("fft:disabled");
                            LivingWallpaperService.refreshAll();
                        }
                    } else if (data.optBoolean("query", false)) {
                        boolean activeFft = LivingState.isProFftEnabled(activity)
                                && activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
                        notifyWeb("prefs:" + LivingState.getDoubleTapAction(activity) + ":" + (activeFft ? "1" : "0"));
                    }
                    return;
                default:
                    break;
            }

            // Owner Cinema video export strictly requires active verified owner session
            if (SystemClock.elapsedRealtime() >= expires) {
                lock();
                notifyWeb("locked");
                return;
            }
            switch (action) {
                case "begin":
                    mime = data.getString("mime");
                    if (!"video/mp4".equals(mime) && !"video/webm".equals(mime)) throw new IllegalArgumentException();
                    share = data.getBoolean("share");
                    video = new ByteArrayOutputStream();
                    break;
                case "chunk":
                    if (video == null) return;
                    byte[] bytes = Base64.decode(data.getString("data"), Base64.NO_WRAP);
                    if (bytes.length + video.size() > 24 * 1024 * 1024) throw new IllegalArgumentException();
                    video.write(bytes);
                    break;
                case "finish":
                    if (video != null && video.size() > 0) finish();
                    break;
                default:
                    break;
            }
        } catch (Exception error) {
            video = null;
            notifyWeb("Android could not complete this action.");
        }
    }

    private void finish() throws Exception {
        String suffix = "video/mp4".equals(mime) ? ".mp4" : ".webm";
        if (!share) {
            activity.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
                    .putExtra(Intent.EXTRA_TITLE, "Gatekeep-Cinema" + suffix), SAVE);
            return;
        }
        File folder = new File(activity.getCacheDir(), "cinema");
        if (!folder.isDirectory() && !folder.mkdir()) throw new java.io.IOException();
        if (lastShare != null) lastShare.delete();
        lastShare = File.createTempFile("Gatekeep-", suffix, folder);
        try (FileOutputStream out = new FileOutputStream(lastShare)) { video.writeTo(out); }
        video = null;
        Uri content = FileProvider.getUriForFile(activity, "space.saumya.gatekeep.updates", lastShare);
        Intent send = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, content)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        activity.startActivity(Intent.createChooser(send, "Share clip"));
    }

    void saved(int result, Intent data) {
        ByteArrayOutputStream clip = video;
        video = null;
        if (result != Activity.RESULT_OK || data == null || data.getData() == null || clip == null) return;
        if (SystemClock.elapsedRealtime() >= expires) { notifyWeb("Session expired. Try saving again."); return; }
        worker.execute(() -> {
            try (OutputStream out = activity.getContentResolver().openOutputStream(data.getData())) {
                if (out == null) throw new java.io.IOException();
                clip.writeTo(out);
            } catch (Exception e) {
                activity.runOnUiThread(() -> notifyWeb("Could not save this clip."));
                return;
            }
            activity.runOnUiThread(() -> notifyWeb("Clip saved."));
        });
    }
}
