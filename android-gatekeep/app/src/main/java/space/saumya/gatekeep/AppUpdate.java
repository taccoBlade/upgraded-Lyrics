package space.saumya.gatekeep;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;

final class AppUpdate {
    private final Activity activity;
    boolean visible;

    AppUpdate(Activity activity) { this.activity = activity; }

    static boolean matches(Uri uri) {
        return uri.toString().matches("https://gatekeep[.]saumya[.]space/downloads/Gatekeep-[0-9]+[.][0-9]+[.][0-9]+[.]apk");
    }

    void begin(Uri uri) {
        if (!visible || !matches(uri)) return;
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (RuntimeException error) {
            Toast.makeText(activity, "Open gatekeep.saumya.space in your browser to update.", Toast.LENGTH_LONG).show();
        }
    }

    void resume() {
        visible = true;
    }
}
