package space.saumya.gatekeep;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;

final class AppUpdate {
    private final Activity activity;
    private File pending;
    private boolean busy;
    boolean visible;

    AppUpdate(Activity activity) { this.activity = activity; }

    static boolean matches(Uri uri) {
        return uri.toString().matches("https://gatekeep[.]saumya[.]space/downloads/Gatekeep-[0-9]+[.][0-9]+[.][0-9]+[.]apk");
    }

    void begin(Uri uri) {
        if (busy || !visible || !matches(uri)) return;
        busy = true;
        toast("Preparing Gatekeep update…");
        new Thread(() -> {
            try {
                File apk = download(uri);
                verify(apk);
                activity.runOnUiThread(() -> {
                    busy = false;
                    if (activity.isDestroyed() || activity.isFinishing()) return;
                    pending = apk;
                    if (visible) install(true);
                });
            } catch (Exception error) {
                activity.runOnUiThread(() -> {
                    busy = false;
                    toast("Could not verify the update. Try again later.");
                });
            }
        }, "gatekeep-update").start();
    }

    private File download(Uri uri) throws Exception {
        File folder = new File(activity.getCacheDir(), "updates");
        if (!folder.isDirectory() && !folder.mkdirs()) throw new java.io.IOException();
        File apk = new File(folder, "Gatekeep.apk");
        HttpsURLConnection connection = (HttpsURLConnection) new URL(uri.toString()).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(10000);
        connection.setReadTimeout(20000);
        try {
            if (connection.getResponseCode() != 200) throw new java.io.IOException();
            try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
                byte[] buffer = new byte[32768];
                int count, total = 0;
                while ((count = in.read(buffer)) != -1) {
                    total += count;
                    if (total > 32 * 1024 * 1024) throw new java.io.IOException();
                    out.write(buffer, 0, count);
                }
            }
            return apk;
        } finally {
            connection.disconnect();
        }
    }

    @SuppressWarnings("deprecation")
    private void verify(File apk) throws Exception {
        PackageManager pm = activity.getPackageManager();
        PackageInfo current = pm.getPackageInfo(activity.getPackageName(), PackageManager.GET_SIGNATURES);
        PackageInfo next = pm.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNATURES);
        if (next == null || !current.packageName.equals(next.packageName)
                || next.versionCode <= current.versionCode || next.signatures == null
                || next.signatures.length != 1 || !Arrays.equals(current.signatures, next.signatures)) {
            throw new SecurityException();
        }
    }

    void resume() {
        visible = true;
        if (pending != null) install(!waitingForPermission);
    }

    private boolean waitingForPermission;

    private void install(boolean askPermission) {
        waitingForPermission = false;
        try {
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                if (askPermission) {
                    waitingForPermission = true;
                    toast("Allow Gatekeep to install its update, then return.");
                    activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + activity.getPackageName())));
                } else {
                    pending = null;
                    toast("Update cancelled.");
                }
                return;
            }
            Uri source = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", pending);
            pending = null;
            activity.startActivity(new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(source, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (RuntimeException error) {
            pending = null;
            toast("Open gatekeep.saumya.space in your browser to update.");
        }
    }

    private void toast(String text) {
        Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
    }
}
