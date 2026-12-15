package space.saumya.gatekeep;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.ThumbnailUtils;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;

final class CoverArt {
    private static final String[] DOMAINS = {
            "mzstatic.com", "saavncdn.com", "scdn.co", "googleusercontent.com", "ytimg.com", "ggpht.com"
    };

    static Bitmap load(String cover, String video) {
        Bitmap artwork = read(cover);
        if (artwork == null && video != null && video.matches("[a-zA-Z0-9_-]{11}")) {
            artwork = read("https://i.ytimg.com/vi/" + video + "/hqdefault.jpg");
        }
        return artwork;
    }

    private static Bitmap read(String source) {
        if (source == null || source.isEmpty() || Thread.currentThread().isInterrupted()) return null;
        HttpsURLConnection connection = null;
        try {
            URL url = new URL(source);
            if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null
                    || (url.getPort() != -1 && url.getPort() != 443)) return null;
            String host = url.getHost().toLowerCase(Locale.ROOT);
            boolean allowed = false;
            for (String domain : DOMAINS) {
                if (host.equals(domain) || host.endsWith("." + domain)) allowed = true;
            }
            if (!allowed) return null;
            connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(4500);
            connection.setReadTimeout(5000);
            if (connection.getResponseCode() != 200) return null;
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (InputStream input = connection.getInputStream()) {
                byte[] buffer = new byte[16384];
                int n;
                while ((n = input.read(buffer)) >= 0) {
                    if (Thread.currentThread().isInterrupted() || bytes.size() + n > 3 * 1024 * 1024) return null;
                    bytes.write(buffer, 0, n);
                }
            }
            byte[] data = bytes.toByteArray();
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(data, 0, data.length, opts);
            if (opts.outWidth < 1 || opts.outHeight < 1) return null;
            opts.inJustDecodeBounds = false;
            opts.inSampleSize = 1;
            while (Math.max(opts.outWidth, opts.outHeight) / opts.inSampleSize > 900) opts.inSampleSize *= 2;
            Bitmap image = BitmapFactory.decodeByteArray(data, 0, data.length, opts);
            return image == null ? null : ThumbnailUtils.extractThumbnail(image, 384, 384);
        } catch (Exception ignored) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
