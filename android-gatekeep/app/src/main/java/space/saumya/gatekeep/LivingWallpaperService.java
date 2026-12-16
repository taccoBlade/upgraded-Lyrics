package space.saumya.gatekeep;

import android.Manifest;
import android.app.WallpaperManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.media.audiofx.Visualizer;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.wallpaper.WallpaperService;
import android.text.TextPaint;
import android.text.TextUtils;
import android.view.SurfaceHolder;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Live audio-reactive (deterministic Beat-Grid + synced word-level lyrics + optional Pro FFT)
 * wallpaper service. No playback metadata or access token is restored after process death.
 */
public final class LivingWallpaperService extends WallpaperService {
    private static final Set<Scene> scenes = new HashSet<>();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    static void refreshAll() {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            for (Scene scene : new ArrayList<>(scenes)) scene.refresh();
        } else {
            MAIN.post(() -> {
                for (Scene scene : new ArrayList<>(scenes)) scene.refresh();
            });
        }
    }

    @Override
    public Engine onCreateEngine() {
        return new Scene();
    }

    private static final class WordBox {
        final LivingState.LyricWord word;
        final float x;
        final float y;
        final float width;

        WordBox(LivingState.LyricWord word, float x, float y, float width) {
            this.word = word;
            this.x = x;
            this.y = y;
            this.width = width;
        }
    }

    private final class Scene extends Engine {
        private final Handler handler = new Handler(Looper.getMainLooper());
        private final Runnable next = this::refresh;
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        private final TextPaint text = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        private final Path stemPath = new Path();
        private final Path petalPath = new Path();
        private final RectF ovalTmp = new RectF();
        private final float[] fftBands = new float[16];

        private boolean visible;
        private BitmapShader disc;
        private RadialGradient glow;
        private int width, height;
        private int cachedRev = -1, cachedCoverRev = -1, cachedWidth = -1, cachedHeight = -1, cachedBase = -1;
        private String cachedTheme = "";
        private Bitmap cachedCover;
        private LinearGradient cachedOverworldSky;
        private Typeface cachedBaseFace, cachedBoldFace, cachedNormalFace;
        private String cachedFontTheme = "";
        private long lastDrawElapsedMs = 0L;

        // Parallax & gestures
        private float targetOffsetX = 0f;
        private float smoothOffsetX = 0f;
        private long lastTapMs = 0L;
        private float lastTapX = 0f, lastTapY = 0f;
        private float lastDiscX = 0f, lastDiscY = 0f, lastDiscR = 0f;
        private long peekUntilMs = 0L;
        private long hintUntilMs = 0L;
        private String statusHint = "";
        private Runnable pendingSingleTap;

        // Smooth lyric transition state
        private int lastLineIdx = -99;
        private long lineTransitionStartMs = 0L;
        private float smoothKick = 0f;

        // Optional Pro FFT
        private Visualizer visualizer;
        private byte[] fftBuffer;

        @Override
        public void onCreate(SurfaceHolder holder) {
            super.onCreate(holder);
            scenes.add(this);
        }

        @Override
        public void onVisibilityChanged(boolean active) {
            visible = active;
            if (!active) {
                handler.removeCallbacks(next);
                cancelPendingTap();
                releaseVisualizer();
                return;
            }
            syncVisualizer();
            refresh();
        }

        @Override
        public void onSurfaceChanged(SurfaceHolder holder, int format, int w, int h) {
            width = w;
            if (height != h) disc = null;
            height = h;
            refresh();
        }

        @Override
        public void onOffsetsChanged(float xOffset, float yOffset, float xOffsetStep, float yOffsetStep, int xPixelOffset, int yPixelOffset) {
            targetOffsetX = Math.max(-0.5f, Math.min(0.5f, xOffset - 0.5f));
            if (!visible || LivingState.liteMode) return;
            long now = SystemClock.elapsedRealtime();
            if (!LivingState.playing || (now - lastDrawElapsedMs) >= 24L) {
                refresh();
            }
        }

        @Override
        public Bundle onCommand(String action, int x, int y, int z, Bundle extras, boolean resultRequested) {
            if (WallpaperManager.COMMAND_TAP.equals(action)) {
                handleTap(x, y);
            }
            return super.onCommand(action, x, y, z, extras, resultRequested);
        }

        @Override
        public void onSurfaceDestroyed(SurfaceHolder holder) {
            visible = false;
            handler.removeCallbacks(next);
            cancelPendingTap();
            releaseVisualizer();
            super.onSurfaceDestroyed(holder);
        }

        @Override
        public void onDestroy() {
            scenes.remove(this);
            handler.removeCallbacks(next);
            cancelPendingTap();
            releaseVisualizer();
            super.onDestroy();
        }

        private void cancelPendingTap() {
            if (pendingSingleTap != null) {
                handler.removeCallbacks(pendingSingleTap);
                pendingSingleTap = null;
            }
        }

        private void handleTap(int x, int y) {
            if (!LivingState.isSessionAllowed()) return;
            String doubleTapMode = LivingState.getDoubleTapAction(LivingWallpaperService.this);
            if ("off".equals(doubleTapMode)) {
                cancelPendingTap();
                lastTapMs = 0L;
                executeSingleTap(x, y);
                return;
            }
            long now = SystemClock.elapsedRealtime();
            float unit = Math.min(width, height);
            float dist = (float) Math.hypot(x - lastTapX, y - lastTapY);
            if (pendingSingleTap != null && (now - lastTapMs) <= 250L && dist <= Math.max(80f, unit * 0.16f)) {
                cancelPendingTap();
                lastTapMs = 0L;
                executeDoubleTap();
                return;
            }
            lastTapMs = now;
            lastTapX = x;
            lastTapY = y;
            cancelPendingTap();
            pendingSingleTap = () -> {
                pendingSingleTap = null;
                executeSingleTap(x, y);
            };
            handler.postDelayed(pendingSingleTap, 250L);
        }

        private void executeSingleTap(int x, int y) {
            if (!LivingState.isSessionAllowed()) return;
            float distToDisc = (float) Math.hypot(x - lastDiscX, y - lastDiscY);
            if (lastDiscR > 0f && distToDisc <= lastDiscR * 1.45f) {
                if (!LivingState.nextTitle.isEmpty()) {
                    peekUntilMs = SystemClock.elapsedRealtime() + 3600L;
                } else {
                    statusHint = "End of queue";
                    hintUntilMs = SystemClock.elapsedRealtime() + 1600L;
                }
            } else if (LivingState.hasLyrics()) {
                boolean shown = LivingState.toggleLyricsVisible(LivingWallpaperService.this);
                statusHint = shown ? "Lyrics on" : "Lyrics hidden";
                hintUntilMs = SystemClock.elapsedRealtime() + 1400L;
            } else {
                statusHint = "No synced lyrics";
                hintUntilMs = SystemClock.elapsedRealtime() + 1400L;
            }
            refresh();
        }

        private void executeDoubleTap() {
            if (!PlaybackService.running) return;
            String mode = LivingState.getDoubleTapAction(LivingWallpaperService.this);
            if ("off".equals(mode)) return;
            String cmd = "next".equals(mode) ? "next" : (LivingState.playing ? "pause" : "play");
            try {
                startService(new Intent(LivingWallpaperService.this, PlaybackService.class).putExtra("control", cmd));
            } catch (IllegalStateException ignored) {
                // Service may have just stopped.
            }
        }

        private void syncVisualizer() {
            boolean want = visible
                    && LivingState.isProFftEnabled(LivingWallpaperService.this)
                    && LivingState.isSessionAllowed()
                    && LivingState.playing
                    && !LivingState.liteMode
                    && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
            if (!want) {
                releaseVisualizer();
                return;
            }
            if (visualizer != null) return;
            try {
                Visualizer vis = new Visualizer(0);
                int[] sizes = Visualizer.getCaptureSizeRange();
                int minSize = sizes.length >= 1 && sizes[0] > 0 ? sizes[0] : 128;
                int maxSize = sizes.length >= 2 && sizes[1] >= minSize ? sizes[1] : Math.max(minSize, 256);
                int target = Math.max(minSize, Math.min(256, maxSize));
                int cap = Integer.highestOneBit(target);
                if (cap < minSize) cap = minSize;
                vis.setCaptureSize(cap);
                vis.setEnabled(true);
                visualizer = vis;
                fftBuffer = new byte[cap];
            } catch (Throwable ignored) {
                releaseVisualizer();
            }
        }

        private void releaseVisualizer() {
            if (visualizer != null) {
                try {
                    visualizer.setEnabled(false);
                } catch (Throwable ignored) {}
                try {
                    visualizer.release();
                } catch (Throwable ignored) {}
                visualizer = null;
                fftBuffer = null;
            }
            for (int i = 0; i < fftBands.length; i++) fftBands[i] = 0f;
        }

        private void sampleFft() {
            if (visualizer == null || fftBuffer == null) return;
            try {
                if (visualizer.getFft(fftBuffer) != Visualizer.SUCCESS) return;
                int bins = Math.min(fftBands.length, (fftBuffer.length / 2) - 1);
                for (int i = 0; i < bins; i++) {
                    int idx = (i + 1) * 2;
                    float re = fftBuffer[idx];
                    float im = fftBuffer[idx + 1];
                    float mag = (float) Math.hypot(re, im) / 128f;
                    float target = Math.max(0f, Math.min(1f, mag * 1.4f));
                    fftBands[i] = fftBands[i] * 0.6f + target * 0.4f;
                }
            } catch (Throwable ignored) {
                releaseVisualizer();
            }
        }

        void refresh() {
            handler.removeCallbacks(next);
            boolean allowed = isPreview() ? LivingState.isPreviewAllowed() : LivingState.isSessionAllowed();
            int base = LivingState.palette[2];
            String theme = LivingState.themeId == null ? "constellation" : LivingState.themeId;

            if (!allowed || cachedRev != LivingState.revision || cachedCoverRev != LivingState.coverRevision
                    || cachedWidth != width || cachedHeight != height || cachedCover != LivingState.coverBitmap
                    || cachedBase != base || !cachedTheme.equals(theme)) {
                disc = null;
                glow = null;
                if (cachedWidth != width || cachedHeight != height) {
                    cachedOverworldSky = null;
                }
                cachedCover = allowed ? LivingState.coverBitmap : null;
                cachedRev = LivingState.revision;
                cachedCoverRev = LivingState.coverRevision;
                cachedWidth = width;
                cachedHeight = height;
                cachedBase = base;
                cachedTheme = theme;
            }

            syncVisualizer();

            SurfaceHolder holder = getSurfaceHolder();
            if (!visible || !holder.getSurface().isValid() || width <= 0 || height <= 0) return;

            lastDrawElapsedMs = SystemClock.elapsedRealtime();
            Canvas canvas = null;
            try {
                canvas = holder.lockCanvas();
                if (canvas != null) {
                    if (allowed) {
                        drawSong(canvas, theme);
                    } else {
                        drawIdle(canvas, theme);
                    }
                }
            } catch (IllegalArgumentException | IllegalStateException ignored) {
                // Surface destroyed concurrently.
            } finally {
                if (canvas != null) {
                    try {
                        holder.unlockCanvasAndPost(canvas);
                    } catch (IllegalArgumentException | IllegalStateException ignored) {}
                }
            }

            if (!visible || !allowed) return;

            long rtNow = SystemClock.elapsedRealtime();
            long overlayExpiryDelay = -1L;
            long overlayUntil = Math.max(peekUntilMs, hintUntilMs);
            if (overlayUntil > rtNow) {
                overlayExpiryDelay = (overlayUntil - rtNow) + 32L;
            }

            if (!LivingState.playing) {
                if (!LivingState.liteMode && Math.abs(targetOffsetX - smoothOffsetX) > 0.004f) {
                    handler.postDelayed(next, 33L);
                } else if (overlayExpiryDelay > 0L) {
                    handler.postDelayed(next, Math.min(overlayExpiryDelay, 5000L));
                }
                return;
            }

            if (LivingState.liteMode) {
                long lyricNow = LivingState.currentLyricPositionMs();
                long delay = LivingState.nextLyricTransitionDelayMs(lyricNow);
                if (overlayExpiryDelay > 0L && (delay <= 0L || overlayExpiryDelay < delay)) {
                    delay = overlayExpiryDelay;
                }
                if (delay > 0L) {
                    handler.postDelayed(next, Math.min(delay, 30_000L));
                }
            } else {
                handler.postDelayed(next, 33L);
            }
        }

        private void drawIdle(Canvas canvas, String theme) {
            int bg = "void".equals(theme) ? 0xff000000 : 0xff08090e;
            canvas.drawColor(bg);
            if (!isPreview()) return;
            float unit = Math.min(width, height);
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(0xffe6d6ba);
            for (int i = 1; i <= 24; i++) {
                paint.setAlpha(45 + (i * 13) % 65);
                float px = width * ((i * 173 % 101) / 101f);
                float py = height * ((i * 239 % 103) / 103f);
                canvas.drawCircle(px, py, unit * 0.0018f, paint);
            }
            text.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.BOLD));
            text.setTextAlign(Paint.Align.CENTER);
            text.setColor(Color.WHITE);
            text.setAlpha(220);
            text.setTextSize(unit * 0.044f);
            text.setShadowLayer(8, 0, 2, Color.BLACK);
            canvas.drawText("GATEKEEP.", width * 0.5f, height * 0.48f, text);
            text.setTypeface(Typeface.DEFAULT);
            text.setAlpha(155);
            text.setTextSize(unit * 0.032f);
            canvas.drawText("Play a song to sync live wallpaper", width * 0.5f, height * 0.525f, text);
        }

        private void ensureThemeFonts(String theme) {
            if (cachedBoldFace != null && cachedNormalFace != null && cachedFontTheme.equals(theme)) {
                return;
            }
            cachedFontTheme = theme;
            cachedBaseFace = resolveThemeTypeface(theme);
            cachedBoldFace = Typeface.create(cachedBaseFace, Typeface.BOLD);
            cachedNormalFace = Typeface.create(cachedBaseFace, Typeface.NORMAL);
        }

        private void drawSong(Canvas canvas, String theme) {
            float unit = Math.min(width, height);
            boolean compactH = height < width * 1.15f;
            boolean lite = LivingState.liteMode;
            boolean playing = LivingState.playing;
            long nowMs = LivingState.currentPositionMs();
            long lyricNowMs = LivingState.currentLyricPositionMs();
            if (!playing || lite) {
                smoothKick = 0f;
            } else {
                float rawKick = LivingState.beatKick(nowMs) * (0.55f + 0.45f * LivingState.energy);
                smoothKick = rawKick > smoothKick ? rawKick : (smoothKick * 0.72f + rawKick * 0.28f);
            }
            float kick = (playing && !lite) ? smoothKick : 0f;

            if (lite) {
                smoothOffsetX = 0f;
            } else {
                smoothOffsetX += (targetOffsetX - smoothOffsetX) * 0.22f;
                if (Math.abs(targetOffsetX - smoothOffsetX) <= 0.002f) smoothOffsetX = targetOffsetX;
            }
            float pxShift = smoothOffsetX * unit * 0.10f;

            int palBg = LivingState.palette[0];
            int palBase = LivingState.palette[2];
            int palAccent = LivingState.palette[3];

            int bgColor = resolveThemeBackground(theme, palBg);
            int accentColor = resolveThemeAccent(theme, palAccent);
            canvas.drawColor(bgColor);

            boolean showLyrics = LivingState.isLyricsVisible(LivingWallpaperService.this) && LivingState.hasLyrics();
            float discX = width * 0.5f + pxShift * 0.55f;
            float discY = showLyrics
                    ? height * (compactH ? 0.24f : 0.34f)
                    : height * (compactH ? 0.38f : 0.44f);
            float radius = unit * (showLyrics ? (compactH ? 0.135f : 0.162f) : (compactH ? 0.165f : 0.186f));
            lastDiscX = discX;
            lastDiscY = discY;
            lastDiscR = radius;

            float titleY = discY + radius + unit * (compactH ? 0.072f : 0.095f);
            float artistY = titleY + unit * (compactH ? 0.044f : 0.052f);

            float wallPhase = lite ? 0f : ((SystemClock.elapsedRealtime() % 120_000L) * (float) Math.PI / 60_000f);

            if (!lite) {
                drawThemeEnvironment(canvas, theme, unit, palBase, accentColor, wallPhase, kick, pxShift, discX, discY, artistY);
            } else {
                // Cheap static cover aura in liteMode
                if (glow == null) {
                    glow = new RadialGradient(0, 0, unit * 0.85f, adjustAlpha(palBase, 105), 0x0008090e, Shader.TileMode.CLAMP);
                }
                canvas.save();
                canvas.translate(width * 0.5f, discY);
                paint.setStyle(Paint.Style.FILL);
                paint.setShader(glow);
                paint.setAlpha(120);
                canvas.drawCircle(0, 0, unit * 0.85f, paint);
                paint.setShader(null);
                canvas.restore();
            }

            // Beat-reactive outer artwork ring
            paint.setStyle(Paint.Style.STROKE);
            paint.setColor(accentColor);
            paint.setStrokeWidth(unit * (0.0022f + kick * 0.0024f));
            paint.setAlpha("void".equals(theme) ? 85 : Math.min(245, 115 + (int) (kick * 125)));
            float ringRadius = radius + unit * (0.022f + kick * 0.024f);
            canvas.drawCircle(discX, discY, ringRadius, paint);

            // Secondary subtle halo in full mode
            if (!lite && !"void".equals(theme)) {
                paint.setStrokeWidth(unit * 0.0012f);
                paint.setAlpha((int) (45 + kick * 65));
                canvas.drawCircle(discX, discY, ringRadius + unit * (0.014f + kick * 0.018f), paint);
            }

            // Cover Disc
            paint.setStyle(Paint.Style.FILL);
            paint.setAlpha(255);
            paint.setColor(0xff171922);
            Bitmap bmp = LivingState.coverBitmap;
            boolean hasCover = bmp != null && !bmp.isRecycled() && bmp.getWidth() > 0 && bmp.getHeight() > 0;
            if (hasCover) {
                if (disc == null) {
                    disc = new BitmapShader(bmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
                }
                Matrix matrix = new Matrix();
                float scale = (radius * 2f) / Math.min(bmp.getWidth(), bmp.getHeight());
                matrix.setScale(scale, scale);
                matrix.postTranslate(
                        discX - bmp.getWidth() * scale * 0.5f,
                        discY - bmp.getHeight() * scale * 0.5f);
                disc.setLocalMatrix(matrix);
                paint.setShader(disc);
            }
            float beatScale = 1f + kick * 0.028f;
            canvas.save();
            canvas.scale(beatScale, beatScale, discX, discY);
            canvas.drawCircle(discX, discY, radius, paint);
            paint.setShader(null);
            if (!hasCover) {
                paint.setColor(accentColor);
                paint.setAlpha(180);
                canvas.drawCircle(discX, discY, radius * 0.28f, paint);
            }
            // Euphonia rotating foil sheen
            if (!lite && "spotify-card-3d".equals(theme)) {
                paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeWidth(unit * 0.006f);
                paint.setColor(Color.WHITE);
                paint.setAlpha((int) (48 + kick * 50));
                float angle = (wallPhase * 36f) % 360f;
                ovalTmp.set(discX - radius * 0.92f, discY - radius * 0.92f, discX + radius * 0.92f, discY + radius * 0.92f);
                canvas.drawArc(ovalTmp, angle, 70f, false, paint);
                canvas.drawArc(ovalTmp, angle + 180f, 50f, false, paint);
                paint.setStyle(Paint.Style.FILL);
            }
            canvas.restore();

            // Track Title & Artist
            ensureThemeFonts(theme);

            text.setTextAlign(Paint.Align.CENTER);
            text.setShadowLayer(lite ? 0 : 10, 0, 2, Color.BLACK);
            text.setTypeface(cachedBoldFace);
            text.setColor(Color.WHITE);
            text.setAlpha(245);
            text.setTextSize(unit * (compactH ? 0.038f : 0.044f));
            float textX = width * 0.5f + pxShift * 0.25f;
            canvas.drawText(TextUtils.ellipsize(LivingState.title, text, unit * 0.84f, TextUtils.TruncateAt.END).toString(),
                    textX, titleY, text);

            text.setTypeface(cachedNormalFace);
            text.setTextSize(unit * (compactH ? 0.028f : 0.032f));
            text.setColor(0xffcbd5e1);
            text.setAlpha(205);
            canvas.drawText(TextUtils.ellipsize(LivingState.artist, text, unit * 0.80f, TextUtils.TruncateAt.END).toString(),
                    textX, artistY, text);

            // Synced Lyrics Stage
            if (showLyrics) {
                float minStageY = artistY + unit * (compactH ? 0.115f : 0.17f);
                float maxStageY = height * (compactH ? 0.72f : 0.70f);
                float stageCenterY = Math.min(maxStageY, Math.max(minStageY, height * 0.675f));
                drawSyncedLyrics(canvas, theme, unit, compactH, textX, stageCenterY, lyricNowMs, accentColor, lite);
            }

            // Optional Pro Sub-Bass FFT bars
            if (visualizer != null && playing && !lite) {
                sampleFft();
                drawProFftBars(canvas, unit, accentColor);
            }

            // Peek Up Next / Tap Hint pill
            long rtNow = SystemClock.elapsedRealtime();
            String pill = null;
            if (rtNow < peekUntilMs && !LivingState.nextTitle.isEmpty()) {
                pill = "UP NEXT · " + LivingState.nextTitle;
            } else if (rtNow < hintUntilMs && !statusHint.isEmpty()) {
                pill = statusHint;
            }
            if (pill != null) {
                drawBottomPill(canvas, unit, pill, accentColor);
            }
        }

        private void drawThemeEnvironment(
                Canvas canvas,
                String theme,
                float unit,
                int palBase,
                int accentColor,
                float phase,
                float kick,
                float pxShift,
                float discX,
                float discY,
                float artistY) {
            float cx = width * 0.5f + pxShift;
            float cy = height * 0.42f;

            switch (theme) {
                case "void": {
                    // Pure AMOLED black with sparse subtle dust motes
                    paint.setStyle(Paint.Style.FILL);
                    paint.setColor(accentColor);
                    for (int i = 1; i <= 20; i++) {
                        paint.setAlpha(35 + (int) (35 * Math.sin(phase * 8 + i)));
                        float px = width * ((i * 197 % 101) / 101f) + pxShift * (0.4f + (i % 3) * 0.25f);
                        float py = height * ((i * 251 % 103) / 103f) + unit * 0.012f * (float) Math.cos(phase * 3 + i);
                        canvas.drawCircle(px, py, unit * 0.0014f, paint);
                    }
                    break;
                }
                case "type-garden": {
                    // FLORA: warm crimson glow, curved vine stems & drifting rose petals
                    RadialGradient g = new RadialGradient(cx, cy, unit * 0.9f,
                            adjustAlpha(0xff8f1d2c, 130 + (int) (kick * 55)), 0x00060204, Shader.TileMode.CLAMP);
                    paint.setStyle(Paint.Style.FILL);
                    paint.setShader(g);
                    canvas.drawCircle(cx, cy, unit * 0.9f, paint);
                    paint.setShader(null);

                    // Delicate swaying vine stems from bottom corners
                    paint.setStyle(Paint.Style.STROKE);
                    paint.setStrokeWidth(unit * 0.003f);
                    paint.setColor(0xff4a6b48);
                    paint.setAlpha(125);
                    float sway = (float) Math.sin(phase * 5) * unit * 0.025f + kick * unit * 0.015f;
                    stemPath.reset();
                    stemPath.moveTo(width * 0.08f, height);
                    stemPath.quadTo(width * 0.16f + sway, height * 0.84f, width * 0.24f - sway * 0.5f, height * 0.76f);
                    canvas.drawPath(stemPath, paint);
                    stemPath.reset();
                    stemPath.moveTo(width * 0.92f, height);
                    stemPath.quadTo(width * 0.84f - sway, height * 0.84f, width * 0.76f + sway * 0.5f, height * 0.76f);
                    canvas.drawPath(stemPath, paint);

                    // Drifting crimson petals
                    paint.setStyle(Paint.Style.FILL);
                    for (int i = 1; i <= 20; i++) {
                        float t = ((phase * 0.9f + i * 0.137f) % 1f);
                        float px = width * ((i * 173 % 101) / 101f) + (float) Math.sin(phase * 7 + i) * unit * 0.03f + pxShift * 1.4f;
                        float py = (height * t + i * 47) % height;
                        paint.setColor(i % 3 == 0 ? 0xffff1400 : (i % 2 == 0 ? 0xffb81d32 : accentColor));
                        paint.setAlpha(110 + (int) (kick * 90));
                        canvas.save();
                        canvas.translate(px, py);
                        canvas.rotate((phase * 120f + i * 37f) % 360f);
                        float pr = unit * (0.005f + (i % 3) * 0.002f) * (1f + kick * 0.22f);
                        petalPath.reset();
                        petalPath.moveTo(0, -pr);
                        petalPath.quadTo(pr * 0.9f, 0, 0, pr);
                        petalPath.quadTo(-pr * 0.9f, 0, 0, -pr);
                        canvas.drawPath(petalPath, paint);
                        canvas.restore();
                    }
                    break;
                }
                case "constellation": {
                    // STELLAR: deep nebula + connected twinkling star constellation
                    RadialGradient g = new RadialGradient(cx, cy, unit * 0.92f,
                            adjustAlpha(palBase, 115 + (int) (kick * 55)), 0x00030308, Shader.TileMode.CLAMP);
                    paint.setStyle(Paint.Style.FILL);
                    paint.setShader(g);
                    canvas.drawCircle(cx, cy, unit * 0.92f, paint);
                    paint.setShader(null);

                    int starCount = 36;
                    float[] sx = new float[starCount];
                    float[] sy = new float[starCount];
                    for (int i = 0; i < starCount; i++) {
                        float depth = 0.6f + (i % 4) * 0.35f;
                        sx[i] = width * (((i + 1) * 173 % 101) / 101f) + pxShift * depth + (float) Math.sin(phase * 4 + i) * unit * 0.01f;
                        sy[i] = height * (((i + 1) * 239 % 103) / 103f) + (float) Math.cos(phase * 3 + i) * unit * 0.012f;
                    }
                    paint.setStyle(Paint.Style.STROKE);
                    paint.setStrokeWidth(unit * 0.0014f);
                    paint.setColor(accentColor);
                    paint.setAlpha(38 + (int) (kick * 45));
                    float maxDist = unit * 0.21f;
                    for (int i = 0; i < starCount; i++) {
                        for (int j = i + 1; j < starCount && j <= i + 4; j++) {
                            if (Math.hypot(sx[i] - sx[j], sy[i] - sy[j]) <= maxDist) {
                                canvas.drawLine(sx[i], sy[i], sx[j], sy[j], paint);
                            }
                        }
                    }
                    paint.setStyle(Paint.Style.FILL);
                    for (int i = 0; i < starCount; i++) {
                        paint.setColor(i % 4 == 0 ? accentColor : Color.WHITE);
                        paint.setAlpha(110 + (int) (85 * Math.sin(phase * 14 + i)) + (int) (kick * 45));
                        float r = unit * (0.0015f + (i % 3) * 0.0008f) * (1f + kick * 0.35f);
                        canvas.drawCircle(sx[i], sy[i], r, paint);
                    }
                    break;
                }
                case "thermal-flir": {
                    // PYRAXIS: Ironbow thermal heat radial + beat shockwave rings
                    int[] heatColors = new int[] {
                            adjustAlpha(0xffffe66d, 110 + (int) (kick * 95)),
                            adjustAlpha(0xffff7800, 145 + (int) (kick * 75)),
                            adjustAlpha(0xff9b1b5a, 115),
                            0x00020418
                    };
                    RadialGradient g = new RadialGradient(cx, cy, unit * (0.85f + kick * 0.16f),
                            heatColors, new float[] {0f, 0.28f, 0.62f, 1f}, Shader.TileMode.CLAMP);
                    paint.setStyle(Paint.Style.FILL);
                    paint.setShader(g);
                    canvas.drawCircle(cx, cy, unit * 1.05f, paint);
                    paint.setShader(null);

                    // Shockwave ring expanding with beatPhase centered on disc
                    float beatP = LivingState.playing ? LivingState.beatPhase(LivingState.currentPositionMs()) : 0f;
                    paint.setStyle(Paint.Style.STROKE);
                    paint.setColor(0xffff7800);
                    paint.setStrokeWidth(unit * 0.003f);
                    paint.setAlpha((int) ((1f - beatP) * 140));
                    canvas.drawCircle(discX, discY, unit * (0.17f + beatP * 0.45f), paint);
                    break;
                }
                case "js-terminal": {
                    // GHOST: subtle terminal grid & scanline + emerald trace sparks
                    paint.setStyle(Paint.Style.STROKE);
                    paint.setStrokeWidth(1f);
                    paint.setColor(0xff00ff66);
                    paint.setAlpha(20);
                    float step = unit * 0.085f;
                    for (float gx = (pxShift * 0.4f) % step; gx < width; gx += step) {
                        canvas.drawLine(gx, 0, gx, height, paint);
                    }
                    for (float gy = 0; gy < height; gy += step) {
                        canvas.drawLine(0, gy, width, gy, paint);
                    }
                    paint.setStyle(Paint.Style.FILL);
                    paint.setAlpha(55 + (int) (kick * 65));
                    float scanY = ((SystemClock.elapsedRealtime() % 4200L) / 4200f) * height;
                    canvas.drawRect(0, scanY, width, scanY + unit * 0.004f, paint);
                    break;
                }
                case "swiss-editorial": {
                    // AXIOM: architectural modernist hairlines + vermillion beat rule
                    paint.setStyle(Paint.Style.STROKE);
                    paint.setStrokeWidth(1.5f);
                    paint.setColor(Color.WHITE);
                    paint.setAlpha(30);
                    float ruleY = Math.max(artistY + unit * 0.042f, height * 0.57f);
                    canvas.drawLine(width * 0.1f + pxShift * 0.3f, 0, width * 0.1f + pxShift * 0.3f, height, paint);
                    canvas.drawLine(width * 0.9f + pxShift * 0.3f, 0, width * 0.9f + pxShift * 0.3f, height, paint);
                    canvas.drawLine(0, ruleY, width, ruleY, paint);
                    paint.setStyle(Paint.Style.FILL);
                    paint.setColor(0xffff3b30);
                    paint.setAlpha(155 + (int) (kick * 90));
                    canvas.drawRect(width * 0.1f + pxShift * 0.3f, ruleY - unit * 0.002f,
                            width * (0.28f + kick * 0.22f) + pxShift * 0.3f, ruleY + unit * 0.003f, paint);
                    break;
                }
                case "overworld": {
                    // DREAM: twilight gradient, crisp square pixel stars & skyline
                    paint.setStyle(Paint.Style.FILL);
                    if (cachedOverworldSky == null) {
                        cachedOverworldSky = new LinearGradient(0, 0, 0, height,
                                new int[] {0xff07101c, 0xff112824, 0xff090d12}, null, Shader.TileMode.CLAMP);
                    }
                    paint.setShader(cachedOverworldSky);
                    canvas.drawRect(0, 0, width, height, paint);
                    paint.setShader(null);

                    float pxSize = Math.max(3f, unit * 0.006f);
                    for (int i = 1; i <= 28; i++) {
                        paint.setColor(i % 5 == 0 ? 0xff55ff55 : 0xfffef08a);
                        int starAlpha = Math.max(0, Math.min(255, 80 + (int) (100 * Math.sin(phase * 10 + i)) + (int) (kick * 55)));
                        paint.setAlpha(starAlpha);
                        float px = width * ((i * 167 % 97) / 97f) + pxShift * (0.7f + (i % 3) * 0.3f);
                        float py = height * 0.65f * ((i * 211 % 89) / 89f);
                        canvas.drawRect(px, py, px + pxSize, py + pxSize, paint);
                    }
                    // Pixel skyline silhouette at bottom
                    paint.setColor(0xff05080b);
                    paint.setAlpha(230);
                    int cols = 12;
                    float colW = width / (float) cols;
                    for (int c = 0; c < cols; c++) {
                        float bh = unit * (0.08f + ((c * 37) % 5) * 0.025f);
                        canvas.drawRect(c * colW, height - bh, (c + 1) * colW + 1f, height, paint);
                    }
                    break;
                }
                case "depth-flow": {
                    // DEPTH: blurred/dimmed cover aura + multi-depth parallax dust
                    Bitmap bgBmp = LivingState.coverBitmap;
                    if (bgBmp != null && !bgBmp.isRecycled() && bgBmp.getWidth() > 0 && bgBmp.getHeight() > 0) {
                        canvas.save();
                        paint.setStyle(Paint.Style.FILL);
                        paint.setAlpha((int) (46 + kick * 24));
                        float s = Math.max(width / (float) bgBmp.getWidth(),
                                height / (float) bgBmp.getHeight()) * 1.15f;
                        canvas.translate(width * 0.5f - bgBmp.getWidth() * s * 0.5f + pxShift * 0.7f,
                                height * 0.5f - bgBmp.getHeight() * s * 0.5f);
                        canvas.scale(s, s);
                        canvas.drawBitmap(bgBmp, 0, 0, paint);
                        canvas.restore();
                        paint.setAlpha(185);
                        paint.setColor(0xff05060a);
                        canvas.drawRect(0, 0, width, height, paint);
                    }
                    drawDefaultParticles(canvas, unit, palBase, accentColor, phase, kick, pxShift);
                    break;
                }
                default: {
                    drawDefaultParticles(canvas, unit, palBase, accentColor, phase, kick, pxShift);
                    break;
                }
            }
        }

        private void drawDefaultParticles(
                Canvas canvas,
                float unit,
                int palBase,
                int accentColor,
                float phase,
                float kick,
                float pxShift) {
            float drift = (float) Math.sin(phase * 6);
            if (glow == null) {
                glow = new RadialGradient(0, 0, unit * 0.94f, palBase, 0x0008090e, Shader.TileMode.CLAMP);
            }
            canvas.save();
            canvas.translate(width * 0.5f + pxShift + unit * 0.08f * drift, height * 0.42f);
            float glowScale = 1f + kick * 0.14f;
            canvas.scale(glowScale, glowScale);
            paint.setStyle(Paint.Style.FILL);
            paint.setShader(glow);
            paint.setAlpha(142 + (int) (kick * 65));
            canvas.drawCircle(0, 0, unit, paint);
            paint.setShader(null);
            canvas.restore();

            paint.setColor(accentColor);
            for (int i = 1; i <= 48; i++) {
                paint.setAlpha(85 + (int) (60 * Math.sin(phase * 13 + i)) + (int) (kick * 55));
                float depth = 0.55f + (i % 4) * 0.35f;
                float px = width * ((i * 173 % 101) / 101f) + drift * unit * 0.015f + pxShift * depth;
                float py = height * ((i * 239 % 103) / 103f) + unit * 0.02f * (float) Math.cos(i + phase * 4);
                canvas.drawCircle(px, py, unit * (0.0011f + (i % 3) * 0.0007f) * (1f + kick * 0.25f), paint);
            }
        }

        private void drawSyncedLyrics(
                Canvas canvas,
                String theme,
                float unit,
                boolean compactH,
                float centerX,
                float centerY,
                long lyricNowMs,
                int accentColor,
                boolean lite) {
            List<LivingState.LyricLine> lines = LivingState.lyrics;
            if (lines == null || lines.isEmpty()) return;

            int activeIdx = LivingState.findActiveLineIndex(lyricNowMs);
            if (activeIdx != lastLineIdx) {
                lastLineIdx = activeIdx;
                lineTransitionStartMs = SystemClock.elapsedRealtime();
            }

            float slideProgress = lite ? 1f : Math.min(1f, (SystemClock.elapsedRealtime() - lineTransitionStartMs) / 240f);
            float ease = 1f - (float) Math.pow(1f - slideProgress, 3f);
            float slideOffsetY = (1f - ease) * unit * 0.042f;

            float maxWidth = width * 0.84f;
            text.setTextAlign(Paint.Align.LEFT);
            text.setShadowLayer(lite ? 0 : 10, 0, 2, Color.BLACK);

            // If before first lyric line, show subtle intro preview
            if (activeIdx < 0) {
                text.setTypeface(cachedNormalFace);
                text.setTextSize(unit * (compactH ? 0.036f : 0.042f));
                text.setColor(Color.WHITE);
                text.setAlpha(90);
                text.setTextAlign(Paint.Align.CENTER);
                String first = TextUtils.ellipsize(lines.get(0).text, text, maxWidth, TextUtils.TruncateAt.END).toString();
                canvas.drawText(first, centerX, centerY, text);
                return;
            }

            // Active line word-level layout
            List<LivingState.LyricWord> words = LivingState.resolveWordsForLine(activeIdx);
            float activeSize = unit * (compactH ? 0.044f : 0.052f);
            float activeLineH = unit * (compactH ? 0.058f : 0.068f);
            text.setTypeface(cachedBoldFace);
            text.setTextSize(activeSize);

            List<List<WordBox>> wrapped = wrapWords(words, maxWidth, activeLineH);
            float totalActiveH = wrapped.size() * activeLineH;
            float activeTopY = centerY - totalActiveH * 0.5f + slideOffsetY;

            // Unsent active lyric backdrop pill
            if (!lite && "unsent".equals(theme) && !wrapped.isEmpty()) {
                paint.setStyle(Paint.Style.FILL);
                paint.setColor(0xff10182b);
                paint.setAlpha(180);
                ovalTmp.set(centerX - maxWidth * 0.52f, activeTopY - unit * 0.025f,
                        centerX + maxWidth * 0.52f, activeTopY + totalActiveH + unit * 0.01f);
                canvas.drawRoundRect(ovalTmp, unit * 0.03f, unit * 0.03f, paint);
            }

            // Previous line (faded 28%)
            if (activeIdx > 0) {
                text.setTypeface(cachedNormalFace);
                text.setTextSize(unit * (compactH ? 0.032f : 0.038f));
                text.setTextAlign(Paint.Align.CENTER);
                text.setColor(Color.WHITE);
                text.setAlpha((int) (72 * (0.4f + 0.6f * ease)));
                String prevStr = TextUtils.ellipsize(lines.get(activeIdx - 1).text, text, maxWidth, TextUtils.TruncateAt.END).toString();
                canvas.drawText(prevStr, centerX, activeTopY - unit * (compactH ? 0.036f : 0.048f), text);
            }

            // Draw active line words with word-level karaoke highlight in accentColor
            text.setTypeface(cachedBoldFace);
            text.setTextSize(activeSize);
            text.setTextAlign(Paint.Align.LEFT);
            Paint.FontMetrics fm = text.getFontMetrics();

            for (List<WordBox> row : wrapped) {
                float rowWidth = 0f;
                for (int i = 0; i < row.size(); i++) {
                    rowWidth = row.get(i).x + row.get(i).width;
                }
                float rowStartX = centerX - rowWidth * 0.5f;

                for (WordBox box : row) {
                    float wx = rowStartX + box.x;
                    float wy = activeTopY + box.y - fm.ascent;
                    if (lite) {
                        text.setColor(accentColor);
                        text.setAlpha(245);
                        canvas.drawText(box.word.text, wx, wy, text);
                    } else if (lyricNowMs >= box.word.endMs) {
                        // Already sung word
                        text.setColor(accentColor);
                        text.setAlpha(255);
                        canvas.drawText(box.word.text, wx, wy, text);
                    } else if (lyricNowMs <= box.word.startMs) {
                        // Upcoming word in active line
                        text.setColor(Color.WHITE);
                        text.setAlpha(138);
                        canvas.drawText(box.word.text, wx, wy, text);
                    } else {
                        // Currently articulated word: smooth left-to-right accent clip sweep
                        float p = (lyricNowMs - box.word.startMs) / (float) Math.max(40L, box.word.endMs - box.word.startMs);
                        p = Math.max(0f, Math.min(1f, p));
                        text.setColor(Color.WHITE);
                        text.setAlpha(138);
                        canvas.drawText(box.word.text, wx, wy, text);
                        canvas.save();
                        canvas.clipRect(wx, wy + fm.ascent - 4f, wx + box.width * p, wy + fm.descent + 4f);
                        text.setColor(accentColor);
                        text.setAlpha(255);
                        canvas.drawText(box.word.text, wx, wy, text);
                        canvas.restore();
                    }
                }
            }

            // Next line preview (faded 22%)
            if (activeIdx + 1 < lines.size()) {
                text.setTypeface(cachedNormalFace);
                text.setTextSize(unit * (compactH ? 0.030f : 0.036f));
                text.setTextAlign(Paint.Align.CENTER);
                text.setColor(Color.WHITE);
                text.setAlpha(56);
                String nextStr = TextUtils.ellipsize(lines.get(activeIdx + 1).text, text, maxWidth, TextUtils.TruncateAt.END).toString();
                canvas.drawText(nextStr, centerX, activeTopY + totalActiveH + unit * (compactH ? 0.042f : 0.056f), text);
            }
        }

        private List<List<WordBox>> wrapWords(List<LivingState.LyricWord> words, float maxWidth, float lineHeight) {
            List<List<WordBox>> rows = new ArrayList<>();
            if (words.isEmpty()) return rows;
            float spaceW = text.measureText(" ");
            List<WordBox> currentRow = new ArrayList<>();
            float cursorX = 0f;
            float cursorY = 0f;
            boolean truncated = false;

            outer:
            for (LivingState.LyricWord word : words) {
                float w = text.measureText(word.text);
                if (w > maxWidth && word.text.length() > 1) {
                    if (!currentRow.isEmpty()) {
                        if (rows.size() >= 2) { truncated = true; break outer; }
                        rows.add(currentRow);
                        currentRow = new ArrayList<>();
                        cursorX = 0f;
                        cursorY += lineHeight;
                    }
                    int offset = 0;
                    int len = word.text.length();
                    long span = Math.max(40L, word.endMs - word.startMs);
                    while (offset < len) {
                        int count = Math.max(1, text.breakText(word.text, offset, len, true, maxWidth, null));
                        String slice = word.text.substring(offset, offset + count);
                        float sliceW = text.measureText(slice);
                        long ws = word.startMs + Math.round((offset / (double) len) * span);
                        long we = word.startMs + Math.round(((offset + count) / (double) len) * span);
                        currentRow.add(new WordBox(new LivingState.LyricWord(ws, we, slice), 0f, cursorY, sliceW));
                        cursorX = sliceW;
                        offset += count;
                        if (offset < len) {
                            if (rows.size() >= 2) { truncated = true; break outer; }
                            rows.add(currentRow);
                            currentRow = new ArrayList<>();
                            cursorX = 0f;
                            cursorY += lineHeight;
                        }
                    }
                    continue;
                }
                if (!currentRow.isEmpty() && cursorX + spaceW + w > maxWidth) {
                    if (rows.size() >= 2) { truncated = true; break outer; } // Keep at most 3 visual rows so artwork & dock zones stay clean
                    rows.add(currentRow);
                    currentRow = new ArrayList<>();
                    cursorX = 0f;
                    cursorY += lineHeight;
                }
                if (!currentRow.isEmpty()) cursorX += spaceW;
                currentRow.add(new WordBox(word, cursorX, cursorY, w));
                cursorX += w;
            }
            if (!currentRow.isEmpty()) rows.add(currentRow);
            if (truncated && !rows.isEmpty()) {
                List<WordBox> lastRow = rows.get(rows.size() - 1);
                if (!lastRow.isEmpty()) {
                    WordBox tail = lastRow.get(lastRow.size() - 1);
                    String ellipsized = tail.word.text.endsWith("…") ? tail.word.text : (tail.word.text + "…");
                    float ew = text.measureText(ellipsized);
                    lastRow.set(lastRow.size() - 1, new WordBox(
                            new LivingState.LyricWord(tail.word.startMs, tail.word.endMs, ellipsized),
                            tail.x, tail.y, ew));
                }
            }
            return rows;
        }

        private void drawProFftBars(Canvas canvas, float unit, int accentColor) {
            int count = fftBands.length;
            float barAreaW = width * 0.64f;
            float startX = (width - barAreaW) * 0.5f;
            float step = barAreaW / count;
            float barW = step * 0.54f;
            float baseY = height * 0.90f;
            float maxBarH = unit * 0.075f;
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(accentColor);
            paint.setAlpha(150);
            for (int i = 0; i < count; i++) {
                float bh = Math.max(unit * 0.005f, fftBands[i] * maxBarH);
                float bx = startX + i * step + (step - barW) * 0.5f;
                ovalTmp.set(bx, baseY - bh, bx + barW, baseY);
                canvas.drawRoundRect(ovalTmp, barW * 0.5f, barW * 0.5f, paint);
            }
        }

        private void drawBottomPill(Canvas canvas, float unit, String label, int accentColor) {
            text.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.BOLD));
            text.setTextSize(unit * 0.028f);
            text.setTextAlign(Paint.Align.CENTER);
            text.setShadowLayer(0, 0, 0, 0);
            String clipped = TextUtils.ellipsize(label, text, width * 0.72f, TextUtils.TruncateAt.END).toString();
            float w = text.measureText(clipped) + unit * 0.08f;
            float h = unit * 0.068f;
            float cx = width * 0.5f;
            float cy = height * 0.855f;

            paint.setStyle(Paint.Style.FILL);
            paint.setColor(0xff0b0d14);
            paint.setAlpha(215);
            ovalTmp.set(cx - w * 0.5f, cy - h * 0.5f, cx + w * 0.5f, cy + h * 0.5f);
            canvas.drawRoundRect(ovalTmp, h * 0.5f, h * 0.5f, paint);

            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(1.5f);
            paint.setColor(accentColor);
            paint.setAlpha(140);
            canvas.drawRoundRect(ovalTmp, h * 0.5f, h * 0.5f, paint);

            text.setColor(Color.WHITE);
            text.setAlpha(235);
            Paint.FontMetrics fm = text.getFontMetrics();
            canvas.drawText(clipped, cx, cy - (fm.ascent + fm.descent) * 0.5f, text);
        }

        private int resolveThemeBackground(String theme, int palBg) {
            switch (theme) {
                case "void": return 0xff000000;
                case "constellation": return 0xff030308;
                case "type-garden": return 0xff060204;
                case "thermal-flir": return 0xff020418;
                case "js-terminal": return 0xff0d1117;
                case "swiss-editorial": return 0xff09090b;
                case "xerox-89": return 0xff111110;
                case "unsent": return 0xff04050a;
                case "depth-flow": return 0xff050508;
                default: return adjustDarkness(palBg, 0xff08090e);
            }
        }

        private int resolveThemeAccent(String theme, int palAccent) {
            switch (theme) {
                case "type-garden": return 0xffff4757;
                case "constellation": return 0xffe2b857;
                case "thermal-flir": return 0xffff7800;
                case "js-terminal": return 0xff00ff66;
                case "swiss-editorial": return 0xffff3b30;
                case "spotify-card-3d": return 0xff1db954;
                case "overworld": return 0xff55ff55;
                case "unsent": return 0xff2b7fff;
                case "void": return 0xffe2e8f0;
                default: return palAccent;
            }
        }

        private Typeface resolveThemeTypeface(String theme) {
            if ("void".equals(theme) || "type-garden".equals(theme)) return Typeface.SERIF;
            if ("js-terminal".equals(theme) || "xerox-89".equals(theme)) return Typeface.MONOSPACE;
            return Typeface.SANS_SERIF;
        }

        private int adjustAlpha(int color, int alpha) {
            int a = Math.max(0, Math.min(255, alpha));
            return (color & 0x00ffffff) | (a << 24);
        }

        private int adjustDarkness(int color, int fallback) {
            int r = Color.red(color);
            int g = Color.green(color);
            int b = Color.blue(color);
            if (r + g + b > 140) return fallback;
            return Color.rgb(Math.min(22, r), Math.min(24, g), Math.min(34, b));
        }
    }
}
