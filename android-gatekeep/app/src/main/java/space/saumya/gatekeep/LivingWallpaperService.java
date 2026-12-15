package space.saumya.gatekeep;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.wallpaper.WallpaperService;
import android.text.TextPaint;
import android.text.TextUtils;
import android.view.SurfaceHolder;

import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;

/** No playback metadata or access token is restored after process death. */
public final class LivingWallpaperService extends WallpaperService {
    static long expires;
    private static final Set<Scene> scenes = new HashSet<>();
    private static String title = "", artist = "", artworkKey = "";
    private static int base, accent, revision;
    private static Bitmap cover;
    private static boolean playing, lite;

    static void clear() {
        expires = 0;
        title = artist = artworkKey = "";
        cover = null;
        revision++;
        for (Scene scene : scenes) scene.refresh();
    }

    private static int color(String value, int fallback) {
        try { return Color.parseColor(value) | 0xff000000; }
        catch (IllegalArgumentException e) { return fallback; }
    }

    static void update(JSONObject song, ExecutorService worker, Activity activity) {
        title = song.optString("title");
        artist = song.optString("artist");
        playing = song.optBoolean("playing");
        lite = song.optBoolean("lite");
        base = color(song.optString("base"), 0xff50578c);
        accent = color(song.optString("accent"), 0xffe6d6ba);
        String url = song.optString("cover"), video = song.optString("video");
        String key = url + "|" + video;
        if (!key.equals(artworkKey)) {
            artworkKey = key;
            cover = null;
            int request = ++revision;
            worker.execute(() -> {
                Bitmap result = CoverArt.load(url, video);
                activity.runOnUiThread(() -> {
                    if (request != revision || SystemClock.elapsedRealtime() >= expires) return;
                    cover = result;
                    for (Scene scene : scenes) scene.refresh();
                });
            });
        }
        for (Scene scene : scenes) scene.refresh();
    }

    @Override public Engine onCreateEngine() { return new Scene(); }

    private final class Scene extends Engine {
        private final Handler handler = new Handler(Looper.getMainLooper());
        private final Runnable next = this::refresh;
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        private final TextPaint text = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        private boolean visible;
        private BitmapShader disc;
        private RadialGradient glow;
        private int width, height;
        private float phase;

        @Override public void onCreate(SurfaceHolder holder) {
            super.onCreate(holder);
            scenes.add(this);
        }

        @Override public void onVisibilityChanged(boolean active) {
            visible = active;
            refresh();
        }

        @Override public void onSurfaceChanged(SurfaceHolder holder, int format, int w, int h) {
            width = w;
            if (height != h) disc = null;
            height = h;
            refresh();
        }

        @Override public void onSurfaceDestroyed(SurfaceHolder holder) {
            visible = false;
            handler.removeCallbacks(next);
            super.onSurfaceDestroyed(holder);
        }

        @Override public void onDestroy() {
            scenes.remove(this);
            handler.removeCallbacks(next);
            super.onDestroy();
        }

        private int cachedRevision = -1, cachedWidth, cachedBase;
        private Bitmap cachedCover;

        void refresh() {
            handler.removeCallbacks(next);
            boolean allowed = SystemClock.elapsedRealtime() < expires && !title.isEmpty();
            if (!allowed || cachedRevision != revision || cachedWidth != width || cachedCover != cover || cachedBase != base) {
                disc = null;
                glow = null;
                cachedCover = allowed ? cover : null;
                cachedRevision = revision;
                cachedWidth = width;
                cachedBase = base;
            }
            SurfaceHolder holder = getSurfaceHolder();
            if (!visible || !holder.getSurface().isValid() || width == 0 || height == 0) return;
            Canvas canvas = null;
            try {
                canvas = holder.lockCanvas();
                if (canvas != null) {
                    canvas.drawColor(0xff08090e);
                    if (allowed) drawSong(canvas);
                }
            } finally {
                if (canvas != null) holder.unlockCanvasAndPost(canvas);
            }
            if (allowed && playing && !lite) handler.postDelayed(next, 42);
        }

        private void drawSong(Canvas canvas) {
            float unit = Math.min(width, height);
            float x = width * .5f, y = height * .52f, radius = unit * .186f;
            if (playing && !lite) phase = SystemClock.elapsedRealtime() % 120000 * (float) Math.PI / 60000;
            float drift = (float) Math.sin(phase * 6);
            if (glow == null) glow = new RadialGradient(0, 0, unit * .92f, base, 0x0008090e, Shader.TileMode.CLAMP);
            canvas.save();
            canvas.translate(x + unit * .12f * drift, y - unit * .08f);
            paint.setShader(glow);
            paint.setAlpha(152);
            canvas.drawCircle(0, 0, unit, paint);
            paint.setShader(null);
            canvas.restore();
            paint.setColor(accent);
            for (int i = 1; i <= 55; i++) {
                paint.setAlpha(95 + (int)(65 * Math.sin(phase * 13 + i)));
                float px = width * ((i * 173 % 101) / 101f) + drift * unit * .018f;
                float py = height * ((i * 239 % 103) / 103f) + unit * .024f * (float)Math.cos(i + phase * 4);
                canvas.drawCircle(px, py, unit * (.001f + i % 3 * .0007f), paint);
            }
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(unit * .0015f);
            paint.setAlpha(134);
            canvas.drawCircle(x, y, radius + unit * (.03f + .015f * drift), paint);
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(0xff171922);
            if (cover != null) {
                if (disc == null) {
                    disc = new BitmapShader(cover, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
                    Matrix matrix = new Matrix();
                    float scale = radius * 2 / Math.min(cover.getWidth(), cover.getHeight());
                    matrix.setScale(scale, scale);
                    matrix.postTranslate(x - cover.getWidth() * scale / 2, y - cover.getHeight() * scale / 2);
                    disc.setLocalMatrix(matrix);
                }
                paint.setShader(disc);
            }
            canvas.drawCircle(x, y, radius, paint);
            paint.setShader(null);
            if (cover == null) {
                paint.setColor(accent);
                canvas.drawCircle(x, y, radius * .26f, paint);
            }
            text.setTextAlign(Paint.Align.CENTER);
            text.setShadowLayer(8, 0, 2, Color.BLACK);
            text.setColor(Color.WHITE);
            text.setTextSize(unit * .046f);
            text.setFakeBoldText(true);
            canvas.drawText(TextUtils.ellipsize(title, text, unit * .82f, TextUtils.TruncateAt.END).toString(),
                    x, y + unit * .31f, text);
            text.setTextSize(unit * .034f);
            text.setFakeBoldText(false);
            text.setAlpha(205);
            canvas.drawText(TextUtils.ellipsize(artist, text, unit * .8f, TextUtils.TruncateAt.END).toString(),
                    x, y + unit * .366f, text);
        }
    }
}
